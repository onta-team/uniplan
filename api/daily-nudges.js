// Máy chủ nhắc việc qua email (Vercel Serverless Function).
// - Vercel Cron gọi mỗi sáng (vercel.json) với Authorization: Bearer CRON_SECRET → gửi cho các nhóm đang bật email nhắc.
// - Nhóm trưởng (Firebase ID token): ?mode=group&projectId=..&action=preview|test|send – chỉ nhóm mình.
// - Quản trị: ?mode=status (công khai, chỉ báo cấu hình) | check (gửi 1 thư kiểm tra tới chính admin).
// Biến môi trường (Vercel → Settings → Environment Variables):
//   FIREBASE_SERVICE_ACCOUNT  JSON khoá dịch vụ Firebase (dán nguyên văn hoặc base64)
//   GMAIL_USER, GMAIL_APP_PASSWORD  hộp thư gửi + mật khẩu ứng dụng Gmail
//   ANTHROPIC_API_KEY  (tuỳ chọn) để Claude viết lời nhắc theo hoàn cảnh từng người
//   CRON_SECRET  chuỗi bí mật bất kỳ – Vercel gửi kèm khi chạy lịch
//   APP_URL  (tuỳ chọn) mặc định https://onta-app.vercel.app
import nodemailer from "nodemailer";
import { resolveMx } from "node:dns/promises";
import Anthropic from "@anthropic-ai/sdk";
import { planDailyEmails, memberEmail, leaderEmail, defaultIntro, dissolveEmail } from "../src/lib/dailyNudge.js";
import { expiredGroups } from "../src/lib/dissolve.js";
import { OWNER_UIDS } from "../src/lib/plans.js";
import { dailyMemberPush, dailyLeaderPush } from "../src/lib/push.js";
import { pushReady, pushTo } from "./_pushsend.js";
import { v4DailyAll } from "../src/lib/v4Nudge.js";

const REQUIRED = ["FIREBASE_SERVICE_ACCOUNT", "GMAIL_USER", "GMAIL_APP_PASSWORD"];
const MAX_EMAILS = 200;

// Bỏ qua địa chỉ không nhận được thư (tên miền gõ sai / không có máy chủ thư) – tránh thư bị trả về làm Gmail gửi bị đánh dấu spam
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const mxCache = {};
async function canReceive(email) {
  const domain = String(email).split("@")[1]?.toLowerCase();
  if (!domain) return false;
  if (!(domain in mxCache)) mxCache[domain] = resolveMx(domain).then(r => r.length > 0, () => false);
  return mxCache[domain];
}

function todayVN() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

// firebase-admin chỉ nạp khi cần (không dùng firebase-admin/auth – không chạy được trên môi trường Vercel)
let FieldValue;
async function firebase() {
  const { initializeApp, cert, getApps } = await import("firebase-admin/app");
  const fsMod = await import("firebase-admin/firestore");
  FieldValue = fsMod.FieldValue;
  if (!getApps().length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
    const json = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
    initializeApp({ credential: cert(json) });
  }
  return { db: fsMod.getFirestore() };
}

// Xác minh ID token Firebase bằng dịch vụ xác thực của Google (REST) → { uid, email }, hoặc null
async function userFromToken(token) {
  const key = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_WEB_API_KEY;
  if (!key) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token })
  });
  if (!r.ok) return null;
  const j = await r.json();
  const u = j.users?.[0];
  return u?.localId ? { uid: u.localId, email: u.email } : null;
}

// Trả về { uid, email } của admin đang gọi, hoặc null
async function adminFromRequest(req) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token || !process.env.FIREBASE_SERVICE_ACCOUNT) return null;
  try {
    const me = await userFromToken(token);
    if (!me) return null;
    if (OWNER_UIDS.includes(me.uid)) return me;
    const { db } = await firebase();
    return (await db.collection("admins").doc(me.uid).get()).exists ? me : null;
  } catch { return null; }
}

async function loadData(db) {
  const [projSnap, userSnap] = await Promise.all([db.collection("projects").get(), db.collection("users").get()]);
  const projects = projSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const tasksByProject = {};
  await Promise.all(projects.map(async p => {
    const s = await db.collection("projects").doc(p.id).collection("tasks").get();
    tasksByProject[p.id] = s.docs.map(d => ({ id: d.id, ...d.data() }));
  }));
  const users = Object.fromEntries(userSnap.docs.map(d => [d.id, d.data()]));
  // Nội dung nhóm của giao diện V4 (nhiệm vụ, hồ sơ cứu, quỹ) – projects/{pid}/v4/state
  const v4 = (await Promise.all(projects.map(async p => {
    const s = await db.collection("projects").doc(p.id).collection("v4").doc("state").get().catch(() => null);
    return s?.exists ? { project: p, state: s.data() } : null;
  }))).filter(Boolean);
  return { projects, tasksByProject, users, v4 };
}

// Claude viết 2–3 câu mở đầu dựa đúng trên dữ kiện; lỗi / từ chối → dùng câu mẫu.
const SYSTEM = "Bạn viết lời nhắc việc ngắn gửi qua email cho một sinh viên trong nhóm làm bài tập. "
  + "Viết 2–3 câu tiếng Việt, xưng \"bạn\", giọng thân thiện như một người bạn cùng nhóm; không trách móc, không doạ, không dùng chữ in hoa để nhấn mạnh. "
  + "Nêu điều quan trọng nhất trước (việc trễ lâu nhất hoặc có người đang chờ), rồi gợi ý một bước nhỏ làm được ngay: cập nhật % đã làm, báo \"cần hỗ trợ\", hoặc nộp bản nháp. "
  + "Chỉ dùng dữ kiện được cung cấp, không bịa thêm. Không chào hỏi, không ký tên, không dùng markdown hay gạch đầu dòng.";

async function aiIntro(client, member) {
  const facts = member.items.map(i => ({ viec: i.title, nhom: i.projectName, tinh_trang: i.reason, nguoi_dang_cho: i.waiting }));
  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
    system: SYSTEM,
    messages: [{ role: "user", content: `Tên người nhận: ${member.name}\nCác việc cần nhắc (JSON): ${JSON.stringify(facts)}` }]
  });
  if (response.stop_reason === "refusal") return null;
  const text = response.content.filter(b => b.type === "text").map(b => b.text).join("").trim();
  return text || null;
}

async function buildEmails(plan, today, appUrl) {
  const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
  const out = [];
  for (const m of plan.members) {
    let intro = null, ai = false;
    if (client) {
      try { intro = await aiIntro(client, m); ai = Boolean(intro); }
      catch (e) {
        if (e instanceof Anthropic.AuthenticationError) console.error("ANTHROPIC_API_KEY không hợp lệ");
        else if (e instanceof Anthropic.RateLimitError) console.error("Claude API giới hạn tốc độ – dùng câu mẫu");
        else console.error("Claude API lỗi:", e?.message);
      }
    }
    out.push({ kind: "member", uid: m.uid, to: m.to, name: m.name, ai, items: m.items, ...memberEmail({ name: m.name, items: m.items, intro: intro || defaultIntro(m.items), appUrl, pushOff: m.pushOff === true }) });
  }
  for (const l of plan.leaders) out.push({ kind: "leader", uid: l.uid, to: l.to, ai: false, groups: l.groups, ...leaderEmail({ name: l.name, groups: l.groups, today, appUrl, noPush: l.noPush || 0 }) });
  return out.slice(0, MAX_EMAILS);
}

export default async function handler(req, res) {
  const missing = REQUIRED.filter(k => !process.env[k]);
  const isCron = Boolean(process.env.CRON_SECRET) && req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`;
  const mode = isCron ? "send" : String(req.query?.mode || "preview");

  // Trạng thái cấu hình: chỉ cho biết biến nào còn thiếu, không lộ dữ liệu
  if (mode === "status") {
    // Nạp thử thư viện máy chủ (không cần khoá) để biết môi trường chạy được trước khi cấu hình
    const libs = {};
    for (const [name, load] of [["firebase", () => import("firebase-admin/firestore")], ["email", () => import("nodemailer")]]) {
      try { await load(); libs[name] = true; } catch (e) { libs[name] = e?.message || false; }
    }
    return res.status(200).json({ configured: !missing.length, missing, push: pushReady(), ai: Boolean(process.env.ANTHROPIC_API_KEY), cron: Boolean(process.env.CRON_SECRET), webKey: Boolean(process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_WEB_API_KEY), libs });
  }
  // Lịch 8:00 vẫn chạy (dọn nhóm giải tán, thông báo đẩy) khi email chưa cấu hình
  if (missing.length && !isCron) return res.status(503).json({ error: "Máy chủ nhắc việc chưa được cấu hình", missing });

  const appUrl = process.env.APP_URL || "https://onta-app.vercel.app";
  const today = todayVN();
  try {
    // Lịch 8:00 – gửi cho mọi nhóm đang bật email nhắc
    if (isCron) {
      const { db } = await firebase();
      const data = await loadData(db);
      const expired = expiredGroups(data.projects);
      for (const p of expired) await purgeGroup(db, p);
      const appCfg = (await db.collection("config").doc("app").get()).data() || {};
      // Thông báo đẩy 8:00 (ai đã bật trên thiết bị). Người nhận được đẩy thì không gửi thêm email cùng nội dung.
      const pushed = pushReady() && appCfg.notify?.push !== false ? await dailyPush(db, data, today, appUrl) : { members: new Set(), leaders: new Set(), sent: 0 };
      if (missing.length) {
        await db.collection("adminLogs").add({ adminId: "cron", adminEmail: "Lịch tự động", targetId: "daily-nudges", targetEmail: `${pushed.sent} thông báo đẩy`, action: "daily_nudges", detail: `Nhắc việc ${today}: email chưa cấu hình – gửi ${pushed.sent} thông báo đẩy`, at: new Date().toISOString() });
        return res.status(200).json({ mode: "send", today, purged: expired.length, sent: 0, pushed: pushed.sent });
      }
      // Admin → Cài đặt → Xác thực & tích hợp: tắt email toàn hệ thống thì lịch 8:00 không gửi thư nào (vẫn dọn nhóm giải tán)
      if (appCfg.notify?.email === false) {
        await db.collection("adminLogs").add({ adminId: "cron", adminEmail: "Lịch tự động", targetId: "daily-nudges", targetEmail: "0 email", action: "daily_nudges", detail: `Nhắc việc ${today}: KHÔNG gửi – email đang tắt trong Cài đặt hệ thống`, at: new Date().toISOString() });
        return res.status(200).json({ mode: "send", today, disabled: true, purged: expired.length, sent: 0 });
      }
      data.projects =data.projects.filter(p => p.emailNudges !== false && !p.dissolvedAt);
      const plan = await prepare(data, today, appUrl);
      // Không gửi cùng một lời nhắc qua 2 kênh: đã nhận thông báo đẩy thì bỏ email (trừ khi người dùng chọn nhận cả email)
      const alsoEmail = uid => data.users[uid]?.preferences?.push?.alsoEmail === true;
      plan.members = plan.members.filter(m => !pushed.members.has(m.uid) || alsoEmail(m.uid));
      plan.leaders = plan.leaders.filter(l => !pushed.leaders.has(l.uid) || alsoEmail(l.uid));
      // Ai chưa bật thông báo: email kèm lời mời bật; nhóm trưởng biết bao nhiêu thành viên chưa bật
      const pushOn = uid => data.users[uid]?.preferences?.push?.enabled === true;
      for (const m of plan.members) m.pushOff = !pushOn(m.uid);
      for (const l of plan.leaders) {
        const ids = new Set(l.groups.flatMap(g => {
          const p = data.projects.find(x => x.id === g.projectId);
          return p ? (p.memberIds || []).filter(u => u !== l.uid && p.members?.[u]?.role !== "teacher") : [];
        }));
        l.noPush = [...ids].filter(u => !pushOn(u)).length;
      }
      const emails = await buildEmails(plan, today, appUrl);
      const r = await deliver(db, emails, today, appUrl, { by: "onta-bot", byName: "ONTA (tự động)" });
      await db.collection("adminLogs").add({ adminId: "cron", adminEmail: "Lịch tự động", targetId: "daily-nudges", targetEmail: `${r.sent} email · ${pushed.sent} đẩy`, action: "daily_nudges", detail: `Nhắc việc ${today}: gửi ${r.sent}/${emails.length} email, ${pushed.sent} thông báo đẩy, bỏ qua ${plan.skipped} địa chỉ không nhận được thư`, at: new Date().toISOString() });
      return res.status(200).json({ mode: "send", today, skipped: plan.skipped, purged: expired.length, pushed: pushed.sent, ...r });
    }

    const me = await userFromToken((req.headers.authorization || "").replace(/^Bearer\s+/i, ""));
    if (!me) return res.status(401).json({ error: "Cần đăng nhập" });
    const { db } = await firebase();

    // Quản trị: chỉ kiểm tra hệ thống gửi được thư (1 email tới chính admin) – không gửi cho người dùng
    if (mode === "check") {
      if (!(await adminFromRequest(req))) return res.status(403).json({ error: "Chỉ quản trị ONTA" });
      await mailer().sendMail({ from: `ONTA <${process.env.GMAIL_USER}>`, to: me.email, subject: "[ONTA] Kiểm tra hệ thống email", text: "Hệ thống email nhắc việc của ONTA đang gửi được thư.", html: "<p>Hệ thống email nhắc việc của ONTA đang gửi được thư.</p>" });
      return res.status(200).json({ mode: "check", to: me.email });
    }

    // Nhóm trưởng: xem trước / gửi thử cho mình / gửi email nhắc thành viên trễ của nhóm mình
    if (mode === "group") {
      const pid = String(req.query?.projectId || "");
      const action = String(req.query?.action || "preview");
      const snap = pid ? await db.collection("projects").doc(pid).get() : null;
      if (!snap?.exists) return res.status(404).json({ error: "Không tìm thấy nhóm" });
      const project = { id: snap.id, ...snap.data() };
      if (project.leaderId !== me.uid) return res.status(403).json({ error: "Chỉ nhóm trưởng của nhóm này mới gửi được email nhắc" });
      if (action === "dissolved" || action === "restored") return res.status(200).json(await notifyDissolve(db, project, action, me.uid, appUrl));
      if (project.dissolvedAt) return res.status(409).json({ error: "Nhóm đã giải tán" });
      const tasks = (await db.collection("projects").doc(pid).collection("tasks").get()).docs.map(d => ({ id: d.id, ...d.data() }));
      const uids = Object.keys(project.members || {});
      const users = Object.fromEntries((await Promise.all(uids.map(u => db.collection("users").doc(u).get()))).filter(d => d.exists).map(d => [d.id, d.data()]));
      const plan = await prepare({ projects: [project], tasksByProject: { [pid]: tasks }, users }, today, appUrl);
      plan.leaders = []; // nhóm trưởng đang tự xem nhóm mình – không cần bản tóm tắt
      for (const m of plan.members) m.pushOff = users[m.uid]?.preferences?.push?.enabled !== true;
      const emails = await buildEmails(plan, today, appUrl);
      const leaderName = project.members?.[me.uid]?.name || "Nhóm trưởng";

      if (action === "test") {
        const list = emails.slice(0, 3);
        for (const e of list) await mailer().sendMail({ from: `ONTA <${process.env.GMAIL_USER}>`, to: me.email, replyTo: process.env.GMAIL_USER, subject: `[THỬ] ${e.subject}`, text: `(Bản gửi thử – thư thật sẽ tới ${e.to})\n\n${e.text}`, html: `<p style="color:#64748b;font-size:13px">Bản gửi thử – thư thật sẽ tới ${esc(e.to)}</p>${e.html}` });
        return res.status(200).json({ mode: "test", sent: list.length, to: me.email });
      }
      if (action === "send") {
        const r = await deliver(db, emails, today, appUrl, { by: me.uid, byName: `${leaderName} (qua email)` });
        if (r.sent) await db.collection("projects").doc(pid).collection("activity").add({ at: new Date().toISOString(), by: me.uid, byName: leaderName, text: `đã gửi email nhắc tới ${r.sent} thành viên trễ hạn` });
        return res.status(200).json({ mode: "send", today, skipped: plan.skipped, ...r });
      }
      return res.status(200).json({ mode: "preview", today, skipped: plan.skipped, count: emails.length, emails: emails.map(e => ({ to: e.to, name: e.name, subject: e.subject, text: e.text })) });
    }
    return res.status(400).json({ error: "mode không hợp lệ" });
  } catch (err) {
    console.error(err);
    const badLogin = /Invalid login|BadCredentials|535/i.test(err?.message || "");
    return res.status(badLogin ? 502 : 500).json({ error: badLogin ? "Hệ thống email đang lỗi đăng nhập Gmail – báo quản trị ONTA" : (err?.message || "Lỗi máy chủ") });
  }
}

// Báo thành viên khi giải tán / khôi phục. Mỗi lần giải tán chỉ gửi một cặp email: dissolveNotified đánh dấu đã báo
async function notifyDissolve(db, project, action, leaderId, appUrl) {
  const restored = action === "restored";
  const ref = db.collection("projects").doc(project.id);
  if (restored ? project.dissolvedAt || !project.dissolveNotified : !project.dissolvedAt || project.dissolveNotified) return { sent: 0 };
  const uids = Object.entries(project.members || {}).filter(([uid]) => uid !== leaderId).map(([uid]) => uid);
  const users = await Promise.all(uids.map(u => db.collection("users").doc(u).get()));
  const addresses = uids.map((u, i) => users[i].data()?.preferences?.notifyEmail || users[i].data()?.email || project.members[u].email).filter(Boolean);
  const ok = (await Promise.all(addresses.map(async a => [a, await canReceive(a)]))).filter(([, yes]) => yes).map(([a]) => a);
  const mail = dissolveEmail({ projectName: project.name, leaderName: project.members?.[leaderId]?.name || "Nhóm trưởng", purgeAt: project.purgeAt, restored, appUrl });
  const m = mailer();
  let sent = 0;
  for (const to of ok) {
    try { await m.sendMail({ from: `ONTA <${process.env.GMAIL_USER}>`, to, replyTo: process.env.GMAIL_USER, ...mail }); sent++; }
    catch (err) { if (/Invalid login|BadCredentials|535/i.test(err?.message || "")) throw err; }
  }
  await ref.update({ dissolveNotified: restored ? null : project.dissolvedAt });
  return { sent };
}

// Xoá sạch nhóm đã hết thời gian khôi phục: nhóm, mọi dữ liệu bên trong, mã mời, gói, kết quả ôn tập của từng người
async function purgeGroup(db, p) {
  const ref = db.collection("projects").doc(p.id);
  await db.recursiveDelete(ref);
  await Promise.all([
    ...[p.inviteCode, p.teacherCode].filter(Boolean).map(c => db.collection("invites").doc(c).delete()),
    db.collection("billing").doc(`project_${p.id}`).delete(),
    ...(p.memberIds || []).map(u => db.collection("users").doc(u).collection("study").doc(p.id).delete())
  ]);
  await db.collection("adminLogs").add({ adminId: "cron", adminEmail: "Lịch tự động", targetId: p.id, targetEmail: p.name, action: "group_purged", detail: `Đã xoá sạch nhóm giải tán "${p.name}"`, at: new Date().toISOString() });
}

// Thông báo đẩy lúc 8:00: chỉ người đã bật trên ít nhất một thiết bị (preferences.push.enabled)
async function dailyPush(db, data, today, appUrl) {
  const fv = (await import("firebase-admin/firestore")).FieldValue;
  const on = uid => data.users[uid]?.preferences?.push?.enabled === true;
  const plan = planDailyEmails({ ...data, projects: data.projects.filter(p => !p.dissolvedAt), today, appUrl, everyone: true });
  const out = { members: new Set(), leaders: new Set(), sent: 0 };
  // Gộp việc từ giao diện V4: mỗi người vẫn chỉ nhận 1 thông báo 8:00 cho tất cả việc
  const v4 = v4DailyAll((data.v4 || []).filter(x => !x.project.dissolvedAt), today);
  const byUid = new Map(plan.members.map(m => [m.uid, [...m.items]]));
  for (const [uid, items] of v4.members) byUid.set(uid, [...(byUid.get(uid) || []), ...items]);
  for (const [uid, items] of [...byUid].filter(([uid]) => on(uid) && data.users[uid])) {
    const ev = dailyMemberPush(items, today);
    const m = { uid };
    if (ev && (await pushTo(db, fv, { ...ev, to: m.uid }, data.users[m.uid].preferences)).ok) { out.members.add(m.uid); out.sent++; }
  }
  const note = g => [g.overdue ? `${g.overdue} việc trễ` : "", g.waitingReview ? `${g.waitingReview} bài chờ duyệt` : "", g.onTrack ? "" : "dự kiến trễ hạn"].filter(Boolean).join(", ");
  // Nhóm trưởng / thủ quỹ trong V4: bài chờ duyệt, việc trễ, hồ sơ cứu, khoản góp quỹ chờ đối soát
  for (const [uid, groups] of [...v4.leaders].filter(([uid]) => on(uid) && data.users[uid])) {
    const ev = { type: "review", key: `v4lead:${today}`, tag: `onta-v4lead-${today}`, title: "Nhóm cần bạn xử lý hôm nay", body: groups.slice(0, 3).map(g => `${g.name}: ${g.note}`).join(" · ") + (groups.length > 3 ? ` (+${groups.length - 3} nhóm)` : ""), url: "/#/thong-bao" };
    if ((await pushTo(db, fv, { ...ev, to: uid }, data.users[uid].preferences)).ok) { out.leaders.add(uid); out.sent++; }
  }
  for (const l of plan.leaders.filter(x => on(x.uid))) {
    const ev = dailyLeaderPush(l.groups.map(g => ({ name: g.projectName, note: note(g) })), today);
    if (ev && (await pushTo(db, fv, { ...ev, to: l.uid }, data.users[l.uid].preferences)).ok) { out.leaders.add(l.uid); out.sent++; }
  }
  return out;
}

const mailer = () => nodemailer.createTransport({ service: "gmail", auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });

// Lập danh sách: bỏ việc đã nhắc qua email hôm nay và địa chỉ không nhận được thư
async function prepare(data, today, appUrl) {
  const emailedToday = t => (t.nudges || []).some(n => n.channel === "email" && String(n.at).slice(0, 10) === today);
  const plan = planDailyEmails({ ...data, today, appUrl });
  plan.members = plan.members.map(m => ({ ...m, items: m.items.filter(i => !emailedToday(data.tasksByProject[i.projectId].find(t => t.id === i.taskId) || {})) })).filter(m => m.items.length);
  const reach = async list => (await Promise.all(list.map(async x => [x, await canReceive(x.to)]))).filter(([, ok]) => ok).map(([x]) => x);
  const before = plan.members.length + plan.leaders.length;
  plan.members = await reach(plan.members);
  plan.leaders = await reach(plan.leaders);
  plan.skipped = before - plan.members.length - plan.leaders.length;
  return plan;
}

// Gửi thật + ghi lời nhắc vào việc (người được nhắc mở ONTA thấy banner “Bạn đang được nhắc”)
async function deliver(db, emails, today, appUrl, actor) {
  const m = mailer();
  const results = [];
  for (const e of emails) {
    try {
      await m.sendMail({ from: `ONTA <${process.env.GMAIL_USER}>`, to: e.to, replyTo: process.env.GMAIL_USER, subject: e.subject, text: e.text, html: e.html, headers: { "List-Unsubscribe": `<${appUrl}/#/account>`, "X-Entity-Ref-ID": `onta-${today}-${e.uid}` } });
      results.push({ to: e.to, ok: true });
      if (e.kind === "member") for (const i of e.items) {
        await db.collection("projects").doc(i.projectId).collection("tasks").doc(i.taskId).update({
          nudges: FieldValue.arrayUnion({ id: `email-${today}-${i.taskId}`, by: actor.by, byName: actor.byName, at: new Date().toISOString(), level: 1, msg: e.subject, channel: "email" })
        });
      }
    } catch (err) {
      if (/Invalid login|BadCredentials|535/i.test(err?.message || "")) throw err;
      results.push({ to: e.to, ok: false, error: err?.message });
    }
  }
  return { sent: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok) };
}
