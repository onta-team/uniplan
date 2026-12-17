// BACKEND DEMO – lưu toàn bộ dữ liệu trong localStorage của trình duyệt.
// Có cùng giao diện (API) với backend-firebase.js nên giao diện React không cần biết đang dùng loại nào.
// Mẹo: mở 2 tab, đăng nhập 2 tài khoản khác nhau – dữ liệu tự đồng bộ giữa các tab.
import { buildSeed, buildDemoBilling, DEMO_USERS } from "./seed.js";
import { eduLocal } from "./edu-local.js";
import { v4Next } from "../lib/v4Merge.js";
import { fileToBase64, base64ToBlob, idbPut, idbGet } from "../lib/fileStore.js";
import { buildShowcase, SHOWCASE_USER } from "./showcase.js";
import { uid, inviteCode, nowIso } from "../lib/utils.js";
import { untilMsOf, billingWorkspaceId } from "../lib/plans.js";
import { decidePayment } from "../lib/payment.js";
import { demoResult } from "../lib/aiStudio.js";
import { eventFor, shouldSend, vnDay } from "../lib/push.js";
import { decideJoin } from "../lib/joinGate.js";
import { deriveEvents, SCHEMA_VERSION } from "../lib/bizMetrics.js";
import { missionSummary } from "../lib/mission.js";
import { can, roleOf, checkRoleChange, ROLES } from "../lib/adminRoles.js";
import { canEditCms, canPublishCms, pageOf } from "../lib/cms.js";

const DB_KEY = import.meta.env?.VITE_V4_DEMO ? "onta_demo_v44_db" : "uniplan_demo_db_v2";
const SESSION_KEY = "uniplan_demo_session";

function safeGet(storage, key) {
  try { return storage.getItem(key); } catch { return null; }
}
function safeSet(storage, key, value) {
  try { storage.setItem(key, value); } catch { /* bỏ qua */ }
}
function safeRemove(storage, key) {
  try { storage.removeItem(key); } catch { /* bỏ qua */ }
}

// Dữ liệu demo tạo trước khi có trang "Đề tài & tài liệu": bổ sung bài đăng mẫu một lần.
function withSampleAnnouncements(data) {
  if (data.annSeeded) return data;
  const seed = buildSeed();
  for (const [pid, p] of Object.entries(seed.projects)) {
    if (data.projects[pid] && !data.projects[pid].announcements) data.projects[pid].announcements = p.announcements;
  }
  data.annSeeded = true;
  safeSet(localStorage, DB_KEY, JSON.stringify(data));
  return data;
}

// Bổ sung một lần dữ liệu demo cho gói theo nhóm + tài khoản quản trị mẫu (cả với dữ liệu demo cũ).
function withDemoBilling(data) {
  if (data.billingSeeded) return data;
  const b = buildDemoBilling();
  const admin = DEMO_USERS.find(u => u.id === "u_admin");
  data.users.u_admin ||= { id: admin.id, name: admin.name, email: admin.email, createdAt: new Date().toISOString() };
  data.admins = { ...(data.admins || {}), ...b.admins };
  data.billing = { ...b.billing, ...(data.billing || {}) };
  data.adminLogs = [...(data.adminLogs || []), ...b.adminLogs];
  data.workspaces ||= {}; data.wsItems ||= {}; data.wsInvites ||= {};
  if (!data.workspaces[b.workspace.id]) {
    data.workspaces[b.workspace.id] = b.workspace;
    data.wsItems[b.workspace.id] = b.items;
    data.wsInvites[b.workspace.inviteCode] = b.workspace.id;
  }
  data.billingSeeded = true;
  safeSet(localStorage, DB_KEY, JSON.stringify(data));
  return data;
}

// Bổ sung một lần 3 nhóm trình diễn Free / Plus / Pro (cả với dữ liệu demo cũ).
function withShowcase(data) {
  // Bản demo đã mở từ trước: thêm hoạt động mẫu cho nhóm đang trống
  if (data.showcaseSeeded) { const a = buildShowcase().activity; data.activity ||= {}; for (const pid of Object.keys(a)) if (!data.activity[pid]?.length) data.activity[pid] = a[pid]; }
  if (data.showcaseSeeded) {
    // Trình duyệt đã có demo cũ: bổ sung dữ liệu mẫu Thư viện / Số liệu một lần
    if (!data.showcaseDesk && data.tasks?.[SHOWCASE.plus]) {
      data.tasks[SHOWCASE.plus].s3 = buildShowcase().tasks[SHOWCASE.plus].s3;
      data.showcaseDesk = true;
      safeSet(localStorage, DB_KEY, JSON.stringify(data));
    }
    if (!data.showcaseDrafts) {
      data.drafts = { ...buildShowcase().drafts, ...(data.drafts || {}) };
      data.showcaseDrafts = true;
      safeSet(localStorage, DB_KEY, JSON.stringify(data));
    }
    if (data.showcaseTools) return data;
    const more = buildShowcase();
    for (const k of ["library", "facts"]) data[k] = { ...(data[k] || {}), ...more[k] };
    const r5 = data.tasks?.[SHOWCASE.pro]?.r5;
    if (r5 && !r5.description) r5.description = more.tasks[SHOWCASE.pro].r5.description;
    data.showcaseTools = true;
    safeSet(localStorage, DB_KEY, JSON.stringify(data));
    return data;
  }
  const sc = buildShowcase();
  data.users[sc.user.id] ||= sc.user;
  data.showcaseTools = true;
  data.showcaseDesk = true;
  data.showcaseDrafts = true;
  for (const k of ["projects", "tasks", "billing", "questions", "requirements", "library", "facts", "drafts"]) data[k] = { ...(data[k] || {}), ...sc[k] };
  data.studyStats = { ...(data.studyStats || {}), u_demo: { ...(data.studyStats?.u_demo || {}), ...sc.studyStats.u_demo } };
  data.activity ||= {};
  for (const pid of Object.keys(sc.projects)) data.activity[pid] = sc.activity[pid] || data.activity[pid] || [];
  data.showcaseSeeded = true;
  safeSet(localStorage, DB_KEY, JSON.stringify(data));
  return data;
}

function load() {
  const raw = safeGet(localStorage, DB_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed.version === 2) return withShowcase(withDemoBilling(withSampleAnnouncements(parsed)));
    } catch { /* dữ liệu hỏng → tạo lại */ }
  }
  return withShowcase(withDemoBilling(buildSeed()));
}

let db = load();
const listeners = new Set();
const authListeners = new Set();

function persist() {
  safeSet(localStorage, DB_KEY, JSON.stringify(db));
  emit();
}

function emit() {
  listeners.forEach(fn => fn());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", event => {
    if (event.key === DB_KEY) {
      db = load();
      emit();
    }
  });
}

function subscribe(compute, cb) {
  const run = () => cb(compute());
  listeners.add(run);
  queueMicrotask(run);
  return () => listeners.delete(run);
}

const clone = value => JSON.parse(JSON.stringify(value));
const delay = () => new Promise(r => setTimeout(r, 60));

function currentUser() {
  const id = safeGet(sessionStorage, SESSION_KEY) || safeGet(localStorage, SESSION_KEY);
  return id && db.users[id] ? db.users[id] : null;
}

function setSession(id) {
  if (id) {
    safeSet(sessionStorage, SESSION_KEY, id);
    safeSet(localStorage, SESSION_KEY, id);
  } else {
    safeRemove(sessionStorage, SESSION_KEY);
    safeRemove(localStorage, SESSION_KEY);
  }
  const user = currentUser();
  authListeners.forEach(fn => fn(user ? clone(user) : null));
}

function requireProject(projectId) {
  const p = db.projects[projectId];
  if (!p) throw new Error("Không tìm thấy nhóm.");
  return p;
}

function ensureWs() {
  db.workspaces ||= {}; db.wsItems ||= {}; db.wsInvites ||= {};
}

function uniqueCode() {
  let code;
  do { code = inviteCode(); } while (db.invites[code]);
  return code;
}

export const backend = {
  mode: "demo",

  // ---------- Xác thực ----------
  onAuth(cb) {
    authListeners.add(cb);
    queueMicrotask(() => {
      const u = currentUser();
      cb(u ? clone(u) : null);
    });
    return () => authListeners.delete(cb);
  },

  demoUsers() {
    return [SHOWCASE_USER, ...DEMO_USERS].filter(u => db.users[u.id]).concat(
      Object.values(db.users).filter(u => u.id !== SHOWCASE_USER.id && !DEMO_USERS.some(d => d.id === u.id)).map(u => ({ ...u, hint: "Tài khoản bạn tạo" }))
    );
  },

  async signInDemo(userId) {
    await delay();
    if (!db.users[userId]) throw new Error("Tài khoản không tồn tại.");
    setSession(userId);
  },

  async signIn(email) {
    await delay();
    const user = Object.values(db.users).find(u => u.email.toLowerCase() === String(email).trim().toLowerCase());
    if (!user) throw new Error("Không tìm thấy tài khoản demo với email này. Hãy chọn tài khoản mẫu hoặc tạo mới.");
    setSession(user.id);
  },

  async signUp(name, email) {
    await delay();
    const clean = String(email).trim().toLowerCase();
    if (Object.values(db.users).some(u => u.email.toLowerCase() === clean)) throw new Error("Email đã được sử dụng.");
    const id = uid("u");
    db.users[id] = { id, name: name.trim(), email: clean, createdAt: nowIso() };
    persist();
    setSession(id);
  },

  async signOut() {
    setSession(null);
  },

  watchNotebook(userId, cb) { return subscribe(() => clone(db.notebook?.[userId] || null), cb); },
  async saveNotebook(userId, data) { (db.notebook ||= {})[userId] = clone(data); persist(); },
  watchTaskNotes(userId, cb) { return subscribe(() => clone(db.taskNotes?.[userId] || {}), cb); },
  async saveTaskNote(userId, taskId, text) { ((db.taskNotes ||= {})[userId] ||= {})[taskId] = { text, at: nowIso() }; persist(); },
  watchPreferences(userId, cb) { return subscribe(() => clone(db.users[userId]?.preferences || {}), cb); },
  async callNudgeServer() { throw new Error("Chế độ demo không có máy chủ nhắc việc – thử trên bản chạy thật."); },
  // ---------- ONTA Connect (demo): lưu thiết bị; sự kiện chạy đúng logic máy chủ, ghi vào "hộp thư đi" thay vì gửi thật ----------
  async savePushDevice(userId, id, sub) { ((db.pushDevices ||= {})[userId] ||= {})[id] = { endpoint: sub.endpoint, ua: navigator.userAgent.slice(0, 160), createdAt: nowIso() }; persist(); },
  async removePushDevice(userId, id) { if (db.pushDevices?.[userId]) delete db.pushDevices[userId][id]; persist(); },
  watchPushDevices(userId, cb) { return subscribe(() => Object.entries(db.pushDevices?.[userId] || {}).map(([id, d]) => ({ id, ua: d.ua, createdAt: d.createdAt })), cb); },
  async pushTest() { return { ok: false, demo: true, reason: "Bản demo không có máy chủ gửi thông báo" }; },
  async zaloStatus() { return { ready: false, demo: true, reason: "Bản demo không kết nối Zalo – thử trên bản chạy thật" }; },
  watchZalo(userId, cb) { cb({}); return () => {}; },
  watchContact(userId, cb) { return subscribe(() => clone(db.contacts?.[userId] || {}), cb); },
  async saveContact(userId, data) {
    db.contacts ||= {};
    if (!data.phone) delete db.contacts[userId]; else db.contacts[userId] = { phone: data.phone, zalo: data.zalo === true, updatedAt: nowIso() };
    persist();
  },
  async pushPing(type, pid, tid) {
    const project = db.projects[pid] ? { ...db.projects[pid], id: pid } : null;
    const task = db.tasks[pid]?.[tid] ? { ...db.tasks[pid][tid], id: tid } : null;
    const ev = eventFor({ ping: type, project, task, callerId: currentUser()?.id });
    db.pushSent ||= {}; db.pushOutbox ||= [];
    const day = vnDay();
    const today = db.pushOutbox.filter(x => x.ok && x.to === ev.to && x.day === day).length;
    const v = ev.skip ? { ok: false, reason: ev.skip } : shouldSend({ ev, prefs: db.users[ev.to]?.preferences || {}, devices: Object.keys(db.pushDevices?.[ev.to] || {}).length, sent: new Set(db.pushSent[ev.to] || []), today });
    if (v.ok) (db.pushSent[ev.to] ||= []).push(ev.key);
    db.pushOutbox.push({ day, at: nowIso(), ping: type, to: ev.to || "", type: ev.type || "", title: ev.title || "", body: ev.body || "", url: ev.url || "", ok: v.ok, reason: v.reason || "" });
    if (db.pushOutbox.length > 200) db.pushOutbox.splice(0, db.pushOutbox.length - 200);
    persist();
    return v;
  },
  async savePreferences(userId, prefs) {
    if (!db.users[userId]) return;
    db.users[userId].preferences = { ...(db.users[userId].preferences || {}), ...prefs };
    persist();
  },

  async resetPassword() {
    throw new Error("Chế độ demo không dùng mật khẩu.");
  },

  async changePassword() {
    throw new Error("Chế độ demo không dùng mật khẩu.");
  },

  async resetDemo() {
    db = withShowcase(withDemoBilling(buildSeed()));
    persist();
    setSession(null);
  },

  // ---------- Theo dõi dữ liệu (realtime) ----------
  watchProjects(userId, cb) {
    return subscribe(
      () => clone(Object.values(db.projects).filter(p => p.memberIds.includes(userId))
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))),
      cb
    );
  },

  watchTasks(projectId, cb) {
    return subscribe(
      () => clone(Object.values(db.tasks[projectId] || {}).sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""))),
      cb
    );
  },

  watchActivity(projectId, cb) {
    return subscribe(
      () => clone([...(db.activity[projectId] || [])].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 60)),
      cb
    );
  },

  watchPersonal(userId, cb) {
    return subscribe(() => clone(Object.values(db.personal[userId] || {})), cb);
  },

  // ---------- Nhóm / dự án ----------
  async createProject(user, input, drafts = []) {
    await delay();
    const id = uid("p");
    const ts = nowIso();
    const project = {
      id,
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
      inviteCode: uniqueCode(),
      teacherCode: "",
      materials: [],
      announcements: [],
      finalSubmission: null,
      createdAt: ts,
      updatedAt: ts
    };
    project.teacherCode = uniqueCode();
    db.projects[id] = project;
    db.invites[project.inviteCode] = { projectId: id, role: "member" };
    db.invites[project.teacherCode] = { projectId: id, role: "teacher" };
    db.tasks[id] = {};
    const ids = drafts.map(() => uid("t"));
    drafts.forEach((d, i) => {
      db.tasks[id][ids[i]] = {
        id: ids[i], projectId: id, title: d.title, description: d.description || "", expectedOutput: d.expectedOutput || "",
        assigneeId: d.assigneeId ?? user.id, dueDate: d.dueDate, checkpointDate: d.checkpointDate || "",
        priority: d.priority || "medium", status: "todo", dependsOn: (d.dependsOnIndex || []).map(j => ids[j]).filter(Boolean),
        ...(d.selfClaim ? { claimedBy: user.id, claimedAt: ts } : {}), ...(d.final ? { final: true } : {}), ...(Number.isInteger(d.key) ? { order: d.key } : {}),
        handoffs: [], reviews: [], helpNote: "", createdBy: user.id, createdAt: ts, updatedAt: ts
      };
    });
    db.activity[id] = [{ id: uid("a"), at: ts, by: user.id, byName: user.name, text: "đã tạo nhóm" }];
    persist();
    return id;
  },

  async updateProject(projectId, patch) {
    const p = requireProject(projectId);
    Object.assign(p, clone(patch), { updatedAt: nowIso() });
    persist();
  },

  async dissolveProject(projectId, by, purgeAt) { Object.assign(requireProject(projectId), { dissolvedAt: nowIso(), dissolvedBy: by, purgeAt }); persist(); },
  async restoreProject(projectId) { Object.assign(requireProject(projectId), { dissolvedAt: null, dissolvedBy: null, purgeAt: null }); persist(); },
  async deleteProject(projectId) {
    const p = requireProject(projectId);
    delete db.invites[p.inviteCode];
    delete db.invites[p.teacherCode];
    delete db.projects[projectId];
    delete db.tasks[projectId];
    delete db.activity[projectId];
    for (const k of ["library", "facts", "requirements", "questions", "drafts"]) if (db[k]) delete db[k][projectId];
    persist();
  },

  async regenerateCode(projectId, kind) {
    const p = requireProject(projectId);
    const field = kind === "teacher" ? "teacherCode" : "inviteCode";
    delete db.invites[p[field]];
    p[field] = uniqueCode();
    db.invites[p[field]] = { projectId, role: kind === "teacher" ? "teacher" : "member" };
    persist();
    return p[field];
  },

  async missionPreview(rawCode) {
    await delay();
    const code = String(rawCode || "").trim().toUpperCase();
    const inv = db.invites[code];
    const p = inv && inv.role === "member" ? db.projects[inv.projectId] : null;
    if (!p || p.inviteCode !== code) throw new Error("Link mời không đúng hoặc nhóm đã đổi mã");
    return missionSummary(p, Object.values(db.tasks[p.id] || {}));
  },
  async claimTask(projectId, taskId, user) {
    const t = db.tasks[projectId]?.[taskId];
    if (!t) throw new Error("Phần này không còn trong nhóm.");
    if (t.assigneeId === user.id) throw new Error("Bạn đã nhận phần này rồi.");
    if (t.assigneeId) throw new Error("Phần này vừa có bạn khác nhận – chọn phần khác nhé.");
    const at = nowIso();
    Object.assign(t, { assigneeId: user.id, claimedBy: user.id, claimedAt: at, ack: { state: "ok", by: user.id, at, via: "claim" }, lastUpdateAt: at, updatedAt: at });
    persist();
  },
  async joinByCode(user, rawCode, part = "") {
    await delay();
    const code = String(rawCode).trim().toUpperCase();
    const invite = db.invites[code];
    if (!invite) throw new Error("Mã nhóm không đúng hoặc đã được đổi.");
    const p = requireProject(invite.projectId);
    const reqs = ((db.joinRequests ||= {})[p.id] ||= {});
    const d = decideJoin(p, user.id, invite, reqs[user.id]);
    if (d.kind === "error") throw new Error(d.msg);
    if (d.kind === "request") {
      reqs[user.id] = { name: user.name, email: user.email, role: invite.role, code, at: nowIso(), ...(part && invite.role === "member" ? { part: String(part).slice(0, 40) } : {}) };
      persist();
      return { projectId: p.id, pending: true, role: invite.role, code };
    }
    p.memberIds.push(user.id);
    p.members[user.id] = { name: user.name, email: user.email, role: invite.role, joinedAt: nowIso() };
    persist();
    return { projectId: p.id, name: p.name, role: invite.role };
  },
  async checkJoinRequest(user, projectId) {
    if (db.joinRequests?.[projectId]?.[user.id]) return "pending";
    return db.projects[projectId]?.memberIds.includes(user.id) ? "member" : "gone";
  },
  async cancelJoinRequest(user, projectId) { if (db.joinRequests?.[projectId]) delete db.joinRequests[projectId][user.id]; persist(); },
  // Giao diện V4 (bản chạy không Firebase): lưu nội dung nhóm trong trình duyệt
  watchV4(projectId, cb) {
    const read = () => { try { cb(JSON.parse(localStorage.getItem("onta_v4_state_" + projectId) || "null")); } catch { cb(null); } };
    read();
    const on = e => { if (e.key === "onta_v4_state_" + projectId) read(); };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  },
  async saveV4(projectId, userId, data) {
    let cur = null;
    try { cur = JSON.parse(localStorage.getItem("onta_v4_state_" + projectId) || "null"); } catch { /* bỏ qua */ }
    const next = v4Next(cur, data, Date.now());
    safeSet(localStorage, "onta_v4_state_" + projectId, JSON.stringify({ work: next.work, gm: next.gm, dev: `${data.dev || ""}:${next.rev}`, updatedAt: nowIso(), by: userId }));
    return next;
  },
  watchJoinRequests(projectId, cb) {
    return subscribe(() => clone(Object.entries(db.joinRequests?.[projectId] || {}).map(([uid, r]) => ({ uid, ...r })).sort((a, b) => a.at.localeCompare(b.at))), cb);
  },
  async approveJoin(projectId, req) {
    const p = requireProject(projectId);
    if (!p.memberIds.includes(req.uid)) p.memberIds.push(req.uid);
    p.members[req.uid] = { name: req.name, email: req.email, role: req.role === "teacher" ? "teacher" : "member", joinedAt: nowIso() };
    delete db.joinRequests[projectId][req.uid];
    persist();
  },
  async rejectJoin(projectId, uid) { if (db.joinRequests?.[projectId]) delete db.joinRequests[projectId][uid]; persist(); },

  async removeMember(projectId, userId) {
    const p = requireProject(projectId);
    if (p.leaderId === userId) throw new Error("Không thể xóa nhóm trưởng.");
    p.memberIds = p.memberIds.filter(id => id !== userId);
    delete p.members[userId];
    persist();
  },

  async transferLeader(projectId, userId) {
    const p = requireProject(projectId);
    if (!p.members[userId] || p.members[userId].role === "teacher") throw new Error("Chỉ chuyển cho thành viên.");
    p.members[p.leaderId].role = "member";
    p.members[userId].role = "leader";
    p.leaderId = userId;
    persist();
  },

  // ---------- Công việc ----------
  async createTask(projectId, task) {
    requireProject(projectId);
    const id = uid("t");
    const ts = nowIso();
    db.tasks[projectId] = db.tasks[projectId] || {};
    db.tasks[projectId][id] = {
      description: "", expectedOutput: "", checkpointDate: "", dependsOn: [], handoffs: [], reviews: [], helpNote: "",
      priority: "medium", status: "todo", ...clone(task), id, projectId, createdAt: ts, updatedAt: ts, createdBy: currentUser()?.id || ""
    };
    persist();
    return id;
  },

  async updateTask(projectId, taskId, patch) {
    const t = db.tasks[projectId]?.[taskId];
    if (!t) throw new Error("Không tìm thấy công việc.");
    Object.assign(t, clone(patch), { updatedAt: nowIso() });
    persist();
  },

  async deleteTask(projectId, taskId) {
    const tasks = db.tasks[projectId];
    if (!tasks) return;
    delete tasks[taskId];
    Object.values(tasks).forEach(t => { t.dependsOn = (t.dependsOn || []).filter(id => id !== taskId); });
    persist();
  },

  async logActivity(projectId, user, text) {
    db.activity[projectId] = db.activity[projectId] || [];
    db.activity[projectId].push({ id: uid("a"), at: nowIso(), by: user.id, byName: user.name, text });
    if (db.activity[projectId].length > 200) db.activity[projectId].shift();
    persist();
  },

  // ---------- Việc cá nhân ----------
  async addPersonal(userId, item) {
    const id = uid("pe");
    db.personal[userId] = db.personal[userId] || {};
    db.personal[userId][id] = { done: false, ...clone(item), id };
    persist();
    return id;
  },

  async updatePersonal(userId, id, patch) {
    const item = db.personal[userId]?.[id];
    if (!item) return;
    Object.assign(item, clone(patch));
    persist();
  },

  async deletePersonal(userId, id) {
    if (db.personal[userId]) delete db.personal[userId][id];
    persist();
  },
  // ---------- Không gian Work / Family ----------
  watchWorkspaces(userId, type, cb) {
    ensureWs();
    return subscribe(() => clone(Object.values(db.workspaces).filter(w => w.type === type && w.memberIds.includes(userId))), cb);
  },
  async createWorkspace(user, { type, name }) {
    ensureWs();
    const id = uid("w"); let code; do { code = inviteCode(); } while (db.wsInvites[code] || db.invites[code]);
    db.workspaces[id] = { id, type, name: name.trim(), ownerId: user.id, memberIds: [user.id], members: { [user.id]: { name: user.name, email: user.email, role: "owner" } }, inviteCode: code, createdAt: nowIso() };
    db.wsInvites[code] = id; db.wsItems[id] = {};
    persist(); return id;
  },
  async joinWorkspace(user, rawCode) {
    ensureWs();
    const code = String(rawCode).trim().toUpperCase();
    const id = db.wsInvites[code];
    const w = id && db.workspaces[id];
    const reqs = ((db.wsJoinRequests ||= {})[id] ||= {});
    const d = decideJoin(w, user.id, w && { projectId: id, role: "member" }, reqs[user.id]);
    if (d.kind === "error") throw new Error(d.msg.replace(/nhóm trưởng/g, "chủ không gian").replace(/Nhóm/g, "Không gian").replace(/nhóm/g, "không gian"));
    if (d.kind === "request") { reqs[user.id] = { name: user.name, email: user.email, code, at: nowIso() }; persist(); return { id, pending: true, code }; }
    w.memberIds.push(user.id); w.members[user.id] = { name: user.name, email: user.email, role: "member", joinedAt: nowIso() };
    persist(); return { id };
  },
  async checkWsJoinRequest(user, wsId) {
    if (db.wsJoinRequests?.[wsId]?.[user.id]) return "pending";
    return db.workspaces?.[wsId]?.memberIds.includes(user.id) ? "member" : "gone";
  },
  async cancelWsJoinRequest(user, wsId) { if (db.wsJoinRequests?.[wsId]) delete db.wsJoinRequests[wsId][user.id]; persist(); },
  watchWsJoinRequests(wsId, cb) {
    return subscribe(() => clone(Object.entries(db.wsJoinRequests?.[wsId] || {}).map(([uid, r]) => ({ uid, ...r })).sort((a, b) => a.at.localeCompare(b.at))), cb);
  },
  async approveWsJoin(wsId, req) {
    const w = db.workspaces[wsId];
    if (!w.memberIds.includes(req.uid)) w.memberIds.push(req.uid);
    w.members[req.uid] = { name: req.name, email: req.email, role: "member", joinedAt: nowIso() };
    delete db.wsJoinRequests[wsId][req.uid]; persist();
  },
  async rejectWsJoin(wsId, uid) { if (db.wsJoinRequests?.[wsId]) delete db.wsJoinRequests[wsId][uid]; persist(); },
  async removeWsMember(wsId, uid) {
    const w = db.workspaces[wsId];
    if (w.ownerId === uid) throw new Error("Không thể xoá chủ không gian.");
    w.memberIds = w.memberIds.filter(x => x !== uid); delete w.members[uid]; persist();
  },
  async regenerateWsCode(wsId) {
    const w = db.workspaces[wsId];
    delete db.wsInvites[w.inviteCode];
    let code; do { code = inviteCode(); } while (db.wsInvites[code] || db.invites[code]);
    w.inviteCode = code; db.wsInvites[code] = wsId; persist(); return code;
  },
  // ---------- Public Form (Work Plus) ----------
  async createForm(ws, user, data) {
    ensureWs(); db.forms ||= {}; db.formSubs ||= {};
    const tier = db.billing?.[`workspace_${ws.id}`]?.tier;
    if (!["plus", "pro"].includes(tier) || ((db.billing[`workspace_${ws.id}`].untilMs || untilMsOf(db.billing[`workspace_${ws.id}`].until) || 0) < Date.now())) throw new Error("Biểu mẫu công khai cần gói Work Plus còn hạn.");
    const id = uid("f");
    db.forms[id] = { id, wsId: ws.id, wsName: ws.name || "", title: data.title, intro: data.intro || "", receiverId: data.receiverId || "", enabled: true, by: user.id, createdAt: nowIso() };
    const w = db.workspaces[ws.id]; w.forms = [...(w.forms || []), id];
    persist(); return id;
  },
  async updateForm(fid, patch) { Object.assign(db.forms[fid], clone(patch), { updatedAt: nowIso() }); persist(); },
  async deleteForm(ws, fid) { delete db.forms[fid]; delete db.formSubs?.[fid]; const w = db.workspaces[ws.id]; w.forms = (w.forms || []).filter(x => x !== fid); persist(); },
  watchForm(fid, cb) { return subscribe(() => (db.forms?.[fid] ? clone(db.forms[fid]) : null), cb); },
  async getPublicForm(fid) { await delay(); return db.forms?.[fid] ? clone(db.forms[fid]) : null; },
  async submitPublicForm(fid, data) {
    await delay();
    const f = db.forms?.[fid];
    if (!f || !f.enabled) throw new Error("Biểu mẫu đang tạm dừng nhận yêu cầu, hoặc nội dung chưa hợp lệ.");
    const id = uid("s"); ((db.formSubs ||= {})[fid] ||= {})[id] = { ...clone(data), at: nowIso() }; persist();
  },
  watchFormSubs(fid, cb) { return subscribe(() => Object.entries(db.formSubs?.[fid] || {}).map(([id, s]) => ({ id, formId: fid, ...clone(s) })).sort((a, b) => (a.at < b.at ? 1 : -1)), cb); },
  async deleteFormSub(fid, sid) { if (db.formSubs?.[fid]) delete db.formSubs[fid][sid]; persist(); },

  async updateWorkspace(id, patch) { ensureWs(); Object.assign(db.workspaces[id], clone(patch)); persist(); },
  watchItems(wsId, cb) { ensureWs(); return subscribe(() => clone(Object.values(db.wsItems[wsId] || {})), cb); },
  async addItem(wsId, item) { ensureWs(); const id = uid("i"); (db.wsItems[wsId] ||= {})[id] = { ...clone(item), id, createdAt: nowIso() }; persist(); return id; },
  async updateItem(wsId, id, patch) { ensureWs(); const it = db.wsItems[wsId]?.[id]; if (!it) return; Object.assign(it, clone(patch), { updatedAt: nowIso() }); persist(); },
  async deleteItem(wsId, id) { ensureWs(); if (db.wsItems[wsId]) delete db.wsItems[wsId][id]; persist(); },

  // ---------- Gói dịch vụ & quản trị (demo: db.admins chỉ đặt bằng tay trong localStorage, giống Firebase Console) ----------
  watchAdmin(userId, cb) { ensureAdmin(); return subscribe(() => { const a = db.admins[userId]; return a === true ? { role: "super" } : a ? clone(a) : false; }, cb); },
  watchGroupPlan(bid, cb) { ensureAdmin(); return subscribe(() => clone(db.billing[bid] || null), cb); },
  async adminListUsers() { ensureAdmin(); await delay(); return clone(Object.values(db.users)); },
  async adminListGroups() {
    ensureAdmin(); ensureWs(); await delay();
    const groups = [
      ...Object.values(db.projects).map(p => ({ bid: `project_${p.id}`, kind: "project", id: p.id, name: p.name, ownerName: p.members?.[p.leaderId]?.name || "", memberCount: (p.memberIds || []).length, memberIds: p.memberIds || [], createdAt: p.createdAt, updatedAt: p.updatedAt || "" })),
      ...Object.values(db.workspaces).map(w => ({ bid: `workspace_${w.id}`, kind: w.type, id: w.id, name: w.name, ownerName: w.members?.[w.ownerId]?.name || "", memberCount: (w.memberIds || []).length, memberIds: w.memberIds || [], createdAt: w.createdAt, updatedAt: w.updatedAt || "" }))
    ];
    return { groups, plans: clone(db.billing) };
  },
  async adminSetGroupPlan(admin, group, plan, detail) {
    ensureAdmin();
    if (!db.admins[admin.id]) throw new Error("Bạn không có quyền quản trị.");
    needRole(["super", "ops"]);
    db.billing[group.bid] = { ...clone(plan), untilMs: untilMsOf(plan.until), kind: group.kind === "project" ? "project" : "workspace", targetId: group.id, source: "admin", updatedAt: nowIso(), updatedBy: admin.id };
    db.adminLogs.unshift({ id: uid("log"), adminId: admin.id, adminEmail: admin.email, targetId: group.bid, targetEmail: group.name || "", action: `set_${plan.tier}`, detail, at: nowIso() });
    persist();
  },
  async adminUserAction(action, id, extra = {}) {
    ensureAdmin(); db.authState ||= {};
    // Cùng luật vai trò với máy chủ thật (api/admin-users.js): bị từ chối → ghi nhật ký "denied"
    const me = currentUser(); const a = me && db.admins[me.id];
    if (!a) throw new Error("Bạn không có quyền quản trị");
    const role = a === true ? "super" : roleOf(a), grants = a === true ? [] : a.grants || [];
    const owner = a === true;
    if (action === "backup_all") {
      if (role !== "super") throw new Error("Chỉ Super Admin được tải sao lưu toàn bộ dữ liệu");
      const { journey, presence, bizEvents, ...rest } = db; // eslint-disable-line no-unused-vars
      const at = nowIso();
      const out = { kind: "onta-full-backup", version: 1, at, by: me.email, demo: true, collections: clone(rest) };
      db.adminDocs ||= {}; db.adminDocs["adminConfig/backup"] = { ...(db.adminDocs["adminConfig/backup"] || {}), lastFullAt: at, lastFullBy: me.email, lastFullSize: JSON.stringify(out).length };
      db.adminLogs.unshift({ id: uid("log"), adminId: me.id, adminEmail: me.email, targetId: "backup", targetEmail: "Sao lưu toàn bộ dữ liệu", action: "backup_full", detail: "Tải sao lưu toàn bộ (demo)", at }); persist();
      return out;
    }
    const log = (targetId, targetEmail, act, detail) => db.adminLogs.unshift({ id: uid("log"), adminId: me.id, adminEmail: me.email, targetId, targetEmail, action: act, detail, role, at: nowIso() });
    const deny = why => { log(id || "", db.users[id]?.email || "", "denied", `Từ chối "${action}" (${ROLES[role].name}): ${why}`); persist(); throw new Error(why); };
    const need = { disable: "disable", enable: "disable", revoke: "disable", setrole: "grant" }[action];
    if (need && !can(role, need, grants)) deny(`Vai trò ${ROLES[role].name} không có quyền này`);
    if (action === "admins") {
      if (!["super", "ops"].includes(role)) deny("Chỉ Super Admin / Operations xem danh sách quyền admin");
      return { me: { uid: me.id, role, grants, owner }, admins: Object.entries(db.admins).map(([k, v]) => ({ uid: k, email: db.users[k]?.email || "", owner: v === true, role: v === true ? "super" : roleOf(v), grants: v === true ? [] : v.grants || [], since: v.since || "", by: v.by || "" })) };
    }
    if (action === "setrole") {
      const key = String(extra.email || id || "").trim().toLowerCase();
      const t = Object.values(db.users).find(u => u.id === key || (u.email || "").toLowerCase() === key);
      if (!t) throw new Error("Không tìm thấy tài khoản ONTA với email / UID này");
      const cur = db.admins[t.id];
      const next = { role: String(extra.role || ""), grants: Array.isArray(extra.grants) ? extra.grants : [] };
      const why = checkRoleChange({ uid: me.id, role, owner }, { uid: t.id, owner: cur === true, role: cur ? (cur === true ? "super" : roleOf(cur)) : null }, next);
      if (why) { id = t.id; deny(why); }
      const prev = cur ? (cur === true ? "super" : roleOf(cur)) : null;
      if (next.role === "none") delete db.admins[t.id]; else db.admins[t.id] = { role: next.role, grants: next.grants, since: cur?.since || nowIso(), by: me.id };
      log(t.id, t.email || "", "permission_changed", next.role === "none" ? `Gỡ quyền admin (trước: ${prev ? ROLES[prev].name : "không"})` : `${prev ? "Đổi" : "Cấp"} quyền ${ROLES[next.role].name}${next.grants.length ? ` + ${next.grants.join(", ")}` : ""}${prev ? ` (trước: ${ROLES[prev].name})` : ""}`);
      persist(); return { ok: true, uid: t.id, email: t.email };
    }
    if (action === "purge") throw new Error("Làm trắng dữ liệu chỉ chạy trên web thật – bản demo tự nạp lại dữ liệu mẫu.");
    if (action === "list") return { users: Object.values(db.users).map(u => ({ uid: u.id, disabled: Boolean(db.authState[u.id]?.disabled), lastSignIn: db.authState[u.id]?.lastSignIn || "", created: u.createdAt || "" })) };
    if (action === "disable" || action === "enable") db.authState[id] = { ...(db.authState[id] || {}), disabled: action === "disable" };
    db.adminLogs.unshift({ id: uid("log"), adminId: me.id, adminEmail: me.email, role, targetId: id, targetEmail: db.users[id]?.email || "", action: `user_${action}`, detail: { disable: "Vô hiệu hoá tài khoản", enable: "Mở lại tài khoản", revoke: "Thu hồi mọi phiên đăng nhập" }[action] || action, at: nowIso() });
    persist(); return { ok: true };
  },
  async adminSessionEvents(sid) { ensureAdmin(); return clone(db.journey.filter(e => e.sid === sid).sort((a, b) => String(a.at).localeCompare(String(b.at)))); },
  async savePresence(d) { ensureAdmin(); db.presence ||= {}; db.presence[d.sid] = clone(d); persist(); },
  adminWatchPresence(sinceIso, cb) { ensureAdmin(); return subscribe(() => Object.values(db.presence || {}).filter(p => p.lastAt >= sinceIso), cb); },
  async logJourney(e) { ensureAdmin(); db.journey.push(clone(e)); if (db.journey.length > 8000) db.journey.splice(0, db.journey.length - 8000); persist(); },
  async adminBizSync() {
    ensureAdmin(); ensureWs();
    const users = Object.values(db.users).map(u => ({ uid: u.id, email: u.email, createdAt: u.createdAt }));
    const projects = Object.values(db.projects);
    const tasks = Object.fromEntries(projects.map(p => [p.id, Object.values(db.tasks[p.id] || {})]));
    const workspaces = Object.values(db.workspaces || {});
    const items = Object.fromEntries(workspaces.map(w => [w.id, Object.values(db.wsItems[w.id] || {})]));
    const { events, skipped } = deriveEvents({ users, projects, tasks, workspaces, items });
    db.bizEvents ||= {}; db.analytics ||= {};
    const firstSyncAt = db.analytics.firstSyncAt || nowIso();
    let created = 0, existing = 0, upgraded = 0;
    for (const e of events) {
      const old = db.bizEvents[e.eventId];
      if (old && (old.schemaVersion || 1) >= SCHEMA_VERSION) { existing++; continue; }
      if (old) { upgraded++; db.bizEvents[e.eventId] = { ...e, source: old.source || "backfill", syncedAt: old.syncedAt || nowIso(), upgradedAt: nowIso() }; continue; }
      created++; db.bizEvents[e.eventId] = { ...e, source: e.occurredAt < firstSyncAt ? "backfill" : "live", syncedAt: nowIso() };
    }
    const me = currentUser();
    const result = { at: nowIso(), scanned: events.length, created, existing, upgraded, skipped, by: me?.id || "", byEmail: me?.email || "" };
    db.analytics = { ...db.analytics, firstSyncAt, lastSync: result, history: [result, ...(db.analytics.history || [])].slice(0, 30) };
    persist(); return { ok: true, ...result };
  },
  async adminListBizEvents(sinceIso) { ensureAdmin(); return clone(Object.values(db.bizEvents || {}).filter(e => e.occurredAt >= sinceIso)); },
  async adminGetErrorStates() { ensureAdmin(); return clone(db.errorStates || {}); },
  async adminSetErrorState(id, v) { ensureAdmin(); needRole(["super", "ops"]); db.errorStates = { ...(db.errorStates || {}), [id]: clone(v) }; persist(); },
  async adminGetActions() { ensureAdmin(); return clone(db.adminActions || {}); },
  async adminSetAction(key, v) { ensureAdmin(); needRole(["super", "ops", "support"]); db.adminActions = { ...(db.adminActions || {}), [key]: clone(v) }; persist(); },
  adminWatchJourney(n, cb) { ensureAdmin(); return subscribe(() => db.journey.slice(-n).reverse(), cb); },
  async adminGetAnalytics() { ensureAdmin(); return clone(db.analytics || {}); },
  async adminSetAnalytics(patch) { ensureAdmin(); needRole(["super", "ops"]); db.analytics = { ...(db.analytics || {}), ...clone(patch) }; persist(); },
  async adminListJourney(sinceIso) { ensureAdmin(); await delay(); return clone(db.journey.filter(e => e.at >= sinceIso)); },
  async sendFeedback(f) { ensureAdmin(); db.feedback.unshift({ ...clone(f), id: uid("fb"), status: "open", at: nowIso() }); persist(); },
  async adminListFeedback() { ensureAdmin(); return clone(db.feedback); },
  async adminUpdateFeedback(id, patch) { ensureAdmin(); needRole(["super", "ops", "support"]); const f = db.feedback.find(x => x.id === id); if (f) Object.assign(f, clone(patch)); persist(); },
  watchAppConfig(cb) { ensureAdmin(); return subscribe(() => clone(db.appConfig || {}), cb); },
  async adminSetAppConfig(admin, patch, detail, extra = {}) {
    ensureAdmin(); const r = needRole(["super", "ops"]);
    if (r.role === "ops" && Object.keys(patch).some(k => ["security", "data"].includes(k))) throw new Error("Operations không được đổi cấu hình bảo mật / dữ liệu – cần Super Admin");
    const merged = { ...(db.appConfig || {}) };
    for (const [k, v] of Object.entries(clone(patch))) merged[k] = v && typeof v === "object" && !Array.isArray(v) && merged[k] && typeof merged[k] === "object" ? { ...merged[k], ...v } : v;
    db.appConfig = { ...merged, updatedAt: nowIso(), updatedBy: admin.id };
    db.adminLogs.unshift({ id: uid("log"), adminId: admin.id, adminEmail: admin.email, role: extra.role || r.role, targetId: extra.target || "config/app", targetEmail: "Cấu hình hệ thống", action: "config", detail, reason: extra.reason || "", changes: (extra.changes || []).slice(0, 40), result: "ok", traceId: traceId(), at: nowIso() }); persist();
  },
  async adminLog(admin, action, target, detail, extra = {}) { ensureAdmin(); db.adminLogs.unshift({ id: uid("log"), adminId: admin.id, adminEmail: admin.email, targetId: target.id || "", targetEmail: target.label || "", action, detail, ...clone(extra), traceId: traceId(), at: nowIso() }); persist(); },
  // ---------- CMS (giống firestore.rules: sửa = Super / được cấp "cms"; xuất bản nội dung pháp lý / giá = chỉ Super) ----------
  watchCms(key, cb) { ensureAdmin(); return subscribe(() => clone((db.cms || {})[key] || null), cb); },
  async adminListCmsDrafts() { ensureAdmin(); return clone(db.cmsDrafts || {}); },
  async adminSaveCmsDraft(admin, key, content, { status = "draft", note = "", role = "" } = {}) {
    ensureAdmin(); const r = demoRole();
    if (!r || !canEditCms(r.role, r.grants)) throw new Error("Vai trò của bạn không được chỉnh nội dung CMS");
    const at = nowIso(); db.cmsDrafts ||= {};
    db.cmsDrafts[key] = { ...(db.cmsDrafts[key] || {}), key, content: clone(content), status, updatedAt: at, updatedBy: admin.email || admin.id, note: note.slice(0, 300), ...(status === "review" ? { submittedBy: admin.email || admin.id, submittedAt: at } : {}) };
    db.adminLogs.unshift({ id: uid("log"), adminId: admin.id, adminEmail: admin.email, role: role || r.role, targetId: `cms/${key}`, targetEmail: `Nội dung: ${key}`, action: status === "review" ? "cms_submit" : "cms_draft", detail: note || (status === "review" ? "Gửi duyệt" : "Lưu bản nháp"), result: "ok", traceId: traceId(), at }); persist();
  },
  async adminPublishCms(admin, key, content, { note = "", versions = [], version = 1, role = "", changes = [] } = {}) {
    ensureAdmin(); const r = demoRole();
    if (!r || !canPublishCms(r.role, r.grants, key)) throw new Error(pageOf(key)?.sensitive ? "Nội dung pháp lý / giá chỉ Super Admin được xuất bản" : "Vai trò của bạn không được xuất bản nội dung");
    const at = nowIso(); db.cms ||= {}; db.cmsDrafts ||= {};
    db.cms[key] = { key, content: clone(content), version, publishedAt: at };
    db.cmsDrafts[key] = { ...(db.cmsDrafts[key] || {}), key, content: clone(content), status: "published", publishedAt: at, publishedBy: admin.email || admin.id, updatedAt: at, updatedBy: admin.email || admin.id, note: note.slice(0, 300), versions: clone(versions) };
    db.adminLogs.unshift({ id: uid("log"), adminId: admin.id, adminEmail: admin.email, role: role || r.role, targetId: `cms/${key}`, targetEmail: `Nội dung: ${key}`, action: "cms_publish", detail: `Xuất bản phiên bản ${version}${note ? ` – ${note}` : ""}`, reason: note, changes: clone(changes).slice(0, 40), result: "ok", traceId: traceId(), at }); persist();
  },
  async listMedia() { ensureAdmin(); return clone(Object.values(db.cmsMedia || {}).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))); },
  async adminSaveMedia(admin, id, item, action = "media_upload") {
    ensureAdmin(); const r = demoRole();
    if (!r || !canEditCms(r.role, r.grants)) throw new Error("Vai trò của bạn không được quản lý Media Library");
    db.cmsMedia ||= {}; const key = id || uid("media");
    db.cmsMedia[key] = { ...(db.cmsMedia[key] || {}), ...clone(item), id: key, updatedAt: nowIso(), ...(id ? {} : { createdAt: nowIso(), createdBy: admin.email || admin.id }) };
    db.adminLogs.unshift({ id: uid("log"), adminId: admin.id, adminEmail: admin.email, targetId: `cmsMedia/${key}`, targetEmail: item.name || "Media", action, detail: action, result: "ok", traceId: traceId(), at: nowIso() }); persist(); return key;
  },
  async adminGetDoc(col, id) { ensureAdmin(); return clone((db.adminDocs || {})[`${col}/${id}`] || null); },
  async adminSetDoc(col, id, data) { ensureAdmin(); needRole(["super", "ops"]); db.adminDocs ||= {}; const k = `${col}/${id}`; db.adminDocs[k] = { ...(db.adminDocs[k] || {}), ...clone(data) }; persist(); },
  async logEvent(e) { ensureAdmin(); db.events.push({ ...clone(e), id: uid("ev") }); if (db.events.length > 5000) db.events.splice(0, db.events.length - 5000); persist(); },
  async adminListEvents(sinceIso) { ensureAdmin(); await delay(); return clone(db.events.filter(e => e.at >= sinceIso)); },
  // ---------- Thanh toán (demo): giả lập webhook SePay bằng đúng logic của máy chủ ----------
  // ONTA AI ở bản demo: ví dụ minh hoạ (ghi rõ không phải AI thật), lưu như bản chính để xem được luồng
  async aiStatus() { return { ready: true, demo: true, limit: 20, plusLimit: 5 }; },
  async aiRun({ pid, taskId, mode, prompt }) {
    ensurePaid(); db.aiNotes ||= {};
    const task = (db.tasks[pid] || {})[taskId]; const project = db.projects[pid];
    if (!task || !project) throw new Error("Không tìm thấy phần bài");
    const at = nowIso(); const note = { result: demoResult(mode, { task, project, draft: db.drafts?.[pid]?.[taskId] || null, prompt }), at, by: currentUser()?.id || "", demo: true, ...(prompt ? { prompt } : {}) };
    db.aiNotes[pid] ||= {}; db.aiNotes[pid][taskId] = { ...(db.aiNotes[pid][taskId] || {}), [mode]: note, updatedAt: at }; persist();
    return { ok: true, mode, ...note, remaining: 39 };
  },
  watchAiNotes(pid, cb) { return subscribe(() => clone((db.aiNotes || {})[pid] || {}), cb); },
  async reportOrder(id, note) { if (db.orders[id]) { db.orders[id].reportedAt = nowIso(); db.orders[id].reportNote = String(note || "").slice(0, 300); persist(); } },
  async reconcileOrder(id) { return { ok: true, status: db.orders[id]?.status || "missing" }; },
  async createOrder(order) { ensureAdmin(); const id = uid("o"); db.orders[id] = { ...clone(order), id, createdAt: nowIso() }; persist(); return id; },
  watchOrder(id, cb) { ensureAdmin(); return subscribe(() => clone(db.orders[id] || null), cb); },
  async demoSimulatePay(orderId, amount) {
    ensureAdmin(); const order = db.orders[orderId]; if (!order) throw new Error("Không tìm thấy đơn");
    const bid = billingWorkspaceId(order.kind, order.targetId);
    const tx = { id: Date.now(), transferType: "in", transferAmount: amount ?? order.amount, code: order.code, content: `${order.code} chuyen tien`, gateway: "Demo" };
    const d = decidePayment({ tx, order, current: db.billing[bid] || null });
    db.payments.unshift({ id: String(tx.id), amount: tx.transferAmount, code: order.code, orderId, result: d.action, reason: d.reason || "", gateway: "Demo", at: nowIso() });
    if (d.action === "activate") {
      db.billing[bid] = d.billing; Object.assign(order, d.order);
      db.adminLogs.unshift({ id: uid("log"), adminId: "sepay", adminEmail: "Thanh toán SePay (demo)", targetId: bid, targetEmail: order.groupName || "", action: `set_${d.billing.tier}`, detail: `Đã nhận ${tx.transferAmount}đ (mã ${order.code}) – hạn tới ${d.billing.until}`, at: nowIso() });
    } else if (d.action === "underpaid") Object.assign(order, { status: "underpaid", note: d.reason });
    persist(); return d;
  },
  async listMyOrders(userId) { ensureAdmin(); return clone(Object.values(db.orders).filter(o => o.by === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))); },
  async adminActivateOrder(admin, order, note) {
    ensureAdmin(); if (!db.admins[admin.id]) throw new Error("Bạn không có quyền quản trị.");
    if (needRevenue().role === "analyst") throw new Error("Analyst không bật gói thủ công");
    const bid = billingWorkspaceId(order.kind, order.targetId);
    const d = decidePayment({ tx: { id: "admin", transferType: "in", code: order.code, transferAmount: order.amount }, order: { ...order, status: "pending" }, current: db.billing[bid] || null });
    if (d.action !== "activate") throw new Error(d.reason || "Không bật được gói cho đơn này.");
    db.billing[bid] = { ...d.billing, source: "admin", updatedBy: admin.id };
    Object.assign(db.orders[order.id], { status: "paid", paidAt: nowIso(), paidAmount: order.amount, txId: "admin", manualBy: admin.id, note: note || "" });
    db.adminLogs.unshift({ id: uid("log"), adminId: admin.id, adminEmail: admin.email, targetId: bid, targetEmail: order.groupName || "", action: `set_${d.billing.tier}`, detail: `Bật tay cho đơn ${order.code}`, at: nowIso() });
    persist();
  },
  async adminListOrders() { ensureAdmin(); needRevenue(); return clone(Object.values(db.orders).sort((a, b) => b.createdAt.localeCompare(a.createdAt))); },
  async adminListPayments() { ensureAdmin(); needRevenue(); return clone(db.payments); },
  async adminListLogs() { ensureAdmin(); const r = demoRole(); if (!r || !(["super", "ops"].includes(r.role) || r.grants.includes("audit"))) throw new Error("Vai trò của bạn không được xem Audit Log"); return clone(db.adminLogs.slice(0, 500)); },

  // ---------- Tính năng trả phí của nhóm học tập ----------
  watchRequirements(pid, cb) { ensurePaid(); return subscribe(() => clone(Object.values(db.requirements[pid] || {}).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))), cb); },
  async addRequirements(pid, list) { ensurePaid(); paidGuard(pid, "pro"); const m = (db.requirements[pid] ||= {}); list.forEach(r => { const id = uid("rq"); m[id] = { status: "todo", note: "", taskId: "", fixTaskId: "", ...clone(r), id, createdAt: nowIso() }; }); persist(); },
  async updateRequirement(pid, rid, patch) { ensurePaid(); paidGuard(pid, "pro"); const r = db.requirements[pid]?.[rid]; if (r) Object.assign(r, clone(patch), { updatedAt: nowIso() }); persist(); },
  async deleteRequirement(pid, rid) { ensurePaid(); paidGuard(pid, "pro"); if (db.requirements[pid]) delete db.requirements[pid][rid]; persist(); },
  watchQuestions(pid, cb) { ensurePaid(); return subscribe(() => clone(Object.values(db.questions[pid] || {})), cb); },
  async addQuestions(pid, list) { ensurePaid(); paidGuard(pid, "plus"); const m = (db.questions[pid] ||= {}); list.forEach(q => { const id = uid("q"); m[id] = { flags: [], ...clone(q), id, createdAt: nowIso() }; }); persist(); },
  async updateQuestion(pid, qid, patch) { ensurePaid(); paidGuard(pid, "plus"); const q = db.questions[pid]?.[qid]; if (q) Object.assign(q, clone(patch)); persist(); },
  async deleteQuestion(pid, qid) { ensurePaid(); paidGuard(pid, "plus"); if (db.questions[pid]) delete db.questions[pid][qid]; persist(); },
  async uploadFile(pid, file, meta, onProgress) {
    const data = await fileToBase64(file);
    const id = uid("file");
    const info = { name: file.name, type: file.type || "application/octet-stream", size: file.size, chunks: 1 };
    await idbPut(`${pid}/${id}`, { ...meta, ...info, data });
    onProgress?.(1, 1);
    return { id, ...info };
  },
  async downloadFile(pid, id) {
    const f = await idbGet(`${pid}/${id}`);
    if (!f) throw new Error("File không còn trên trình duyệt này. Bản demo chỉ giữ file ở máy đã nộp.");
    return { name: f.name, blob: base64ToBlob(f.data, f.type) };
  },
  watchDraft(pid, taskId, cb) { ensurePaid(); return subscribe(() => clone(db.drafts[pid]?.[taskId] || null), cb); },
  watchDrafts(pid, cb) { ensurePaid(); return subscribe(() => clone(db.drafts[pid] || {}), cb); },
  async saveDraft(pid, taskId, patch) { ensurePaid(); /* tài liệu chung: gói Free cũng viết được */ const m = (db.drafts[pid] ||= {}); m[taskId] = { ...(m[taskId] || {}), ...clone(patch), updatedAt: nowIso() }; persist(); },
  watchDocComments(pid, cb) { ensurePaid(); return subscribe(() => clone(Object.values(db.docComments?.[pid] || {}).sort((a, b) => String(a.at).localeCompare(String(b.at)))), cb); },
  async addDocComment(pid, c) { ensurePaid(); const id = uid("dc"); ((db.docComments ||= {})[pid] ||= {})[id] = { ...clone(c), id, at: nowIso() }; persist(); return id; },
  async updateDocComment(pid, id, patch) { ensurePaid(); const c = db.docComments?.[pid]?.[id]; if (!c) throw new Error("Không tìm thấy bình luận"); Object.assign(c, clone(patch)); persist(); },
  async deleteDocComment(pid, id) { ensurePaid(); delete db.docComments?.[pid]?.[id]; persist(); },
  watchDraftVersions(pid, taskId, cb) { ensurePaid(); return subscribe(() => clone(Object.values(db.draftVersions?.[pid] || {}).filter(v => v.taskId === taskId).sort((a, b) => String(b.at).localeCompare(String(a.at)))), cb); },
  async addDraftVersion(pid, v) { ensurePaid(); const id = uid("dv"); ((db.draftVersions ||= {})[pid] ||= {})[id] = { ...clone(v), id, at: nowIso() }; persist(); },
  watchLibrary(pid, cb) { ensurePaid(); return subscribe(() => clone(Object.values(db.library[pid] || {}).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))), cb); },
  async addLibraryDoc(pid, item) { ensurePaid(); paidGuard(pid, "plus"); const id = uid("doc"); (db.library[pid] ||= {})[id] = { ...clone(item), id, createdAt: nowIso() }; persist(); return id; },
  async updateLibraryDoc(pid, id, patch) { ensurePaid(); paidGuard(pid, "plus"); const d = db.library[pid]?.[id]; if (d) Object.assign(d, clone(patch), { updatedAt: nowIso() }); persist(); },
  async deleteLibraryDoc(pid, id) { ensurePaid(); if (db.library[pid]) delete db.library[pid][id]; persist(); },
  watchFacts(pid, cb) { ensurePaid(); return subscribe(() => clone(Object.values(db.facts[pid] || {}).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))), cb); },
  async addFact(pid, item) { ensurePaid(); paidGuard(pid, "pro"); const id = uid("fact"); (db.facts[pid] ||= {})[id] = { taskIds: [], history: [], updates: [], ...clone(item), id, createdAt: nowIso() }; persist(); return id; },
  async updateFact(pid, id, patch) { ensurePaid(); paidGuard(pid, "pro"); const f = db.facts[pid]?.[id]; if (f) Object.assign(f, clone(patch), { updatedAt: nowIso() }); persist(); },
  async deleteFact(pid, id) { ensurePaid(); if (db.facts[pid]) delete db.facts[pid][id]; persist(); },
  watchStudyStats(userId, pid, cb) { ensurePaid(); return subscribe(() => clone(db.studyStats[userId]?.[pid] || {}), cb); },
  async saveStudyStats(userId, pid, stats) { ensurePaid(); (db.studyStats[userId] ||= {})[pid] = clone(stats); persist(); }
};

Object.assign(backend, eduLocal({ db: () => db, persist, subscribe, clone, delay }));

// Giống quy tắc Firestore: chỉ nhóm có gói còn hạn mới ghi được dữ liệu tính năng trả phí
function paidGuard(pid, need) {
  const live = b => b && (b.untilMs || untilMsOf(b.until)) > Date.now();
  const b = db.billing?.[`project_${pid}`];
  const me = db.billing?.[`user_${currentUser()?.id}`]; // Plus cá nhân dùng được ở mọi nhóm
  const ok = (live(b) && (need === "plus" ? ["plus", "pro"] : ["pro"]).includes(b.tier)) || (need === "plus" && live(me) && ["plus", "pro"].includes(me.tier));
  if (!ok) throw new Error(`Tính năng này cần nhóm dùng gói ${need === "plus" ? "Plus" : "Pro"} còn hạn.`);
}
function ensurePaid() { db.requirements ||= {}; db.questions ||= {}; db.studyStats ||= {}; db.billing ||= {}; db.library ||= {}; db.facts ||= {}; db.drafts ||= {}; }

/** Giống firestore.rules: vai trò admin của người đang đăng nhập (demo). */
const traceId = () => `TR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
function demoRole() { const me = currentUser(); const a = me && db.admins?.[me.id]; return a ? { role: a === true ? "super" : roleOf(a), grants: a === true ? [] : a.grants || [] } : null; }
function needRole(roles, msg = "Vai trò của bạn không được thực hiện thao tác này") { const r = demoRole(); if (!r || !roles.includes(r.role)) throw new Error(msg); return r; }
function needRevenue() { const r = demoRole(); if (!r || !(r.role === "super" || (["ops", "analyst"].includes(r.role) && r.grants.includes("revenue")))) throw new Error("Vai trò của bạn không được xem doanh thu / thanh toán"); return r; }
function ensureAdmin() {
  db.admins ||= {}; db.billing ||= {}; db.adminLogs ||= []; db.events ||= []; db.orders ||= {}; db.payments ||= []; db.journey ||= []; db.feedback ||= [];
}
