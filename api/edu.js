// ONTA Educator – phần chạy trên máy chủ.
//   POST { mode: "progress", list: [{ cid, pid }] }  (Bearer ID token của giảng viên) → { data: { pid: tiến độ } }
//     Máy chủ kiểm tra: giảng viên đã được duyệt, là người dạy lớp đó, nhóm đã được duyệt vào lớp. Chỉ trả tên việc, người làm, hạn,
//     tình trạng và bài ĐÃ nghiệm thu; không trả quỹ, đấu thầu, bản nháp (lọc ở src/lib/edu.js).
//   POST { mode: "notify", cid, pid, kind } → báo đẩy cho nhóm trưởng (giảng viên gọi) hoặc giảng viên (nhóm trưởng gọi).
// Biến môi trường: FIREBASE_SERVICE_ACCOUNT, VITE_FIREBASE_API_KEY (đã có).
import { progressOf, tasksFromWork } from "../src/lib/edu.js";
import { pushReady, pushTo } from "./_pushsend.js";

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
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, ""), key = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_WEB_API_KEY;
  if (!token || !key) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token }) });
  return r.ok ? (await r.json()).users?.[0]?.localId || null : null;
}
const ID = /^[A-Za-z0-9_-]{1,64}$/, MAX = 120;
const clean = n => String(n || "").replace(/\(.*?\)/g, "").trim() || "Thành viên";
const todayVN = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const KINDS = {
  assign: ["group", "assigned", "Giảng viên giao đề bài mới"], note: ["group", "review", "Giảng viên góp ý cho nhóm"], review: ["group", "review", "Giảng viên đã nhận xét bài của nhóm"], linked: ["group", "group", "Nhóm đã được vào lớp"],
  sub: ["teacher", "review", "Có bài mới xin góp ý"], reply: ["teacher", "review", "Nhóm đã trả lời góp ý"], link: ["teacher", "group", "Có nhóm xin vào lớp"]
};

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Chỉ nhận POST" });
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return res.status(503).json({ error: "Máy chủ chưa cấu hình" });
  let body;
  try { body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {}; } catch { return res.status(400).json({ error: "Yêu cầu không hợp lệ" }); }
  try {
    const uid = await uidFromToken(req);
    if (!uid) return res.status(401).json({ error: "Cần đăng nhập lại" });
    const { db, FieldValue } = await firebase();
    const classOf = cid => db.collection("classes").doc(cid).get(), linkOf = (cid, pid) => db.collection("classes").doc(cid).collection("links").doc(pid).get();

    if (body.mode === "progress") {
      const list = (Array.isArray(body.list) ? body.list : []).filter(x => ID.test(x?.cid || "") && ID.test(x?.pid || "")).slice(0, MAX);
      if ((await db.collection("educators").doc(uid).get()).data()?.status !== "approved") return res.status(403).json({ error: "Tài khoản giảng viên chưa được xác minh" });
      const mine = {}; await Promise.all([...new Set(list.map(x => x.cid))].map(async cid => { mine[cid] = (await classOf(cid)).data()?.teacherId === uid; }));
      const data = {}, today = todayVN();
      await Promise.all(list.filter(x => mine[x.cid]).map(async ({ cid, pid }) => {
        if ((await linkOf(cid, pid)).data()?.status !== "approved") return;
        const ref = db.collection("projects").doc(pid), [p, st] = await Promise.all([ref.get(), ref.collection("v4").doc("state").get()]);
        if (!p.exists) return;
        const pj = p.data(), members = Object.values(pj.members || {}).filter(m => m.role !== "teacher").map(m => clean(m.name));
        data[pid] = { ...progressOf({ tasks: tasksFromWork(st.data()?.work), members, leader: clean(pj.members?.[pj.leaderId]?.name), today, at: st.data()?.updatedAt || "" }), groupName: pj.name };
      }));
      return res.status(200).json({ ok: true, data });
    }

    if (body.mode === "notify") {
      const k = KINDS[body.kind];
      if (!k || !ID.test(body.cid || "") || !ID.test(body.pid || "")) return res.status(400).json({ error: "Thiếu thông tin" });
      if (!pushReady()) return res.status(200).json({ ok: false, reason: "Chưa cấu hình thông báo đẩy" });
      const [c, l, p] = await Promise.all([classOf(body.cid), linkOf(body.cid, body.pid), db.collection("projects").doc(body.pid).get()]);
      if (!c.exists || !l.exists || !p.exists) return res.status(200).json({ ok: false });
      const teacher = c.data().teacherId, leader = p.data().leaderId, toGroup = k[0] === "group";
      if (uid !== (toGroup ? teacher : leader)) return res.status(403).json({ error: "Không có quyền" });
      if (l.data().status !== "approved" && body.kind !== "link") return res.status(200).json({ ok: false });
      const to = toGroup ? leader : teacher, prefs = (await db.collection("users").doc(to).get()).data()?.preferences || {};
      // Nội dung do máy chủ viết sẵn; mỗi loại tối đa một tin cho một nhóm trong 5 phút
      const ev = { to, type: k[1], key: `edu:${body.kind}:${body.cid}:${body.pid}:${Math.floor(Date.now() / 300000)}`, tag: `onta-edu-${body.cid}-${body.kind}`, title: k[2], body: `${c.data().name} · ${p.data().name}`, url: toGroup ? "/#/giang-vien-cua-nhom" : "/#/giang-vien" };
      return res.status(200).json(await pushTo(db, FieldValue, ev, prefs));
    }
    return res.status(400).json({ error: "Yêu cầu không hợp lệ" });
  } catch (e) {
    console.error("edu", e?.message);
    return res.status(500).json({ error: "Máy chủ gặp lỗi. Hãy thử lại sau ít phút." });
  }
}
