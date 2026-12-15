// ONTA AI Planner – máy chủ cho AI đọc đề tài và lập kế hoạch nhóm.
//   GET  /api/ai-planner                 → { ready } (không lộ khoá)
//   POST /api/ai-planner { input, consent? }   (Bearer ID token)
// Bộ máy (đọc đề, thư viện cách làm, kiểm tra, sửa) nằm ở ONTA-AI-Planner-Claude-Handoff, được gói vào api/_planner-engine.cjs
// khi chạy `node build.mjs --main` trong onta-demo-v4.4. Không sửa tay file gói.
// Dùng GEMINI_API_KEY (gói miễn phí). Không tự chuyển sang model trả phí, không thử lại khi bị 429.
// Tuỳ chọn: GEMINI_PLANNER_MODEL, ONTA_PLANNER_USER_CALLS (mặc định 20 lượt gọi / người / ngày), ONTA_PLANNER_ALL_CALLS (400 / ngày).
import { createRequire } from "node:module";
import { AI_CONSENT_V } from "../src/lib/aiStudio.js";
const { runPlannerPipeline, GeminiFreeClient } = createRequire(import.meta.url)("./_planner-engine.cjs");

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

const vnDay = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const num = (v, d) => Math.max(1, Number(v) || d);
const MODELS = () => [...new Set([process.env.GEMINI_PLANNER_MODEL, process.env.GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-flash-lite-latest"].filter(Boolean))];
const INPUT_CODES = ["MISSING_PROJECT_TITLE", "DEADLINE_IN_PAST", "INVALID_DEADLINE", "MEANINGLESS_TITLE", "INVALID_MEMBER_COUNT", "INPUT_TOO_LONG", "INVALID_"];
class Quota extends Error {}

// Chỉ gửi lại phần giao diện cần; không gửi đề gốc, prompt hay thông tin máy chủ.
const pick = r => ({
  mode: r.mode, state: r.state,
  plan: {
    domain: r.understanding.domain, assignmentType: r.understanding.assignmentType, objective: r.understanding.objective,
    requirements: r.plan.requirements, lockedConditions: r.plan.lockedConditions, assumptions: r.plan.assumptions, suggestions: r.plan.suggestions,
    clarifications: r.plan.clarifications, contradictions: r.plan.contradictions,
    tasks: r.plan.tasks.map(t => ({ taskId: t.taskId, title: t.title, section: t.section, objective: t.objective, deliverable: t.deliverable, requirementIds: t.requirementIds, estimatedHours: t.estimatedHours, deadline: t.deadline, dependencies: t.dependencies, steps: t.steps })),
    validation: { status: r.plan.validation.status, ruleStatus: r.plan.validation.ruleStatus, semanticStatus: r.plan.validation.semanticStatus, issues: r.plan.validation.issues, warnings: r.plan.validation.warnings }
  }
});

export default async function handler(req, res) {
  const ready = Boolean(process.env.GEMINI_API_KEY && process.env.FIREBASE_SERVICE_ACCOUNT);
  if (req.method === "GET") return res.status(200).json({ ready, consentV: AI_CONSENT_V });
  if (req.method !== "POST") return res.status(405).json({ error: "Chỉ GET / POST" });
  if (!ready) return res.status(503).json({ error: "AI đọc đề chưa được bật trên máy chủ.", code: "not_ready" });
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const input = body.input && typeof body.input === "object" ? body.input : null;
  if (!input) return res.status(400).json({ error: "Thiếu đề tài", code: "INVALID_INPUT" });
  if (JSON.stringify(input).length > 120000) return res.status(413).json({ error: "Đề dán vào quá dài. Hãy bỏ bớt phần không cần.", code: "INPUT_TOO_LONG" });
  const started = Date.now();
  let uid = null, attempts = 0, outcome = "error";
  try {
    uid = await uidFromToken(req);
    if (!uid) return res.status(401).json({ error: "Cần đăng nhập", code: "auth" });
    const { db, FieldValue } = await firebase();
    // Gói Gemini miễn phí: chỉ gửi đề khi người dùng đã đồng ý (dùng chung đồng ý của ONTA AI).
    const uRef = db.collection("users").doc(uid);
    if (body.consent === true) await uRef.set({ preferences: { aiConsent: { v: AI_CONSENT_V, at: new Date().toISOString() } } }, { merge: true });
    else if ((await uRef.get()).data()?.preferences?.aiConsent?.v !== AI_CONSENT_V) { outcome = "consent"; return res.status(412).json({ error: "Cần đồng ý gửi đề tài tới AI trước.", code: "consent" }); }

    // Giữ lượt trước MỖI lần gọi AI, đếm theo người và toàn hệ thống trong ngày.
    const day = vnDay(), qRef = db.collection("aiUsage").doc(`planner_${day}`);
    const beforeCall = ({ purpose }) => db.runTransaction(async t => {
      const q = (await t.get(qRef)).data() || {};
      if ((q.count || 0) >= num(process.env.ONTA_PLANNER_ALL_CALLS, 400) || (q.by?.[uid] || 0) >= num(process.env.ONTA_PLANNER_USER_CALLS, 20)) throw new Quota("quota");
      t.set(qRef, { scope: "planner", day, count: FieldValue.increment(1), [`by.${uid}`]: FieldValue.increment(1), [`purpose.${purpose}`]: FieldValue.increment(1), at: new Date().toISOString() }, { merge: true });
    });
    let result, lastErr;
    for (const model of MODELS()) {
      // Mỗi model một máy khách: tối đa 4 lượt gọi (hiểu đề, lập kế hoạch, tối đa 2 lần sửa). Model ngừng (404) thì thử tên kế tiếp.
      const client = new GeminiFreeClient({ apiKey: process.env.GEMINI_API_KEY, model, liveEnabled: true, maxCalls: 4, cooldownMs: 300, timeoutMs: 30000, deadlineAt: started + 56000, beforeCall });
      try { result = await runPlannerPipeline(input, { geminiClient: client, review: false }); attempts += client.used; break; }
      catch (e) { attempts += client.used; lastErr = e; if (e?.statusCode !== 404) break; }
    }
    if (!result) throw lastErr;
    outcome = "ok";
    return res.status(200).json({ ok: true, ...pick(result) });
  } catch (e) {
    const msg = String(e?.message || e);
    if (e instanceof Quota || /^GEMINI_HTTP_429|^AI_CALL_LIMIT/.test(msg)) { outcome = "quota"; return res.status(429).json({ error: "AI đọc đề đã hết lượt hôm nay. ONTA dùng bản nháp từ thư viện cách làm.", code: "quota" }); }
    const code = INPUT_CODES.find(c => msg.startsWith(c));
    if (code) { outcome = "input"; return res.status(400).json({ error: e.inputIssues?.[0]?.message || "Đề tài hoặc hạn nộp chưa hợp lệ.", code: msg.split(" ")[0] }); }
    console.error("AI Planner lỗi:", msg.slice(0, 300), e?.detail ? "| Google: " + e.detail : "");
    return res.status(503).json({ error: "AI chưa đọc được đề lúc này. ONTA dùng bản nháp từ thư viện cách làm.", code: "ai_unavailable" });
  } finally {
    // Nhật ký không chứa đề tài hay nội dung người dùng.
    if (uid && cache) cache.db.collection("events").doc().set({ type: "ai_planner", uid, meta: outcome, attempts, ms: Date.now() - started, at: new Date().toISOString() }).catch(() => {});
  }
}
