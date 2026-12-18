// BACKEND FIREBASE – Authentication (email/mật khẩu) + Cloud Firestore (realtime).
// Cấu trúc dữ liệu:
//   users/{uid}                         hồ sơ người dùng
//   users/{uid}/personal/{id}           việc cá nhân
//   projects/{projectId}                nhóm / dự án (memberIds, members{uid:{name,email,role}})
//   projects/{projectId}/tasks/{id}     công việc
//   projects/{projectId}/activity/{id}  lịch sử hoạt động
//   invites/{code}                      mã mời → { projectId, role }
//   projects/{id}/joinRequests/{uid}    yêu cầu vào nhóm chờ nhóm trưởng duyệt
//   admins/{uid}                        tài khoản quản trị (chỉ tạo trong Firebase Console)
//   billing/{billingWorkspaceId}        gói của nhóm/workspace { tier, until, kind, targetId } – chỉ admin ghi
//   adminLogs/{id}                      nhật ký thao tác của admin
import { classCode } from "../lib/edu.js";
import { initializeApp } from "firebase/app";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  updateProfile, signOut as fbSignOut, sendPasswordResetEmail, sendEmailVerification,
  EmailAuthProvider, reauthenticateWithCredential, updatePassword
} from "firebase/auth";
import {
  getFirestore, collection, doc, query, where, orderBy, limit, onSnapshot, getDoc, setDoc,
  updateDoc, deleteDoc, addDoc, writeBatch, arrayUnion, arrayRemove, deleteField, getDocs, startAfter, runTransaction
} from "firebase/firestore";

/**
 * Đọc nhiều bản ghi theo trang (Firestore từ chối limit quá lớn – limit(20000) trả "invalid-argument").
 * Mỗi trang 5.000 bản ghi, mới nhất trước, dừng khi đủ max hoặc hết dữ liệu.
 */
async function pagedSince(fs, col, field, sinceIso, max, map) {
  const PAGE = 5000;
  const out = [];
  let last = null;
  while (out.length < max) {
    const parts = [collection(fs, col), where(field, ">=", sinceIso), orderBy(field, "desc"), ...(last ? [startAfter(last)] : []), limit(Math.min(PAGE, max - out.length))];
    const snap = await guard(getDocs(query(...parts)));
    snap.docs.forEach(d => out.push(map(d)));
    if (snap.docs.length < PAGE) break;
    last = snap.docs[snap.docs.length - 1];
  }
  return out;
}
import { firebaseConfig } from "./config.js";
import { v4Next } from "../lib/v4Merge.js";
import { fileToBase64, splitChunks, base64ToBlob } from "../lib/fileStore.js";
import { inviteCode, nowIso } from "../lib/utils.js";
import { untilMsOf, billingWorkspaceId } from "../lib/plans.js";
import { decidePayment } from "../lib/payment.js";
import { JOIN_ERR } from "../lib/joinGate.js";

// ONTA Connect: gọi máy chủ thông báo đẩy (Vercel) kèm ID token
async function callZalo(body) {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch("/api/zalo", { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = {};
  try { j = await r.json(); } catch { /* không phải JSON */ }
  if (!r.ok) throw Object.assign(new Error(j.error || `Máy chủ trả lỗi ${r.status}`), { status: r.status });
  return j;
}
async function callPush(body) {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  let j = {};
  try { j = await r.json(); } catch { /* không phải JSON */ }
  if (!r.ok) throw Object.assign(new Error(j.error || `Máy chủ trả lỗi ${r.status}`), { status: r.status });
  return j;
}

async function callEdu(body) {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch("/api/edu", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  let j = {};
  try { j = await r.json(); } catch { /* không phải JSON */ }
  if (!r.ok) throw new Error(j.error || "Máy chủ chưa trả lời. Hãy thử lại sau ít phút.");
  return j;
}

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
auth.languageCode = "vi"; // email đặt lại mật khẩu / xác minh gửi bằng tiếng Việt
const fs = getFirestore(app);

const withId = snap => ({ id: snap.id, ...snap.data() });
/** Mã truy vết cho Audit Log (đối chiếu khi điều tra). */
const traceId = () => `TR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

const AUTH_ERRORS = {
  "auth/invalid-credential": "Email hoặc mật khẩu không đúng.",
  "auth/wrong-password": "Email hoặc mật khẩu không đúng.",
  "auth/user-not-found": "Không tìm thấy tài khoản với email này.",
  "auth/email-already-in-use": "Email đã được sử dụng.",
  "auth/weak-password": "Mật khẩu cần ít nhất 6 ký tự.",
  "auth/invalid-email": "Email không hợp lệ.",
  "auth/too-many-requests": "Bạn thử quá nhiều lần, vui lòng đợi một lát.",
  "auth/network-request-failed": "Mất kết nối mạng.",
  "auth/requires-recent-login": "Phiên đăng nhập đã lâu – hãy đăng xuất, đăng nhập lại rồi đổi mật khẩu.",
  "auth/missing-password": "Vui lòng nhập mật khẩu."
};

function friendly(error) {
  const msg = AUTH_ERRORS[error?.code];
  if (msg) return new Error(msg);
  if (error?.code === "permission-denied") return new Error("Bạn không có quyền thực hiện thao tác này.");
  return error instanceof Error ? error : new Error(String(error));
}

async function guard(promise) {
  try { return await promise; } catch (e) { throw friendly(e); }
}

// Tên vừa nhập khi đăng ký: Firebase báo "đã đăng nhập" trước khi kịp lưu displayName,
// nên giữ tạm tên này để không lấy nhầm phần đầu email làm tên.
let pendingName = "";
const profileNames = {};

function toUser(fbUser) {
  if (!fbUser) return null;
  const name = fbUser.displayName || pendingName || profileNames[fbUser.uid] || fbUser.email.split("@")[0];
  return { id: fbUser.uid, name, email: fbUser.email, emailVerified: fbUser.emailVerified };
}

async function uniqueCode() {
  for (let i = 0; i < 6; i++) {
    const code = inviteCode();
    const snap = await getDoc(doc(fs, "invites", code));
    if (!snap.exists()) return code;
  }
  throw new Error("Không tạo được mã mời, vui lòng thử lại.");
}

const authListeners = new Set();

export const backend = {
  mode: "firebase",

  // ---------- Xác thực ----------
  onAuth(cb) {
    authListeners.add(cb);
    const unsub = onAuthStateChanged(auth, async u => {
      // Tài khoản cũ chưa có displayName: lấy tên từ hồ sơ users/{uid}
      if (u && !u.displayName && !pendingName && !profileNames[u.uid]) {
        try { const snap = await getDoc(doc(fs, "users", u.uid)); if (snap.exists() && snap.data().name) profileNames[u.uid] = snap.data().name; } catch { /* bỏ qua */ }
      }
      cb(toUser(u));
    });
    return () => { authListeners.delete(cb); unsub(); };
  },

  demoUsers() { return []; },

  // Xác minh email (cần cho tài khoản chủ sở hữu mở quyền quản trị)
  async sendVerifyEmail(back = "/admin") {
    await guard(sendEmailVerification(auth.currentUser, { url: `${window.location.origin}/#${back}` }));
  },
  async refreshAuth() {
    await auth.currentUser?.reload();
    await auth.currentUser?.getIdToken(true); // token mới mang email_verified cho Firestore rules
    const user = toUser(auth.currentUser);
    authListeners.forEach(fn => fn(user));
    return user;
  },

  async signIn(email, password) {
    await guard(signInWithEmailAndPassword(auth, email.trim(), password));
  },

  async signUp(name, email, password) {
    pendingName = name.trim();
    let cred;
    try { cred = await guard(createUserWithEmailAndPassword(auth, email.trim(), password)); } catch (e) { pendingName = ""; throw e; }
    await updateProfile(cred.user, { displayName: name.trim() });
    pendingName = "";
    await setDoc(doc(fs, "users", cred.user.uid), { name: name.trim(), email: cred.user.email, createdAt: nowIso() });
    const user = toUser(auth.currentUser);
    authListeners.forEach(fn => fn(user)); // cập nhật tên hiển thị ngay sau khi đăng ký
  },

  async signOut() { await fbSignOut(auth); },

  // Không gian mặc định (Education / Work / Family) – lưu trong hồ sơ users/{uid}
  async savePreferences(userId, prefs) {
    try { await setDoc(doc(fs, "users", userId), { preferences: prefs }, { merge: true }); } catch { /* không chặn người dùng nếu lỗi mạng */ }
  },
  // Sổ học tập cá nhân: chỉ chủ tài khoản đọc được
  watchNotebook(userId, cb) {
    return onSnapshot(doc(fs, "users", userId, "notebook", "main"), snap => cb(snap.exists() ? snap.data() : null), () => cb(null));
  },
  async saveNotebook(userId, data) { await setDoc(doc(fs, "users", userId, "notebook", "main"), data); },
  // Ghi chú riêng cho từng việc (Việc của tôi) – chỉ chủ tài khoản đọc / ghi
  watchTaskNotes(userId, cb) {
    return onSnapshot(doc(fs, "users", userId, "notebook", "tasknotes"), snap => cb(snap.exists() ? snap.data().notes || {} : {}), () => cb({}));
  },
  async saveTaskNote(userId, taskId, text) { await setDoc(doc(fs, "users", userId, "notebook", "tasknotes"), { notes: { [taskId]: { text, at: new Date().toISOString() } } }, { merge: true }); },
  watchPreferences(userId, cb) {
    return onSnapshot(doc(fs, "users", userId), snap => cb(snap.data()?.preferences || {}), () => cb({}));
  },
  // ---------- ONTA Connect: thiết bị nhận thông báo đẩy (users/{uid}/push/{id}) ----------
  async savePushDevice(userId, id, sub) {
    await guard(setDoc(doc(fs, "users", userId, "push", id), { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, ua: navigator.userAgent.slice(0, 160), createdAt: nowIso() }));
  },
  async removePushDevice(userId, id) { await guard(deleteDoc(doc(fs, "users", userId, "push", id))); },
  watchPushDevices(userId, cb) {
    return onSnapshot(collection(fs, "users", userId, "push"), s => cb(s.docs.map(d => ({ id: d.id, ua: d.data().ua || "", createdAt: d.data().createdAt || "" }))), () => cb([]));
  },
  async pushTest() { return callPush({ mode: "test" }); },
  async pushV4(events) { try { return await callPush({ mode: "v4", events }); } catch (e) { return { ok: false, reason: e.message }; } },
  // Zalo Bot: kết nối bằng mã gửi cho bot; trạng thái ở users/{uid}/private/zalo (máy chủ ghi, chủ tài khoản đọc)
  async zaloStatus() { try { return await callZalo(); } catch (e) { return { ready: false, reason: e.message }; } },
  watchZalo(userId, cb) { return onSnapshot(doc(fs, "users", userId, "private", "zalo"), snap => cb(snap.exists() ? snap.data() : {}), () => cb({})); },
  async zaloCode() { return callZalo({ mode: "code" }); },
  async zaloTest() { return callZalo({ mode: "test" }); },
  async zaloUnlink() { return callZalo({ mode: "unlink" }); },
  // Số điện thoại nhận tin Zalo: users/{uid}/private/contact – chỉ chủ tài khoản đọc (hồ sơ users/{uid} ai cũng đọc được nên không lưu ở đó)
  watchContact(userId, cb) {
    return onSnapshot(doc(fs, "users", userId, "private", "contact"), snap => cb(snap.exists() ? snap.data() : {}), () => cb({}));
  },
  async saveContact(userId, data) {
    if (!data.phone) { await guard(deleteDoc(doc(fs, "users", userId, "private", "contact"))); return; }
    await guard(setDoc(doc(fs, "users", userId, "private", "contact"), { phone: data.phone, zalo: data.zalo === true, updatedAt: nowIso() }));
  },
  /** Báo máy chủ có sự kiện – máy chủ tự kiểm tra rồi mới gửi. Không chặn người dùng nếu lỗi. */
  async pushPing(type, pid, tid) { try { return await callPush({ mode: "ping", type, pid, tid }); } catch { return null; } },
  async pushJoinRequest(pid) { try { return await callPush({ mode: "joinreq", pid }); } catch { return null; } },
  // Gọi máy chủ nhắc việc (Vercel) kèm ID token để máy chủ xác minh quyền admin
  async callNudgeServer(mode, params = {}) {
    const token = await auth.currentUser?.getIdToken();
    const qs = new URLSearchParams({ mode, ...params }).toString();
    const r = await fetch(`/api/daily-nudges?${qs}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    let body = {};
    try { body = await r.json(); } catch { /* không phải JSON */ }
    if (!r.ok && mode !== "status") throw Object.assign(new Error(body.error || `Máy chủ trả lỗi ${r.status}`), { body, status: r.status });
    return body;
  },

  /** AI Planner: gửi đề tài lên máy chủ đọc bằng Gemini. Không ném lỗi: luôn trả { ok, code, error, ... }. */
  async aiPlanner(body) {
    const token = await auth.currentUser?.getIdToken();
    const r = await fetch("/api/ai-planner", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    let j = {};
    try { j = await r.json(); } catch { /* không phải JSON (ví dụ hết thời gian) */ }
    return r.ok ? j : { ok: false, code: j.code || (r.status === 504 ? "timeout" : "ai_unavailable"), error: j.error || "AI chưa đọc được đề lúc này. ONTA dùng bản thư viện." };
  },

  async resetPassword(email) {
    // Đặt lại xong, nút "Tiếp tục" trong trang của Firebase đưa người dùng về trang đăng nhập ONTA
    await guard(sendPasswordResetEmail(auth, email.trim(), { url: `${window.location.origin}/#/auth/education?tab=signin` }));
  },

  // Đổi mật khẩu khi đang đăng nhập: xác nhận lại mật khẩu hiện tại rồi mới đổi
  async changePassword(current, next) {
    const u = auth.currentUser;
    if (!u) throw new Error("Bạn cần đăng nhập lại.");
    try { await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, current)); }
    catch (e) {
      if (["auth/invalid-credential", "auth/wrong-password"].includes(e?.code)) throw new Error("Mật khẩu hiện tại không đúng.");
      throw friendly(e);
    }
    await guard(updatePassword(u, next));
  },

  // ---------- Theo dõi dữ liệu (realtime) ----------
  watchProjects(userId, cb, onError) {
    const q = query(collection(fs, "projects"), where("memberIds", "array-contains", userId));
    return onSnapshot(q, snap => cb(snap.docs.map(withId).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))), onError);
  },

  watchTasks(projectId, cb, onError) {
    return onSnapshot(collection(fs, "projects", projectId, "tasks"),
      snap => cb(snap.docs.map(withId).sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""))), onError);
  },

  watchActivity(projectId, cb, onError) {
    const q = query(collection(fs, "projects", projectId, "activity"), orderBy("at", "desc"), limit(60));
    return onSnapshot(q, snap => cb(snap.docs.map(withId)), onError);
  },

  watchPersonal(userId, cb, onError) {
    return onSnapshot(collection(fs, "users", userId, "personal"), snap => cb(snap.docs.map(withId)), onError);
  },

  // ---------- Nhóm / dự án ----------
  async createProject(user, input, drafts = []) {
    const ref = doc(collection(fs, "projects"));
    const ts = nowIso();
    const memberCode = await uniqueCode();
    let teacherCode = await uniqueCode();
    if (teacherCode === memberCode) teacherCode = await uniqueCode();

    const batch = writeBatch(fs);
    batch.set(ref, {
      name: input.name,
      course: input.course || "",
      description: input.description || "",
      deadline: input.deadline,
      bufferDays: input.bufferDays ?? 2,
      ...(input.kind ? { kind: input.kind } : {}),
      ...(input.joinMode === "open" ? { joinMode: "open" } : {}),
      leaderId: user.id,
      memberIds: [user.id],
      members: { [user.id]: { name: user.name, email: user.email, role: "leader", joinedAt: ts } },
      inviteCode: memberCode,
      teacherCode,
      materials: [],
      announcements: [],
      finalSubmission: null,
      createdAt: ts,
      updatedAt: ts
    });
    batch.set(doc(fs, "invites", memberCode), { projectId: ref.id, role: "member" });
    batch.set(doc(fs, "invites", teacherCode), { projectId: ref.id, role: "teacher" });

    const taskRefs = drafts.map(() => doc(collection(fs, "projects", ref.id, "tasks")));
    drafts.forEach((d, i) => {
      batch.set(taskRefs[i], {
        projectId: ref.id, title: d.title, description: d.description || "", expectedOutput: d.expectedOutput || "",
        assigneeId: d.assigneeId ?? user.id, dueDate: d.dueDate, checkpointDate: d.checkpointDate || "",
        priority: d.priority || "medium", status: "todo",
        dependsOn: (d.dependsOnIndex || []).map(j => taskRefs[j]?.id).filter(Boolean),
        ...(d.selfClaim ? { claimedBy: user.id, claimedAt: ts } : {}), ...(d.final ? { final: true } : {}), ...(Number.isInteger(d.key) ? { order: d.key } : {}),
        handoffs: [], reviews: [], helpNote: "", createdBy: user.id, createdAt: ts, updatedAt: ts
      });
    });
    batch.set(doc(collection(fs, "projects", ref.id, "activity")), { at: ts, by: user.id, byName: user.name, text: "đã tạo nhóm" });
    await guard(batch.commit());
    return ref.id;
  },

  async updateProject(projectId, patch) {
    await guard(updateDoc(doc(fs, "projects", projectId), { ...patch, updatedAt: nowIso() }));
  },

  async deleteProject(projectId) {
    const ref = doc(fs, "projects", projectId);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const p = snap.data();
    const subs = await Promise.all(["tasks", "activity", "library", "facts", "requirements", "questions", "drafts", "joinRequests"].map(c => getDocs(collection(fs, "projects", projectId, c))));
    const refs = subs.flatMap(s => s.docs.map(d => d.ref));
    if (p.inviteCode) refs.push(doc(fs, "invites", p.inviteCode));
    if (p.teacherCode) refs.push(doc(fs, "invites", p.teacherCode));
    // Mỗi lần ghi của Firestore tối đa 500 thao tác; xoá nhóm sau cùng để còn quyền xoá phần bên trong
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(fs);
      refs.slice(i, i + 400).forEach(r => batch.delete(r));
      await guard(batch.commit());
    }
    await guard(deleteDoc(ref));
  },
  // Giải tán: ẩn nhóm, giữ 7 ngày; máy chủ xoá sạch khi quá hạn (api/daily-nudges.js)
  async dissolveProject(projectId, by, purgeAt) {
    await guard(updateDoc(doc(fs, "projects", projectId), { dissolvedAt: nowIso(), dissolvedBy: by, purgeAt }));
  },
  async restoreProject(projectId) {
    await guard(updateDoc(doc(fs, "projects", projectId), { dissolvedAt: null, dissolvedBy: null, purgeAt: null }));
  },

  async regenerateCode(projectId, kind) {
    const ref = doc(fs, "projects", projectId);
    const snap = await getDoc(ref);
    const field = kind === "teacher" ? "teacherCode" : "inviteCode";
    const old = snap.data()[field];
    const code = await uniqueCode();
    const batch = writeBatch(fs);
    batch.update(ref, { [field]: code, updatedAt: nowIso() });
    batch.set(doc(fs, "invites", code), { projectId, role: kind === "teacher" ? "teacher" : "member" });
    if (old) batch.delete(doc(fs, "invites", old));
    await guard(batch.commit());
    return code;
  },

  // Mission Card: xem thẻ nhận phần qua máy chủ (người chưa vào nhóm không được đọc nhóm trực tiếp)
  async missionPreview(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase();
    const r = await fetch(`/api/mission?code=${encodeURIComponent(code)}&json=1`).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!j.ok) throw new Error(j.error || "Không mở được lời mời – kiểm tra mạng rồi thử lại.");
    return j.mission;
  },
  /** Tự nhận một phần đang trống. Giao dịch + quy tắc máy chủ: hai người bấm cùng lúc thì chỉ một người nhận được. */
  async claimTask(projectId, taskId, user) {
    const ref = doc(fs, "projects", projectId, "tasks", taskId);
    const at = nowIso();
    const TAKEN = "Phần này vừa có bạn khác nhận – chọn phần khác nhé.";
    try {
      await runTransaction(fs, async tx => {
        const s = await tx.get(ref);
        if (!s.exists()) throw new Error("Phần này không còn trong nhóm.");
        const t = s.data();
        if (t.assigneeId === user.id) throw new Error("Bạn đã nhận phần này rồi.");
        if (t.assigneeId) throw new Error(TAKEN);
        tx.update(ref, { assigneeId: user.id, claimedBy: user.id, claimedAt: at, ack: { state: "ok", by: user.id, at, via: "claim" }, lastUpdateAt: at, updatedAt: at });
      });
    } catch (e) {
      if (e?.code === "permission-denied") throw new Error(TAKEN);
      throw e?.code ? friendly(e) : e;
    }
  },
  async joinByCode(user, rawCode, part = "") {
    const code = String(rawCode).trim().toUpperCase();
    const invite = await guard(getDoc(doc(fs, "invites", code)));
    if (!invite.exists()) throw new Error("Mã nhóm không đúng hoặc đã được đổi.");
    const { projectId, role } = invite.data();
    // Nhóm để chế độ "vào ngay": thử vào thẳng. Mặc định máy chủ từ chối → gửi yêu cầu chờ nhóm trưởng duyệt.
    try {
      await updateDoc(doc(fs, "projects", projectId), {
        memberIds: arrayUnion(user.id),
        [`members.${user.id}`]: { name: user.name, email: user.email, role, joinedAt: nowIso() },
        lastJoinCode: code
      });
      const snap = await getDoc(doc(fs, "projects", projectId));
      return { projectId, name: snap.data()?.name || "nhóm", role };
    } catch (e) {
      if (e?.code !== "permission-denied") throw friendly(e);
    }
    const reqRef = doc(fs, "projects", projectId, "joinRequests", user.id);
    const old = await getDoc(reqRef).catch(() => null);
    if (old?.exists()) throw new Error("Bạn đã gửi yêu cầu vào nhóm này, đang chờ nhóm trưởng duyệt.");
    try {
      await setDoc(reqRef, { name: user.name, email: user.email, role, code, at: nowIso(), ...(part && role === "member" ? { part: String(part).slice(0, 40) } : {}) });
    } catch (e) {
      if (e?.code === "permission-denied") throw new Error(JOIN_ERR.denied);
      throw friendly(e);
    }
    return { projectId, pending: true, role, code };
  },

  /** Người gửi kiểm tra yêu cầu của mình: "pending" | "member" | "gone" (bị từ chối / huỷ). */
  async checkJoinRequest(user, projectId) {
    const r = await getDoc(doc(fs, "projects", projectId, "joinRequests", user.id)).catch(() => null);
    if (r?.exists()) return "pending";
    const p = await getDoc(doc(fs, "projects", projectId)).catch(() => null);
    return p?.exists() && (p.data().memberIds || []).includes(user.id) ? "member" : "gone";
  },
  async cancelJoinRequest(user, projectId) {
    await guard(deleteDoc(doc(fs, "projects", projectId, "joinRequests", user.id)));
  },
  // Giao diện V4: nội dung nhóm lưu ở projects/{id}/v4/state (chuỗi JSON để tránh giới hạn mảng lồng của Firestore)
  watchV4(projectId, cb, onError) {
    return onSnapshot(doc(fs, "projects", projectId, "v4", "state"), snap => cb(snap.exists() ? snap.data() : null), onError);
  },
  async saveV4(projectId, userId, data) {
    // Đọc bản đang có rồi mới ghi: người khác vừa lưu thì gộp cả hai, không đè mất
    const ref = doc(fs, "projects", projectId, "v4", "state");
    return runTransaction(fs, async tx => {
      const snap = await tx.get(ref), next = v4Next(snap.exists() ? snap.data() : null, data, Date.now());
      tx.set(ref, { work: next.work, gm: next.gm, dev: `${data.dev || ""}:${next.rev}`, updatedAt: nowIso(), by: userId });
      return next;
    });
  },
  watchJoinRequests(projectId, cb, onError) {
    return onSnapshot(collection(fs, "projects", projectId, "joinRequests"),
      snap => cb(snap.docs.map(d => ({ uid: d.id, ...d.data() })).sort((x, y) => (x.at || "").localeCompare(y.at || ""))), onError);
  },
  async approveJoin(projectId, req) {
    const batch = writeBatch(fs);
    batch.update(doc(fs, "projects", projectId), {
      memberIds: arrayUnion(req.uid),
      [`members.${req.uid}`]: { name: req.name, email: req.email, role: req.role === "teacher" ? "teacher" : "member", joinedAt: nowIso() },
      updatedAt: nowIso()
    });
    batch.delete(doc(fs, "projects", projectId, "joinRequests", req.uid));
    await guard(batch.commit());
  },
  async rejectJoin(projectId, uid) {
    await guard(deleteDoc(doc(fs, "projects", projectId, "joinRequests", uid)));
  },

  async removeMember(projectId, userId) {
    await guard(updateDoc(doc(fs, "projects", projectId), {
      memberIds: arrayRemove(userId),
      [`members.${userId}`]: deleteField(),
      updatedAt: nowIso()
    }));
  },

  async transferLeader(projectId, userId) {
    const ref = doc(fs, "projects", projectId);
    const snap = await getDoc(ref);
    const p = snap.data();
    await guard(updateDoc(ref, {
      leaderId: userId,
      [`members.${p.leaderId}.role`]: "member",
      [`members.${userId}.role`]: "leader",
      updatedAt: nowIso()
    }));
  },

  // ---------- Công việc ----------
  async createTask(projectId, task) {
    const ts = nowIso();
    const ref = await guard(addDoc(collection(fs, "projects", projectId, "tasks"), {
      description: "", expectedOutput: "", checkpointDate: "", dependsOn: [], handoffs: [], reviews: [], helpNote: "",
      priority: "medium", status: "todo", ...task, projectId, createdAt: ts, updatedAt: ts,
      // Người giao việc (actor) – để Admin ghi công đúng người thực hiện, không dùng người được giao
      createdBy: auth.currentUser?.uid || ""
    }));
    return ref.id;
  },

  async updateTask(projectId, taskId, patch) {
    await guard(updateDoc(doc(fs, "projects", projectId, "tasks", taskId), { ...patch, updatedAt: nowIso() }));
  },

  async deleteTask(projectId, taskId) {
    const tasks = await getDocs(query(collection(fs, "projects", projectId, "tasks"), where("dependsOn", "array-contains", taskId)));
    const batch = writeBatch(fs);
    tasks.docs.forEach(d => batch.update(d.ref, { dependsOn: arrayRemove(taskId) }));
    batch.delete(doc(fs, "projects", projectId, "tasks", taskId));
    await guard(batch.commit());
  },

  async logActivity(projectId, user, text) {
    try {
      await addDoc(collection(fs, "projects", projectId, "activity"), { at: nowIso(), by: user.id, byName: user.name, text });
    } catch { /* lịch sử không quan trọng bằng thao tác chính */ }
  },

  // ---------- Việc cá nhân ----------
  async addPersonal(userId, item) {
    const ref = await guard(addDoc(collection(fs, "users", userId, "personal"), { done: false, ...item }));
    return ref.id;
  },

  async updatePersonal(userId, id, patch) {
    await guard(updateDoc(doc(fs, "users", userId, "personal", id), patch));
  },

  async deletePersonal(userId, id) {
    await guard(deleteDoc(doc(fs, "users", userId, "personal", id)));
  },
  // ---------- Không gian Work / Family (dữ liệu riêng, không dùng chung với nhóm học tập) ----------
  watchWorkspaces(userId, type, cb, onError) {
    const q = query(collection(fs, "workspaces"), where("memberIds", "array-contains", userId));
    return onSnapshot(q, snap => cb(snap.docs.map(withId).filter(w => w.type === type).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))), onError);
  },

  async createWorkspace(user, { type, name }) {
    const ref = doc(collection(fs, "workspaces"));
    let code = "";
    for (let i = 0; i < 6 && !code; i++) { const c = inviteCode(); if (!(await getDoc(doc(fs, "wsInvites", c))).exists()) code = c; }
    if (!code) throw new Error("Không tạo được mã mời, vui lòng thử lại.");
    const ts = nowIso();
    const batch = writeBatch(fs);
    batch.set(ref, { type, name: name.trim(), ownerId: user.id, memberIds: [user.id], members: { [user.id]: { name: user.name, email: user.email, role: "owner" } }, inviteCode: code, createdAt: ts, updatedAt: ts });
    batch.set(doc(fs, "wsInvites", code), { workspaceId: ref.id });
    await guard(batch.commit());
    return ref.id;
  },

  async joinWorkspace(user, rawCode) {
    const code = String(rawCode).trim().toUpperCase();
    const inv = await guard(getDoc(doc(fs, "wsInvites", code)));
    if (!inv.exists()) throw new Error("Mã mời không đúng hoặc đã được đổi.");
    const { workspaceId } = inv.data();
    try {
      await updateDoc(doc(fs, "workspaces", workspaceId), { memberIds: arrayUnion(user.id), [`members.${user.id}`]: { name: user.name, email: user.email, role: "member", joinedAt: nowIso() }, lastJoinCode: code });
      return { id: workspaceId };
    } catch (e) {
      if (e?.code !== "permission-denied") throw friendly(e);
    }
    const reqRef = doc(fs, "workspaces", workspaceId, "joinRequests", user.id);
    const old = await getDoc(reqRef).catch(() => null);
    if (old?.exists()) throw new Error("Bạn đã gửi yêu cầu, đang chờ chủ không gian duyệt.");
    try {
      await setDoc(reqRef, { name: user.name, email: user.email, code, at: nowIso() });
    } catch (e) {
      if (e?.code === "permission-denied") throw new Error(JOIN_ERR.denied);
      throw friendly(e);
    }
    return { id: workspaceId, pending: true, code };
  },
  async checkWsJoinRequest(user, wsId) {
    const r = await getDoc(doc(fs, "workspaces", wsId, "joinRequests", user.id)).catch(() => null);
    if (r?.exists()) return "pending";
    const w = await getDoc(doc(fs, "workspaces", wsId)).catch(() => null);
    return w?.exists() && (w.data().memberIds || []).includes(user.id) ? "member" : "gone";
  },
  async cancelWsJoinRequest(user, wsId) { await guard(deleteDoc(doc(fs, "workspaces", wsId, "joinRequests", user.id))); },
  watchWsJoinRequests(wsId, cb, onError) {
    return onSnapshot(collection(fs, "workspaces", wsId, "joinRequests"),
      snap => cb(snap.docs.map(d => ({ uid: d.id, ...d.data() })).sort((x, y) => (x.at || "").localeCompare(y.at || ""))), onError);
  },
  async approveWsJoin(wsId, req) {
    const batch = writeBatch(fs);
    batch.update(doc(fs, "workspaces", wsId), { memberIds: arrayUnion(req.uid), [`members.${req.uid}`]: { name: req.name, email: req.email, role: "member", joinedAt: nowIso() }, updatedAt: nowIso() });
    batch.delete(doc(fs, "workspaces", wsId, "joinRequests", req.uid));
    await guard(batch.commit());
  },
  async rejectWsJoin(wsId, uid) { await guard(deleteDoc(doc(fs, "workspaces", wsId, "joinRequests", uid))); },
  async removeWsMember(wsId, uid) {
    await guard(updateDoc(doc(fs, "workspaces", wsId), { memberIds: arrayRemove(uid), [`members.${uid}`]: deleteField(), updatedAt: nowIso() }));
  },
  async regenerateWsCode(wsId) {
    const snap = await getDoc(doc(fs, "workspaces", wsId));
    const old = snap.data()?.inviteCode;
    let code = "";
    for (let i = 0; i < 6 && !code; i++) { const c = inviteCode(); if (!(await getDoc(doc(fs, "wsInvites", c))).exists()) code = c; }
    if (!code) throw new Error("Không tạo được mã mời, vui lòng thử lại.");
    const batch = writeBatch(fs);
    batch.update(doc(fs, "workspaces", wsId), { inviteCode: code, updatedAt: nowIso() });
    batch.set(doc(fs, "wsInvites", code), { workspaceId: wsId });
    if (old) batch.delete(doc(fs, "wsInvites", old));
    await guard(batch.commit());
    return code;
  },

  // ---------- Public Form (Work Plus) ----------
  async createForm(ws, user, data) {
    const ref = doc(collection(fs, "forms"));
    const ts = nowIso();
    const batch = writeBatch(fs);
    batch.set(ref, { wsId: ws.id, wsName: ws.name || "", title: data.title, intro: data.intro || "", receiverId: data.receiverId || "", enabled: true, by: user.id, createdAt: ts, updatedAt: ts });
    batch.update(doc(fs, "workspaces", ws.id), { forms: arrayUnion(ref.id), updatedAt: ts });
    try { await batch.commit(); } catch (e) { if (e?.code === "permission-denied") throw new Error("Biểu mẫu công khai cần gói Work Plus còn hạn."); throw friendly(e); }
    return ref.id;
  },
  async updateForm(fid, patch) {
    try { await updateDoc(doc(fs, "forms", fid), { ...patch, updatedAt: nowIso() }); }
    catch (e) { if (e?.code === "permission-denied") throw new Error("Không lưu được – bật biểu mẫu cần gói Work Plus còn hạn."); throw friendly(e); }
  },
  async deleteForm(ws, fid) {
    const subs = await getDocs(collection(fs, "forms", fid, "subs")).catch(() => null);
    const batch = writeBatch(fs);
    (subs?.docs || []).forEach(d => batch.delete(d.ref));
    batch.delete(doc(fs, "forms", fid));
    batch.update(doc(fs, "workspaces", ws.id), { forms: arrayRemove(fid), updatedAt: nowIso() });
    await guard(batch.commit());
  },
  watchForm(fid, cb, onError) { return onSnapshot(doc(fs, "forms", fid), s => cb(s.exists() ? { id: s.id, ...s.data() } : null), onError); },
  async getPublicForm(fid) { const s = await getDoc(doc(fs, "forms", fid)); return s.exists() ? { id: s.id, ...s.data() } : null; },
  async submitPublicForm(fid, data) {
    try { await addDoc(collection(fs, "forms", fid, "subs"), { ...data, at: nowIso() }); }
    catch (e) { if (e?.code === "permission-denied") throw new Error("Biểu mẫu đang tạm dừng nhận yêu cầu, hoặc nội dung chưa hợp lệ."); throw friendly(e); }
  },
  watchFormSubs(fid, cb, onError) {
    return onSnapshot(collection(fs, "forms", fid, "subs"), snap => cb(snap.docs.map(d => ({ id: d.id, formId: fid, ...d.data() })).sort((a, b) => (a.at < b.at ? 1 : -1))), onError);
  },
  async deleteFormSub(fid, sid) { await guard(deleteDoc(doc(fs, "forms", fid, "subs", sid))); },

  async updateWorkspace(id, patch) { await guard(updateDoc(doc(fs, "workspaces", id), { ...patch, updatedAt: nowIso() })); },

  watchItems(wsId, cb, onError) {
    return onSnapshot(collection(fs, "workspaces", wsId, "items"), snap => cb(snap.docs.map(withId).sort((a, b) => ((a.createdAt || "") < (b.createdAt || "") ? -1 : 1))), onError);
  },
  async addItem(wsId, item) { const r = await guard(addDoc(collection(fs, "workspaces", wsId, "items"), { ...item, createdAt: nowIso(), updatedAt: nowIso() })); return r.id; },
  async updateItem(wsId, id, patch) { await guard(updateDoc(doc(fs, "workspaces", wsId, "items", id), { ...patch, updatedAt: nowIso() })); },
  async deleteItem(wsId, id) { await guard(deleteDoc(doc(fs, "workspaces", wsId, "items", id))); },

  // ---------- Tính năng trả phí của nhóm học tập (quy tắc Firestore kiểm tra gói còn hạn) ----------
  // Pro – Requirement Checker: projects/{pid}/requirements/{rid}
  watchRequirements(pid, cb, onError) {
    return onSnapshot(collection(fs, "projects", pid, "requirements"), snap => cb(snap.docs.map(withId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))), onError || (() => cb([])));
  },
  async addRequirements(pid, list) {
    const batch = writeBatch(fs);
    list.forEach(r => batch.set(doc(collection(fs, "projects", pid, "requirements")), { status: "todo", note: "", taskId: "", fixTaskId: "", ...r, createdAt: nowIso() }));
    await guard(batch.commit());
  },
  async updateRequirement(pid, rid, patch) { await guard(updateDoc(doc(fs, "projects", pid, "requirements", rid), { ...patch, updatedAt: nowIso() })); },
  async deleteRequirement(pid, rid) { await guard(deleteDoc(doc(fs, "projects", pid, "requirements", rid))); },
  // Plus – Study Engine: projects/{pid}/questions/{qid} + kết quả riêng users/{uid}/study/{pid}
  watchQuestions(pid, cb, onError) {
    return onSnapshot(collection(fs, "projects", pid, "questions"), snap => cb(snap.docs.map(withId)), onError || (() => cb([])));
  },
  async addQuestions(pid, list) {
    const batch = writeBatch(fs);
    list.forEach(q => batch.set(doc(collection(fs, "projects", pid, "questions")), { flags: [], ...q, createdAt: nowIso() }));
    await guard(batch.commit());
  },
  async updateQuestion(pid, qid, patch) { await guard(updateDoc(doc(fs, "projects", pid, "questions", qid), patch)); },
  async deleteQuestion(pid, qid) { await guard(deleteDoc(doc(fs, "projects", pid, "questions", qid))); },
  // Plus – Bàn làm bài: projects/{pid}/drafts/{taskId}
  // File nộp bài: ghi thông tin trước, rồi từng mẩu nội dung
  async uploadFile(pid, file, meta, onProgress) {
    const parts = splitChunks(await fileToBase64(file));
    const info = { name: file.name, type: file.type || "application/octet-stream", size: file.size, chunks: parts.length };
    const ref = await guard(addDoc(collection(fs, "projects", pid, "files"), { ...meta, ...info, createdAt: nowIso() }));
    for (const [i, data] of parts.entries()) {
      await guard(setDoc(doc(fs, "projects", pid, "files", ref.id, "chunks", String(i)), { data }));
      onProgress?.(i + 1, parts.length);
    }
    return { id: ref.id, ...info };
  },
  async downloadFile(pid, id) {
    const meta = await getDoc(doc(fs, "projects", pid, "files", id));
    if (!meta.exists()) throw new Error("File không còn trong ONTA.");
    const snap = await getDocs(collection(fs, "projects", pid, "files", id, "chunks"));
    const parts = snap.docs.sort((a, b) => Number(a.id) - Number(b.id)).map(d => d.data().data);
    const m = meta.data();
    if (parts.length !== m.chunks) throw new Error("File chưa tải lên đủ, hãy nhờ người nộp gửi lại.");
    return { name: m.name, blob: base64ToBlob(parts.join(""), m.type) };
  },
  watchDraft(pid, taskId, cb, onError) {
    return onSnapshot(doc(fs, "projects", pid, "drafts", taskId), snap => cb(snap.exists() ? snap.data() : null), onError || (() => cb(null)));
  },
  // ONTA AI (Pro): máy chủ kiểm tra Pro + lượt rồi gọi Claude; kết quả lưu ở aiNotes để cả nhóm xem lại
  async aiStatus() { try { const r = await fetch("/api/ai"); return r.ok ? r.json() : { ready: false }; } catch { return { ready: false }; } },
  async aiRun(body) {
    const token = await auth.currentUser?.getIdToken();
    const r = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    let j = {}; try { j = await r.json(); } catch { /* không phải JSON */ }
    if (!r.ok || j.ok === false) throw Object.assign(new Error(j.error || `ONTA AI lỗi ${r.status}`), { code: j.code, status: r.status });
    return j;
  },
  watchAiNotes(pid, cb) { return onSnapshot(collection(fs, "projects", pid, "aiNotes"), snap => cb(Object.fromEntries(snap.docs.map(d => [d.id, d.data()]))), () => cb({})); },
  watchDrafts(pid, cb, onError) {
    return onSnapshot(collection(fs, "projects", pid, "drafts"), snap => cb(Object.fromEntries(snap.docs.map(d => [d.id, d.data()]))), onError || (() => cb({})));
  },
  async saveDraft(pid, taskId, patch) { await guard(setDoc(doc(fs, "projects", pid, "drafts", taskId), { ...patch, updatedAt: nowIso() }, { merge: true })); },
  // Bản làm bài chung (Pro): bình luận theo phần + lịch sử phiên bản (bản chụp nội dung)
  watchDocComments(pid, cb) { return onSnapshot(collection(fs, "projects", pid, "docComments"), snap => cb(snap.docs.map(withId).sort((a, b) => String(a.at).localeCompare(String(b.at)))), () => cb([])); },
  async addDocComment(pid, c) { const ref = await guard(addDoc(collection(fs, "projects", pid, "docComments"), { ...c, at: nowIso() })); return ref.id; },
  async updateDocComment(pid, id, patch) { await guard(updateDoc(doc(fs, "projects", pid, "docComments", id), patch)); },
  async deleteDocComment(pid, id) { await guard(deleteDoc(doc(fs, "projects", pid, "docComments", id))); },
  watchDraftVersions(pid, taskId, cb) { return onSnapshot(query(collection(fs, "projects", pid, "draftVersions"), where("taskId", "==", taskId)), snap => cb(snap.docs.map(withId).sort((a, b) => String(b.at).localeCompare(String(a.at)))), () => cb([])); },
  async addDraftVersion(pid, v) { await guard(addDoc(collection(fs, "projects", pid, "draftVersions"), { ...v, at: nowIso() })); },
  // Plus – Thư viện học tập: projects/{pid}/library/{docId}
  watchLibrary(pid, cb, onError) {
    return onSnapshot(collection(fs, "projects", pid, "library"), snap => cb(snap.docs.map(withId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))), onError || (() => cb([])));
  },
  async addLibraryDoc(pid, item) { const ref = await guard(addDoc(collection(fs, "projects", pid, "library"), { ...item, createdAt: nowIso() })); return ref.id; },
  async updateLibraryDoc(pid, id, patch) { await guard(updateDoc(doc(fs, "projects", pid, "library", id), { ...patch, updatedAt: nowIso() })); },
  async deleteLibraryDoc(pid, id) { await guard(deleteDoc(doc(fs, "projects", pid, "library", id))); },
  // Pro – Kiểm soát thay đổi: projects/{pid}/facts/{factId}
  watchFacts(pid, cb, onError) {
    return onSnapshot(collection(fs, "projects", pid, "facts"), snap => cb(snap.docs.map(withId).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))), onError || (() => cb([])));
  },
  async addFact(pid, item) { const ref = await guard(addDoc(collection(fs, "projects", pid, "facts"), { taskIds: [], history: [], updates: [], ...item, createdAt: nowIso() })); return ref.id; },
  async updateFact(pid, id, patch) { await guard(updateDoc(doc(fs, "projects", pid, "facts", id), { ...patch, updatedAt: nowIso() })); },
  async deleteFact(pid, id) { await guard(deleteDoc(doc(fs, "projects", pid, "facts", id))); },
  watchStudyStats(uid, pid, cb) {
    return onSnapshot(doc(fs, "users", uid, "study", pid), snap => cb(snap.exists() ? snap.data().stats || {} : {}), () => cb({}));
  },
  async saveStudyStats(uid, pid, stats) { await guard(setDoc(doc(fs, "users", uid, "study", pid), { stats, updatedAt: nowIso() }, { merge: true })); },

  // ---------- Gói dịch vụ & quản trị ----------
  // admins/{uid}: chỉ tạo trong Firebase Console. billing/{billingWorkspaceId}: gói của nhóm, chỉ admin ghi. adminLogs: nhật ký.
  watchAdmin(userId, cb) {
    return onSnapshot(doc(fs, "admins", userId), snap => cb(snap.exists() ? { ...(snap.data() || {}) } : false), () => cb(false));
  },
  watchGroupPlan(bid, cb) {
    return onSnapshot(doc(fs, "billing", bid), snap => cb(snap.exists() ? snap.data() : null), () => cb(null));
  },
  async adminListUsers() {
    const users = await guard(getDocs(collection(fs, "users")));
    return users.docs.map(withId);
  },
  async adminListGroups() {
    const [projects, workspaces, billing] = await Promise.all(["projects", "workspaces", "billing"].map(c => guard(getDocs(collection(fs, c)))));
    const groups = [
      ...projects.docs.map(d => { const p = d.data(); return { bid: `project_${d.id}`, kind: "project", id: d.id, name: p.name, ownerName: p.members?.[p.leaderId]?.name || "", memberCount: (p.memberIds || []).length, memberIds: p.memberIds || [], createdAt: p.createdAt, updatedAt: p.updatedAt || "" }; }),
      ...workspaces.docs.map(d => { const w = d.data(); return { bid: `workspace_${d.id}`, kind: w.type, id: d.id, name: w.name, ownerName: w.members?.[w.ownerId]?.name || "", memberCount: (w.memberIds || []).length, memberIds: w.memberIds || [], createdAt: w.createdAt, updatedAt: w.updatedAt || "" }; })
    ];
    return { groups, plans: Object.fromEntries(billing.docs.map(d => [d.id, d.data()])) };
  },
  async adminSetGroupPlan(admin, group, plan, detail) {
    const batch = writeBatch(fs);
    batch.set(doc(fs, "billing", group.bid), { ...plan, untilMs: untilMsOf(plan.until), kind: group.kind === "project" ? "project" : "workspace", targetId: group.id, source: "admin", updatedAt: nowIso(), updatedBy: admin.id });
    batch.set(doc(collection(fs, "adminLogs")), { adminId: admin.id, adminEmail: admin.email, targetId: group.bid, targetEmail: group.name || "", action: `set_${plan.tier}`, detail, at: nowIso() });
    await guard(batch.commit());
  },
  // Đo lường theo nhóm: events/{id} chỉ có loại hành động, mã nhóm, người làm, thời điểm. Chỉ admin đọc.
  async logEvent(e) { await addDoc(collection(fs, "events"), e); },
  // ---------- Admin Control Center: hành trình người dùng, góp ý, cấu hình vận hành ----------
  async logJourney(e) { await addDoc(collection(fs, "journey"), e); },
  /** Live Monitor: heartbeat của phiên này (ghi đè cả bản ghi, chỉ trường cho phép). */
  /** Mọi sự kiện hành trình của một phiên (Live Monitor → Chi tiết phiên → Dòng sự kiện). */
  async adminSessionEvents(sid) { const snap = await guard(getDocs(query(collection(fs, "journey"), where("sid", "==", sid), limit(1000)))); return snap.docs.map(withId).sort((a, b) => String(a.at).localeCompare(String(b.at))); },
  async savePresence(d) { await setDoc(doc(fs, "presence", d.sid), d); },
  adminWatchPresence(sinceIso, cb, onErr) {
    return onSnapshot(query(collection(fs, "presence"), where("lastAt", ">=", sinceIso), orderBy("lastAt", "desc"), limit(2000)), snap => cb(snap.docs.map(d => d.data())), e => { cb([]); onErr?.(e); });
  },
  /** Thao tác tài khoản qua máy chủ (Admin SDK): list | disable | enable | revoke. Máy chủ tự kiểm tra quyền admin. */
  async adminUserAction(action, uid, extra = {}) {
    const token = await auth.currentUser?.getIdToken();
    const r = await fetch("/api/admin-users", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, uid, ...extra }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Máy chủ không xử lý được yêu cầu");
    return j;
  },
  /** Dựng sự kiện nghiệp vụ trên máy chủ từ dữ liệu thật (chạy lại không trùng). */
  async adminBizSync() { return this.adminUserAction("bizsync", ""); },
  async adminListBizEvents(sinceIso, max = 20000) {
    return pagedSince(fs, "bizEvents", "occurredAt", sinceIso, max, d => d.data());
  },
  async adminGetErrorStates() { const s = await guard(getDoc(doc(fs, "adminConfig", "errors"))); return s.exists() ? s.data() : {}; },
  async adminSetErrorState(id, v) { await guard(setDoc(doc(fs, "adminConfig", "errors"), { [id]: v }, { merge: true })); },
  async adminGetActions() { const s = await guard(getDoc(doc(fs, "adminConfig", "actions"))); return s.exists() ? s.data() : {}; },
  async adminSetAction(key, v) { await guard(setDoc(doc(fs, "adminConfig", "actions"), { [key]: v }, { merge: true })); },
  adminWatchJourney(n, cb) { return onSnapshot(query(collection(fs, "journey"), orderBy("at", "desc"), limit(n)), s => cb(s.docs.map(d => d.data())), () => cb([])); },
  async adminGetAnalytics() { const s = await guard(getDoc(doc(fs, "adminConfig", "analytics"))); return s.exists() ? s.data() : {}; },
  async adminSetAnalytics(patch) { await guard(setDoc(doc(fs, "adminConfig", "analytics"), patch, { merge: true })); },
  async adminListJourney(sinceIso, max = 20000) {
    return pagedSince(fs, "journey", "at", sinceIso, max, withId);
  },
  async sendFeedback(f) { await guard(addDoc(collection(fs, "feedback"), { ...f, status: "open", at: nowIso() })); },
  async adminListFeedback() { const snap = await guard(getDocs(query(collection(fs, "feedback"), orderBy("at", "desc"), limit(500)))); return snap.docs.map(withId); },
  async adminUpdateFeedback(id, patch) { await guard(updateDoc(doc(fs, "feedback", id), patch)); },
  watchAppConfig(cb) { return onSnapshot(doc(fs, "config", "app"), snap => cb(snap.exists() ? snap.data() : {}), () => cb({})); },
  async adminSetAppConfig(admin, patch, detail, extra = {}) {
    const batch = writeBatch(fs);
    batch.set(doc(fs, "config", "app"), { ...patch, updatedAt: nowIso(), updatedBy: admin.id }, { merge: true });
    batch.set(doc(collection(fs, "adminLogs")), { adminId: admin.id, adminEmail: admin.email, role: extra.role || "", targetId: extra.target || "config/app", targetEmail: "Cấu hình hệ thống", action: "config", detail, reason: extra.reason || "", changes: (extra.changes || []).slice(0, 40), result: "ok", traceId: traceId(), at: nowIso() });
    await guard(batch.commit());
  },
  // ---------- CMS (Admin V5.0 – mục VI): cms = bản đã xuất bản (công khai), cmsDrafts = nháp + lịch sử (chỉ admin), cmsMedia ----------
  watchCms(key, cb) { return onSnapshot(doc(fs, "cms", key), snap => cb(snap.exists() ? snap.data() : null), () => cb(null)); },
  async adminListCmsDrafts() { const snap = await guard(getDocs(collection(fs, "cmsDrafts"))); return Object.fromEntries(snap.docs.map(d => [d.id, d.data()])); },
  async adminSaveCmsDraft(admin, key, content, { status = "draft", note = "", role = "" } = {}) {
    const batch = writeBatch(fs);
    const at = nowIso();
    batch.set(doc(fs, "cmsDrafts", key), { key, content, status, updatedAt: at, updatedBy: admin.email || admin.id, note: note.slice(0, 300), ...(status === "review" ? { submittedBy: admin.email || admin.id, submittedAt: at } : {}) }, { merge: true });
    batch.set(doc(collection(fs, "adminLogs")), { adminId: admin.id, adminEmail: admin.email, role, targetId: `cms/${key}`, targetEmail: `Nội dung: ${key}`, action: status === "review" ? "cms_submit" : "cms_draft", detail: note || (status === "review" ? "Gửi duyệt" : "Lưu bản nháp"), result: "ok", traceId: traceId(), at });
    await guard(batch.commit());
  },
  async adminPublishCms(admin, key, content, { note = "", versions = [], version = 1, role = "", changes = [] } = {}) {
    const batch = writeBatch(fs);
    const at = nowIso();
    batch.set(doc(fs, "cms", key), { key, content, version, publishedAt: at });
    batch.set(doc(fs, "cmsDrafts", key), { key, content, status: "published", publishedAt: at, publishedBy: admin.email || admin.id, updatedAt: at, updatedBy: admin.email || admin.id, note: note.slice(0, 300), versions }, { merge: true });
    batch.set(doc(collection(fs, "adminLogs")), { adminId: admin.id, adminEmail: admin.email, role, targetId: `cms/${key}`, targetEmail: `Nội dung: ${key}`, action: "cms_publish", detail: `Xuất bản phiên bản ${version}${note ? ` – ${note}` : ""}`, reason: note, changes: changes.slice(0, 40), result: "ok", traceId: traceId(), at });
    await guard(batch.commit());
  },
  async listMedia() { const snap = await guard(getDocs(collection(fs, "cmsMedia"))); return snap.docs.map(withId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))); },
  async adminSaveMedia(admin, id, item, action = "media_upload") {
    const batch = writeBatch(fs);
    const ref = id ? doc(fs, "cmsMedia", id) : doc(collection(fs, "cmsMedia"));
    batch.set(ref, { ...item, updatedAt: nowIso(), ...(id ? {} : { createdAt: nowIso(), createdBy: admin.email || admin.id }) }, { merge: true });
    batch.set(doc(collection(fs, "adminLogs")), { adminId: admin.id, adminEmail: admin.email, targetId: `cmsMedia/${ref.id}`, targetEmail: item.name || "Media", action, detail: { media_upload: "Tải ảnh lên Media Library", media_replace: "Thay ảnh", media_delete: "Xoá mềm ảnh", media_restore: "Khôi phục ảnh", media_edit: "Sửa thông tin ảnh" }[action] || action, result: "ok", traceId: traceId(), at: nowIso() });
    await guard(batch.commit());
    return ref.id;
  },
  async adminGetDoc(col, id) { const s2 = await guard(getDoc(doc(fs, col, id))); return s2.exists() ? s2.data() : null; },
  async adminSetDoc(col, id, data) { await guard(setDoc(doc(fs, col, id), data, { merge: true })); },
  async adminLog(admin, action, target, detail, extra = {}) { await guard(addDoc(collection(fs, "adminLogs"), { adminId: admin.id, adminEmail: admin.email, targetId: target.id || "", targetEmail: target.label || "", action, detail, ...extra, traceId: traceId(), at: nowIso() })); },
  async adminListEvents(sinceIso) {
    const snap = await guard(getDocs(query(collection(fs, "events"), where("at", ">=", sinceIso), orderBy("at", "desc"), limit(5000))));
    return snap.docs.map(withId);
  },
  // ---------- Thanh toán SePay: đơn do nhóm trưởng tạo, webhook máy chủ đổi trạng thái ----------
  async createOrder(order) { const ref = await guard(addDoc(collection(fs, "orders"), { ...order, createdAt: nowIso() })); return ref.id; },
  // Người mua báo lỗi giao dịch: đánh dấu trên đơn (admin thấy ngay trong danh sách đơn)
  async reportOrder(id, note) { await guard(updateDoc(doc(fs, "orders", id), { reportedAt: nowIso(), reportNote: String(note || "").slice(0, 300) })); },
  // Tự kiểm tra lại: máy chủ khớp giao dịch đã nhận (nội dung có mã đơn) mà trước đó chưa khớp được
  async reconcileOrder(id) { const r = await fetch(`/api/sepay-webhook?reconcile=${encodeURIComponent(id)}`, { method: "POST" }); return r.ok ? r.json() : { ok: false }; },
  // ---------- ONTA Educator (giảng viên) ----------
  // educators/{uid} hồ sơ giảng viên (admin duyệt) · classes/{cid} lớp · classCodes/{mã} tra mã lớp
  // classes/{cid}/links/{pid} nhóm xin vào lớp · links/{pid}/items đề bài, bài gửi, trao đổi · projects/{pid}/edu/{cid} nhóm đang ở lớp nào
  watchEducator(uid, cb) { return onSnapshot(doc(fs, "educators", uid), s => cb(s.exists() ? s.data() : null), () => cb(null)); },
  async requestEducator(user, d) {
    await guard(setDoc(doc(fs, "educators", user.id), { name: d.name, school: d.school, dept: d.dept || "", email: auth.currentUser.email, emailVerified: auth.currentUser.emailVerified === true, status: "pending", at: nowIso() }));
  },
  adminWatchEducators(cb, onError) { return onSnapshot(collection(fs, "educators"), s => cb(s.docs.map(withId).sort((a, b) => String(b.at).localeCompare(String(a.at)))), onError); },
  async adminSetEducator(admin, uid, status, reason = "") {
    const batch = writeBatch(fs);
    batch.update(doc(fs, "educators", uid), { status, reason, reviewedBy: admin.id, reviewedAt: nowIso() });
    batch.set(doc(collection(fs, "adminLogs")), { adminId: admin.id, adminEmail: admin.email, targetId: uid, targetEmail: "", action: `educator_${status}`, detail: reason, at: nowIso() });
    await guard(batch.commit());
  },
  eduWatchClasses(uid, cb, onError) { return onSnapshot(query(collection(fs, "classes"), where("teacherId", "==", uid)), s => cb(s.docs.map(withId).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))), onError); },
  async eduCreateClass(user, d) {
    for (let i = 0; i < 6; i++) {
      const code = classCode();
      if ((await guard(getDoc(doc(fs, "classCodes", code)))).exists()) continue;
      const ref = doc(collection(fs, "classes")), batch = writeBatch(fs), base = { teacherId: user.id, teacherName: d.teacherName, name: d.name, term: d.term || "", archived: false };
      batch.set(ref, { ...base, school: d.school || "", code, roster: [], createdAt: nowIso(), updatedAt: nowIso() });
      batch.set(doc(fs, "classCodes", code), { ...base, cid: ref.id, slots: [] });
      await guard(batch.commit());
      return ref.id;
    }
    throw new Error("Chưa tạo được mã lớp. Hãy thử lại.");
  },
  async eduUpdateClass(cls, patch) {
    const n = { ...cls, ...patch }, batch = writeBatch(fs);
    batch.update(doc(fs, "classes", cls.id), { ...patch, updatedAt: nowIso() });
    batch.set(doc(fs, "classCodes", cls.code), { teacherId: cls.teacherId, teacherName: cls.teacherName, name: n.name, term: n.term || "", archived: Boolean(n.archived), cid: cls.id, slots: (n.roster || []).map(r => ({ id: r.id, name: r.name })) });
    await guard(batch.commit());
  },
  eduWatchLinks(cid, cb, onError) { return onSnapshot(collection(fs, "classes", cid, "links"), s => cb(s.docs.map(d => ({ pid: d.id, ...d.data() }))), onError); },
  async eduPatchLink(cid, pid, patch) { await guard(updateDoc(doc(fs, "classes", cid, "links", pid), { ...patch, updatedAt: nowIso() })); },
  async eduDeleteLink(cid, pid) { await guard(deleteDoc(doc(fs, "classes", cid, "links", pid))); },
  eduWatchAssigns(cid, cb, onError) { return onSnapshot(collection(fs, "classes", cid, "assignments"), s => cb(s.docs.map(withId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))), onError); },
  async eduSaveAssign(cid, id, data) { const ref = id ? doc(fs, "classes", cid, "assignments", id) : doc(collection(fs, "classes", cid, "assignments")); await guard(setDoc(ref, data, { merge: true })); return ref.id; },
  async eduDeleteAssign(cid, id) { await guard(deleteDoc(doc(fs, "classes", cid, "assignments", id))); },
  eduWatchItems(cid, pid, cb, onError) { return onSnapshot(collection(fs, "classes", cid, "links", pid, "items"), s => cb(s.docs.map(withId)), onError || (() => cb([]))); },
  async eduPutItem(cid, pid, id, data) { const col = collection(fs, "classes", cid, "links", pid, "items"), ref = id ? doc(col, id) : doc(col); await guard(setDoc(ref, data)); return ref.id; },
  async eduPatchItem(cid, pid, id, patch) { await guard(updateDoc(doc(fs, "classes", cid, "links", pid, "items", id), patch)); },
  async eduReply(cid, pid, id, reply, patch = {}) { await guard(updateDoc(doc(fs, "classes", cid, "links", pid, "items", id), { replies: arrayUnion(reply), ...patch })); },
  // File bài gửi giảng viên: classes/{cid}/links/{pid}/files/{id} + mẩu base64, giống file nộp bài
  async eduUploadFile(cid, pid, file, by) {
    const parts = splitChunks(await fileToBase64(file)), base = ["classes", cid, "links", pid, "files"];
    const info = { name: String(file.name || "bai-lam").slice(0, 200), type: String(file.type || "application/octet-stream").slice(0, 100), size: file.size };
    const ref = await guard(addDoc(collection(fs, ...base), { ...info, chunks: parts.length, by, at: nowIso() }));
    for (const [i, data] of parts.entries()) await guard(setDoc(doc(fs, ...base, ref.id, "chunks", String(i)), { data }));
    return { id: ref.id, ...info };
  },
  async eduDownloadFile(cid, pid, id) {
    const base = ["classes", cid, "links", pid, "files", id], meta = await guard(getDoc(doc(fs, ...base)));
    if (!meta.exists()) throw new Error("File không còn trong ONTA.");
    const snap = await guard(getDocs(collection(fs, ...base, "chunks"))), m = meta.data();
    const parts = snap.docs.sort((a, b) => Number(a.id) - Number(b.id)).map(d => d.data().data);
    if (parts.length !== m.chunks) throw new Error("File chưa tải lên đủ, hãy nhờ nhóm gửi lại.");
    return { name: m.name, blob: base64ToBlob(parts.join(""), m.type) };
  },
  async eduDeleteItem(cid, pid, id) { await guard(deleteDoc(doc(fs, "classes", cid, "links", pid, "items", id))); },
  /** Tiến độ do máy chủ đọc và lọc (không có quỹ, đấu thầu, bản nháp). list: [{cid, pid}] → { pid: progress } */
  async eduProgress(list) { return list.length ? (await callEdu({ mode: "progress", list })).data : {}; },
  async eduNotify(cid, pid, kind) { try { return await callEdu({ mode: "notify", cid, pid, kind }); } catch { return { ok: false }; } },
  // Phía sinh viên
  async eduFindClass(code) { const s = await guard(getDoc(doc(fs, "classCodes", String(code).trim().toUpperCase()))); return s.exists() ? { code: s.id, ...s.data() } : null; },
  async eduRequestLink(found, project, user, rid = "") {
    const pid = project.id, batch = writeBatch(fs);
    batch.set(doc(fs, "classes", found.cid, "links", pid), { status: "pending", code: found.code, rid, groupName: project.name.slice(0, 80), leaderName: user.name.slice(0, 80), members: (project.memberIds || []).length, className: found.name, term: found.term || "", teacherName: found.teacherName, by: user.id, at: nowIso() });
    batch.set(doc(fs, "projects", pid, "edu", found.cid), { by: user.id, at: nowIso() });
    await guard(batch.commit());
  },
  async eduLeaveClass(cid, pid) {
    await guard(deleteDoc(doc(fs, "classes", cid, "links", pid)));
    await guard(deleteDoc(doc(fs, "projects", pid, "edu", cid)));
  },
  /** Các lớp mà nhóm đã xin vào: [{ cid, status, className, teacherName, … }] */
  eduWatchMyLinks(pid, cb) {
    const subs = {}, now = {}, out = () => cb(Object.entries(now).filter(([, l]) => l).map(([cid, l]) => ({ cid, pid, ...l })).sort((a, b) => String(a.at).localeCompare(String(b.at))));
    const top = onSnapshot(collection(fs, "projects", pid, "edu"), s => {
      const ids = new Set(s.docs.map(d => d.id));
      for (const id of Object.keys(subs)) if (!ids.has(id)) { subs[id](); delete subs[id]; delete now[id]; }
      for (const id of ids) if (!subs[id]) subs[id] = onSnapshot(doc(fs, "classes", id, "links", pid), x => { now[id] = x.exists() ? x.data() : null; out(); }, () => { now[id] = null; out(); });
      if (!ids.size) out();
    }, () => cb([]));
    return () => { top(); Object.values(subs).forEach(f => f()); };
  },
  watchOrder(id, cb, onError) { return onSnapshot(doc(fs, "orders", id), snap => cb(snap.exists() ? { id: snap.id, ...snap.data() } : null), onError || (() => cb(null))); },
  async listMyOrders(userId) { const snap = await guard(getDocs(query(collection(fs, "orders"), where("by", "==", userId), limit(50)))); return snap.docs.map(withId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },
  async adminActivateOrder(admin, order, note) {
    const bid = billingWorkspaceId(order.kind, order.targetId);
    const cur = await guard(getDoc(doc(fs, "billing", bid)));
    const d = decidePayment({ tx: { id: "admin", transferType: "in", code: order.code, transferAmount: order.amount }, order: { ...order, status: "pending" }, current: cur.exists() ? cur.data() : null });
    if (d.action !== "activate") throw new Error(d.reason || "Không bật được gói cho đơn này.");
    const batch = writeBatch(fs);
    batch.set(doc(fs, "billing", bid), { ...d.billing, source: "admin", updatedBy: admin.id });
    batch.update(doc(fs, "orders", order.id), { status: "paid", paidAt: nowIso(), paidAmount: order.amount, txId: "admin", manualBy: admin.id, note: note || "" });
    batch.set(doc(collection(fs, "adminLogs")), { adminId: admin.id, adminEmail: admin.email, targetId: bid, targetEmail: order.groupName || "", action: `set_${d.billing.tier}`, detail: `Bật tay cho đơn ${order.code} (${order.months} tháng) – hạn tới ${d.billing.until}${note ? ` · ${note}` : ""}`, at: nowIso() });
    await guard(batch.commit());
  },
  async adminListOrders() { const snap = await guard(getDocs(query(collection(fs, "orders"), orderBy("createdAt", "desc"), limit(200)))); return snap.docs.map(withId); },
  async adminListPayments() { const snap = await guard(getDocs(query(collection(fs, "payments"), orderBy("at", "desc"), limit(200)))); return snap.docs.map(withId); },
  async adminListLogs() {
    const snap = await guard(getDocs(query(collection(fs, "adminLogs"), orderBy("at", "desc"), limit(500))));
    return snap.docs.map(withId);
  }
};
