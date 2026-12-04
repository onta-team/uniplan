// ONTA AI (gói Pro) – máy chủ gọi Claude cho trang "Sẵn sàng nộp".
//   GET  /api/ai                                  → { ready, limit } (không lộ khoá)
//   POST /api/ai { pid, taskId, mode, prompt }    (Bearer ID token)
//        mode: outline | sources | write | check | chat
// Chỉ thành viên của nhóm có Pro còn hạn mới dùng được; giới hạn lượt mỗi nhóm / mỗi người mỗi ngày.
// Kết quả lưu ở projects/{pid}/aiNotes/{taskId} để cả nhóm xem lại, không tốn lượt khi mở lại.
// AI dùng (theo khoá có trên máy chủ): ANTHROPIC_API_KEY → Claude (trả phí); nếu không có thì GEMINI_API_KEY → Google Gemini
//   (gói miễn phí, tạo khoá ở aistudio.google.com – không cần thẻ). Cần thêm FIREBASE_SERVICE_ACCOUNT, VITE_FIREBASE_API_KEY.
// Biến môi trường đặt trong Vercel – KHÔNG dán vào chat / không commit.
//   Tuỳ chọn: ONTA_AI_DAILY_LIMIT (mặc định 20 lượt / nhóm / ngày), ONTA_AI_MODEL (Claude, mặc định claude-opus-5-5),
//   GEMINI_MODEL (mặc định gemini-3.5-flash-lite).
import Anthropic from "@anthropic-ai/sdk";
import { AI_MODES, AI_DAILY_LIMIT, AI_USER_LIMIT, AI_PLUS_LIMIT, AI_CONSENT_V, PRO_ONLY_MODES, EXTRA_MODES, buildContext, SCHEMAS, SYSTEM, EFFORT, parseJson, normalize } from "../src/lib/aiStudio.js";
import { billingWorkspaceId } from "../src/lib/plans.js";
import { validatePlan, parseRubric } from "../src/lib/planF08.js";

let cache;
async function firebase() {
  if (!cache) {
    const { initializeApp, cert, getApps } = await import("firebase-admin/app");
    const fsMod = await import("firebase-admin/firestore");
    if (!getApps().length) {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
      initializeApp({ credential: cert(JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"))) });
    }
    cache = { db: fsMod.getFirestore(), FieldValue: fsMod.FieldValue };
  }
  return cache;
}

async function uidFromToken(req) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const key = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_WEB_API_KEY;
  if (!token || !key) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token }) });
  if (!r.ok) return null;
  return (await r.json()).users?.[0]?.localId || null;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MODES = [...AI_MODES.map(m => m.id), ...EXTRA_MODES];
const vnDay = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const limit = () => Math.max(1, Number(process.env.ONTA_AI_DAILY_LIMIT) || AI_DAILY_LIMIT);
const plusLimit = () => Math.max(1, Number(process.env.ONTA_AI_PLUS_LIMIT) || AI_PLUS_LIMIT);
const STATUS_VI = { todo: "chưa bắt đầu", doing: "đang làm", submitted: "đã nộp, chờ duyệt", changes: "cần sửa", approved: "đã duyệt", help: "cần hỗ trợ" };

// Một lượt gọi Claude. Có định dạng JSON cấu trúc; nếu máy chủ từ chối tham số thì gọi lại không có định dạng và tự tách JSON.
async function callClaude(client, { mode, context, prompt }) {
  const userText = `${context}\n\n${mode === "write" || mode === "chat" ? `YÊU CẦU CỦA SINH VIÊN: ${String(prompt || "").slice(0, 1500) || (mode === "write" ? "Viết nháp đoạn mở đầu cho phần này." : "Phần này nên cải thiện gì?")}` : mode === "sources" && String(prompt || "").trim() ? `CHỦ ĐỀ SINH VIÊN MUỐN TÌM NGUỒN: ${String(prompt).slice(0, 500)}` : ""}`.trim();
  const tools = mode === "sources" ? [{ type: "web_search_20260209", name: "web_search", max_uses: 4 }] : undefined;
  const base = {
    model: process.env.ONTA_AI_MODEL || "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    system: SYSTEM[mode] + `\nCấu trúc JSON bắt buộc: ${JSON.stringify(SCHEMAS[mode])}`,
    ...(tools ? { tools } : {})
  };
  const run = async withFormat => {
    let messages = [{ role: "user", content: userText }];
    const found = [];
    let text = "", stop = "";
    for (let turn = 0; turn < 4; turn++) {
      const r = await client.beta.messages.create({ ...base, output_config: { effort: EFFORT[mode], ...(withFormat ? { format: { type: "json_schema", schema: SCHEMAS[mode] } } : {}) }, messages });
      for (const b of r.content) {
        if (b.type === "web_search_tool_result" && Array.isArray(b.content)) b.content.forEach(x => x?.url && found.push({ url: x.url, title: x.title || "" }));
        if (b.type === "text") text += b.text;
      }
      stop = r.stop_reason;
      if (stop !== "pause_turn") break; // tìm kiếm dài: gửi lại để Claude làm tiếp
      messages = [...messages, { role: "assistant", content: r.content }];
    }
    return { text, stop, found };
  };
  let out;
  try { out = await run(true); }
  catch (e) {
    if (e instanceof Anthropic.BadRequestError) out = await run(false);
    else throw e;
  }
  if (out.stop === "refusal") return { refused: true };
  return { data: normalize(mode, parseJson(out.text), out.found), truncated: out.stop === "max_tokens" };
}

// Google Gemini (gói miễn phí). Tìm nguồn dùng Google Search grounding: link lấy từ kết quả tìm kiếm thật của Google.
const host = u => { try { return new URL(u).hostname.replace(/^www./, ""); } catch { return ""; } };
export async function callGemini({ mode, context, prompt }) {
  const userText = `${context}

${mode === "write" || mode === "chat" ? `YÊU CẦU CỦA SINH VIÊN: ${String(prompt || "").slice(0, 1500) || (mode === "write" ? "Viết nháp đoạn mở đầu cho phần này." : "Phần này nên cải thiện gì?")}` : mode === "sources" && String(prompt || "").trim() ? `CHỦ ĐỀ SINH VIÊN MUỐN TÌM NGUỒN: ${String(prompt).slice(0, 500)}` : ""}`.trim();
  const search = mode === "sources";
  // Tên model: ưu tiên biến môi trường, rồi bản Flash mới nhất; model bị Google ngừng (404) thì thử tên kế tiếp
  // Mỗi model có hạn mức miễn phí riêng: model hết lượt (429), bận (500/503) hoặc đã ngừng (404) → thử model kế tiếp
  // Google (12/2026): gemini-2.5-* đã ngừng cho người dùng mới, khuyên dùng gemini-3.5-flash-lite (nhanh, có gói miễn phí).
  const models = [...new Set([process.env.GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-flash-latest"].filter(Boolean))];
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM[mode] + `
Chỉ trả về một đối tượng JSON đúng cấu trúc: ${JSON.stringify(SCHEMAS[mode])}` }] },
    contents: [{ role: "user", parts: [{ text: userText }] }],
    generationConfig: { temperature: mode === "check" ? 0.2 : 0.6, maxOutputTokens: 8192, ...(search ? {} : { responseMimeType: "application/json" }) },
    ...(search ? { tools: [{ google_search: {} }] } : {})
  };
  let r = { ok: false, status: 503 }, j = {};
  const started = Date.now();
  for (const model of models) {
    const budget = 45000 - (Date.now() - started); // tổng thời gian chờ tối đa ~45 giây, không để người dùng chờ mãi
    if (budget < 5000) break;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY }, body: JSON.stringify(body), signal: AbortSignal.timeout(Math.min(budget, 25000)) });
      j = await r.json().catch(() => ({}));
    } catch (e) { r = { ok: false, status: 503 }; j = { error: { message: e?.name === "TimeoutError" ? "Quá thời gian chờ" : String(e?.message || e) } }; }
    if (r.ok || ![404, 429, 500, 503].includes(r.status)) break;
    console.error(`Gemini ${model} → ${r.status}:`, String(j?.error?.message || "").slice(0, 300)); // xem trong Vercel Logs
  }
  if (!r.ok) throw Object.assign(new Error(j?.error?.message || `Gemini lỗi ${r.status}`), { gemini: r.status });
  const c = j.candidates?.[0];
  if (!c || ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST"].includes(c.finishReason)) return { refused: true };
  const text = (c.content?.parts || []).map(p => p.text || "").join("");
  // Nguồn thật từ Google Search: tên miền + link (link chuyển hướng của Google, mở ra trang gốc)
  const chunks = (c.groundingMetadata?.groundingChunks || []).map(g => g.web).filter(w => w?.uri);
  let data = parseJson(text);
  if (search) {
    const byDomain = new Map(chunks.map(w => [String(w.title || "").replace(/^www./, ""), w]));
    const items = (data?.items || []).map(x => { const w = byDomain.get(host(x.url)) || byDomain.get(String(x.title || "").toLowerCase()); return w ? { title: x.title || w.title, url: x.url && host(x.url) === w.title ? x.url : w.uri, why: x.why } : null; }).filter(Boolean);
    const list = items.length ? items : chunks.slice(0, 6).map(w => ({ title: w.title, url: w.uri, why: "Nguồn Google tìm thấy cho phần này – mở để xem nội dung phù hợp." }));
    data = { items: list, note: data?.note || "" };
    return { data: normalize("sources", data, list.map(x => ({ url: x.url, title: x.title }))), truncated: c.finishReason === "MAX_TOKENS" };
  }
  return { data: normalize(mode, data), truncated: c.finishReason === "MAX_TOKENS" };
}

const provider = () => (process.env.ANTHROPIC_API_KEY ? "claude" : process.env.GEMINI_API_KEY ? "gemini" : null);

export default async function handler(req, res) {
  const ready = Boolean(provider() && process.env.FIREBASE_SERVICE_ACCOUNT);
  if (req.method === "GET") return res.status(200).json({ ready, limit: limit(), plusLimit: plusLimit(), provider: provider(), consentV: AI_CONSENT_V });
  if (req.method !== "POST") return res.status(405).json({ error: "Chỉ GET / POST" });
  if (!ready) return res.status(503).json({ error: "ONTA AI chưa được bật trên máy chủ (quản trị cần thêm khoá AI).", code: "not_ready" });
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const { pid, mode } = body;
  const planMode = mode === "plan"; // F08: lập kế hoạch cấp nhóm – không gắn với một phần bài
  const taskId = planMode ? "_plan" : body.taskId;
  if (!ID.test(pid || "") || !ID.test(taskId || "") || !MODES.includes(mode)) return res.status(400).json({ error: "Thiếu nhóm, phần bài hoặc chế độ" });
  if (planMode && String(body.brief || "").trim().length < 20) return res.status(400).json({ error: "Dán đề bài (ít nhất vài câu) trước khi lập kế hoạch" });
  if ((mode === "chat") && !String(body.prompt || "").trim()) return res.status(400).json({ error: "Nhập câu hỏi trước khi gửi" });
  try {
    const uid = await uidFromToken(req);
    if (!uid) return res.status(401).json({ error: "Cần đăng nhập" });
    const { db, FieldValue } = await firebase();
    const pRef = db.collection("projects").doc(pid);
    const [pSnap, tSnap, dSnap, bSnap] = await Promise.all([pRef.get(), pRef.collection("tasks").doc(taskId).get(), pRef.collection("drafts").doc(taskId).get(), db.collection("billing").doc(billingWorkspaceId("project", pid)).get()]);
    if (!pSnap.exists || (!planMode && !tSnap.exists)) return res.status(404).json({ error: "Không tìm thấy nhóm hoặc phần bài" });
    const project = pSnap.data();
    if (!(project.memberIds || []).includes(uid)) return res.status(403).json({ error: "Bạn không ở trong nhóm này" });
    if (planMode && project.leaderId !== uid) return res.status(403).json({ error: "Chỉ nhóm trưởng lập kế hoạch cho nhóm" });
    if (project.members?.[uid]?.role === "teacher") return res.status(403).json({ error: "ONTA AI dành cho thành viên làm bài" });
    // Quyền: nhóm có Pro (20 lượt/ngày dùng chung) hoặc người dùng có Plus cá nhân (5 lượt/ngày)
    const bill = bSnap.data();
    const pro = bill?.tier === "pro" && (bill.untilMs || 0) > Date.now();
    let plus = false;
    if (!pro) { const me = (await db.collection("billing").doc(`user_${uid}`).get()).data(); plus = ["plus", "pro"].includes(me?.tier) && (me.untilMs || 0) > Date.now(); }
    if (!pro && !plus) return res.status(402).json({ error: "ONTA AI dành cho Plus (cá nhân) và Pro (cả nhóm). Nâng cấp để dùng.", code: "need_plan" });
    if (!pro && PRO_ONLY_MODES.includes(mode)) return res.status(402).json({ error: mode === "crosscheck" ? "Đối chiếu với bài chung thuộc gói Pro của nhóm." : "Tìm nguồn trên mạng thuộc gói Pro của nhóm.", code: "need_pro" });

    // AI miễn phí (Gemini): chỉ gửi nội dung khi người dùng đã đồng ý (lưu trong hồ sơ)
    if (provider() === "gemini") {
      const prefs = (await db.collection("users").doc(uid).get()).data()?.preferences || {};
      if (prefs.aiConsent?.v !== AI_CONSENT_V) return res.status(412).json({ error: "Cần đồng ý gửi nội dung phần bài tới AI trước khi dùng.", code: "consent" });
    }

    // Giới hạn lượt / ngày (giữ trong hạn mức miễn phí; không tự chuyển sang trả phí)
    const day = vnDay();
    const max = pro ? limit() : plusLimit();
    const uRef = db.collection("aiUsage").doc(pro ? `${pid}_${day}` : `user_${uid}_${day}`);
    let used = 0;
    const okQuota = await db.runTransaction(async t => {
      const u = (await t.get(uRef)).data() || {};
      used = u.count || 0;
      if (used >= max || (pro && (u.by?.[uid] || 0) >= AI_USER_LIMIT)) return false;
      t.set(uRef, { scope: pro ? "group" : "user", pid, uid: pro ? null : uid, day, count: FieldValue.increment(1), [`by.${uid}`]: FieldValue.increment(1), [`modes.${mode}`]: FieldValue.increment(1), at: new Date().toISOString() }, { merge: true });
      return true;
    });
    if (!okQuota) return res.status(429).json({ error: pro ? `Nhóm đã dùng hết lượt ONTA AI hôm nay (${max} lượt / nhóm, tối đa ${AI_USER_LIMIT} lượt / người). Các công cụ kiểm tra của ONTA vẫn dùng được.` : `Bạn đã dùng hết ${max} lượt ONTA AI hôm nay (Plus). Các công cụ kiểm tra của ONTA vẫn dùng được.`, code: "quota" });

    const tasksSnap = await pRef.collection("tasks").get();
    const parts = tasksSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(t => !t.deferred).sort((a, b) => (a.order ?? 99) - (b.order ?? 99)).map(t => ({ title: t.title, status: STATUS_VI[t.status] || t.status }));
    const reqSnap = await pRef.collection("requirements").limit(40).get().catch(() => ({ docs: [] }));
    const reqs = reqSnap.docs.map(d => d.data()).filter(r => r.text);
    // Đối chiếu (Pro): thêm nội dung rút gọn của các phần khác và Sổ số liệu chung của nhóm
    let others = [], facts = [];
    if (mode === "crosscheck") {
      const [dAll, fAll] = await Promise.all([pRef.collection("drafts").get(), pRef.collection("facts").limit(40).get().catch(() => ({ docs: [] }))]);
      const title = Object.fromEntries(tasksSnap.docs.map(d => [d.id, d.data().title]));
      others = dAll.docs.filter(d => d.id !== taskId && title[d.id] && d.data().text).map(d => ({ title: title[d.id], text: d.data().text }));
      facts = fAll.docs.map(d => d.data()).filter(f => f.name);
    }
    // F08: ngữ cảnh lập kế hoạch = đề bài + rubric + số ngày tới hạn + số người (không gửi tên thành viên)
    const today = vnDay();
    const due = /^\d{4}-\d{2}-\d{2}$/.test(String(body.deadline || "")) ? body.deadline : project.deadline || "";
    const days = due ? Math.max(3, Math.round((Date.parse(due) - Date.parse(today)) / 86400000)) : 14;
    const context = planMode
      ? [`Môn học: ${String(project.course || "").slice(0, 120)}`, `Hôm nay: ${today}. Hạn nộp: ${due || "chưa có – giả định 14 ngày"}. SỐ NGÀY TỚI HẠN: ${days}.`,
        `Số thành viên làm bài: ${(project.memberIds || []).filter(m => project.members?.[m]?.role !== "teacher").length}.`,
        `ĐỀ BÀI GỐC:\n"""\n${String(body.brief).slice(0, 6000)}\n"""`,
        String(body.rubric || "").trim() ? `RUBRIC / TIÊU CHÍ CHẤM:\n"""\n${String(body.rubric).slice(0, 2000)}\n"""` : "Không có rubric."].join("\n\n")
      : buildContext({ project, task: tSnap.data(), parts, reqs, draft: dSnap.exists ? dSnap.data() : null, others, facts });

    let r;
    try { r = provider() === "claude" ? await callClaude(new Anthropic(), { mode, context, prompt: body.prompt }) : await callGemini({ mode, context, prompt: body.prompt }); }
    catch (e) {
      await uRef.set({ count: FieldValue.increment(-1), [`by.${uid}`]: FieldValue.increment(-1) }, { merge: true }).catch(() => {}); // lỗi phía AI: trả lại lượt
      if (e instanceof Anthropic.AuthenticationError || [400, 401, 403].includes(e?.gemini) && /key/i.test(e.message)) return res.status(503).json({ error: "Khoá AI trên máy chủ không hợp lệ – báo quản trị ONTA.", code: "bad_key" });
      if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError || [429, 500, 503].includes(e?.gemini)) return res.status(503).json({ error: "ONTA AI miễn phí đang quá tải – thử lại sau ít phút." });
      throw e;
    }
    if (r.refused) return res.status(200).json({ ok: false, error: "ONTA AI không trả lời yêu cầu này. Hãy hỏi về nội dung phần bài." });
    if (!r.data) return res.status(502).json({ error: "ONTA AI trả kết quả không đọc được – thử lại." });

    if (mode === "crosscheck" && Array.isArray(r.data.items)) {
      // F09: bằng chứng AI trích phải có thật trong bài đang kiểm tra – không có thì hạ xuống “chưa đủ dữ liệu”, không cho dựng trích dẫn giả
      const pool = [dSnap.exists ? dSnap.data().text || "" : "", ...others.map(o => o.text || "")].join("\n").replace(/\s+/g, " ").toLowerCase();
      r.data.items = r.data.items.map(x => (x.quote && !pool.includes(x.quote.replace(/\s+/g, " ").toLowerCase().replace(/^["“]|["”]$/g, "")) ? { ...x, status: "unknown", detail: `${x.detail} (Không tìm thấy câu trích dẫn trong bài – cần tự kiểm tra.)`, quote: "" } : x));
    }
    if (planMode) {
      // Kế hoạch AI chỉ là đề xuất: kiểm tra bằng logic lập trình (hạn, mốc nháp, vòng tròn, trùng việc, yêu cầu chưa có người làm)
      const rub = parseRubric(String(body.rubric || ""));
      const checked = validatePlan({ ...r.data, days, deadline: due, rubric: r.data.rubric?.length ? r.data.rubric : rub.items });
      r.data = { ...checked.plan, unclear: due ? (checked.plan.unclear || []).filter(u => !/hạn nộp/i.test(u)) : checked.plan.unclear, note: r.data.note || "", issues: checked.issues, ok: checked.ok, source: "ai" };
    }
    const at = new Date().toISOString();
    const note = { result: r.data, at, by: uid, provider: provider(), ...(mode === "write" || mode === "chat" || (mode === "sources" && body.prompt) ? { prompt: String(body.prompt || "").slice(0, 500) } : {}) };
    await pRef.collection("aiNotes").doc(taskId).set({ [mode]: note, updatedAt: at }, { merge: true });
    await db.collection("events").doc().set({ type: "ai_use", pid, uid, meta: mode, at }).catch(() => {});
    return res.status(200).json({ ok: true, mode, ...note, scope: pro ? "group" : "user", remaining: Math.max(0, max - used - 1), truncated: r.truncated || false });
  } catch (e) {
    console.error("ONTA AI lỗi:", e?.gemini || "", String(e?.message || e).slice(0, 500));
    return res.status(500).json({ error: `ONTA AI gặp lỗi – thử lại sau. (${String(e?.message || e).slice(0, 140)})` });
  }
}
