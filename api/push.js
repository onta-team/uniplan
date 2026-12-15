// ONTA Connect – thông báo đẩy (Web Push).
//   GET  /api/push?mode=key           → khoá công khai VAPID (để trình duyệt đăng ký nhận) – không lộ gì bí mật
//   POST /api/push { mode: "ping", type, pid, tid }  (Bearer ID token) → máy chủ tự đọc việc, kiểm tra điều kiện rồi mới gửi
//   POST /api/push { mode: "test" }                  (Bearer ID token) → gửi thử tới thiết bị của chính mình
// Trình duyệt không gửi được nội dung tuỳ ý: tiêu đề / nội dung dựng từ dữ liệu thật trong Firestore (src/lib/push.js).
// Biến môi trường: FIREBASE_SERVICE_ACCOUNT, VITE_FIREBASE_API_KEY (đã có), VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.
import { eventFor, PING_TYPES, joinRequestEvent, v4Event } from "../src/lib/push.js";
import { pushReady, pushTo, pushTest } from "./_pushsend.js";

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

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({ ready: pushReady() && Boolean(process.env.FIREBASE_SERVICE_ACCOUNT), key: process.env.VAPID_PUBLIC_KEY?.trim() || null });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Chỉ GET / POST" });
  if (!pushReady() || !process.env.FIREBASE_SERVICE_ACCOUNT) return res.status(503).json({ error: "Máy chủ chưa cấu hình thông báo đẩy" });
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  try {
    const uid = await uidFromToken(req);
    if (!uid) return res.status(401).json({ error: "Cần đăng nhập" });
    const { db, FieldValue } = await firebase();
    // Cài đặt hệ thống: Admin tắt thông báo đẩy thì không gửi gì
    const cfg = (await db.collection("config").doc("app").get()).data() || {};
    if (cfg.notify?.push === false) return res.status(200).json({ ok: false, reason: "Thông báo đẩy đang tắt toàn hệ thống" });

    if (body.mode === "test") return res.status(200).json(await pushTest(db, uid));
    if (body.mode === "joinreq") {
      // Người gọi chỉ báo được yêu cầu CỦA CHÍNH MÌNH, vừa gửi (≤ 10 phút) – nội dung dựng từ dữ liệu thật
      if (!ID.test(body.pid || "")) return res.status(400).json({ error: "Thiếu nhóm" });
      const pRef = db.collection("projects").doc(body.pid);
      const [pSnap, rSnap] = await Promise.all([pRef.get(), pRef.collection("joinRequests").doc(uid).get()]);
      if (!pSnap.exists || !rSnap.exists) return res.status(200).json({ ok: false, reason: "Không có yêu cầu" });
      const r = rSnap.data();
      if (Date.now() - Date.parse(r.at || 0) > 10 * 60000) return res.status(200).json({ ok: false, reason: "Yêu cầu cũ" });
      const tSnap = r.part && ID.test(r.part) ? await pRef.collection("tasks").doc(r.part).get() : null;
      const ev = joinRequestEvent({ project: { id: pSnap.id, ...pSnap.data() }, req: r, uid, task: tSnap?.exists ? { id: tSnap.id, ...tSnap.data() } : null });
      if (ev.skip) return res.status(200).json({ ok: false, reason: ev.skip });
      const prefs = (await db.collection("users").doc(ev.to).get()).data()?.preferences || {};
      return res.status(200).json(await pushTo(db, FieldValue, ev, prefs));
    }
    if (body.mode === "v4") {
      // Giao diện V4 báo có thông báo mới cho thành viên khác trong nhóm (tối đa 20 sự kiện / lần)
      const events = Array.isArray(body.events) ? body.events.slice(0, 20) : [];
      const projects = {}, out = [];
      for (const e of events) {
        if (!ID.test(e?.pid || "")) { out.push({ ok: false, reason: "Thiếu nhóm" }); continue; }
        if (!(e.pid in projects)) { const s = await db.collection("projects").doc(e.pid).get(); projects[e.pid] = s.exists ? { id: s.id, ...s.data() } : null; }
        const ev = v4Event({ project: projects[e.pid], callerId: uid, to: e.to, kind: e.kind, key: e.key });
        if (ev.skip) { out.push({ ok: false, reason: ev.skip }); continue; }
        const prefs = (await db.collection("users").doc(ev.to).get()).data()?.preferences || {};
        out.push(await pushTo(db, FieldValue, ev, prefs));
      }
      return res.status(200).json({ ok: true, sent: out.filter(x => x.ok).length, results: out.map(x => x.ok ? "ok" : x.reason) });
    }
    if (body.mode !== "ping") return res.status(400).json({ error: "mode không hợp lệ" });
    if (!PING_TYPES.includes(body.type) || !ID.test(body.pid || "") || !ID.test(body.tid || "")) return res.status(400).json({ error: "Thiếu hoặc sai thông tin sự kiện" });
    const [pSnap, tSnap] = await Promise.all([db.collection("projects").doc(body.pid).get(), db.collection("projects").doc(body.pid).collection("tasks").doc(body.tid).get()]);
    if (!pSnap.exists || !tSnap.exists) return res.status(404).json({ error: "Không tìm thấy việc" });
    const ev = eventFor({ ping: body.type, project: { id: pSnap.id, ...pSnap.data() }, task: { id: tSnap.id, ...tSnap.data() }, callerId: uid });
    if (ev.skip) return res.status(200).json({ ok: false, reason: ev.skip });
    const prefs = (await db.collection("users").doc(ev.to).get()).data()?.preferences || {};
    return res.status(200).json(await pushTo(db, FieldValue, ev, prefs));
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: String(e?.message || e).slice(0, 200) });
  }
}
