import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { loadBackend } from "../services/index.js";
import { isAssignedTo, roleOf, isDone, isOverdue, memberName } from "../lib/task.js";
import { setBlockIndex } from "../lib/blocking.js";
import { activeKey, lateHours } from "../lib/metrics.js";
import * as RF from "../lib/rescueFlow.js";
import * as RM from "../lib/rescueMarket.js";
import { evidenceOf } from "../lib/evidence.js";
import { track as jt, setSink, setTrackedUser, installTracker, setPresenceSink } from "../lib/tracker.js";
import { roleOf as adminRoleOf } from "../lib/adminRoles.js";
import { analyzeProject } from "../lib/risk.js";
import { todayStr } from "../lib/date.js";
import { uid, nowIso } from "../lib/utils.js";
import { moveToTrash, restoreFromTrash, removeFromTrash } from "../lib/trash.js";
import { purgeAtOf, DISSOLVE_DAYS } from "../lib/dissolve.js";
import { ANNOUNCE_KINDS } from "../lib/constants.js";
import { forecastProject } from "../lib/forecast.js";
import { isOwnerEmail, OWNER_UIDS } from "../lib/plans.js";
import { myPending, savePending } from "../lib/joinGate.js";
import { navigate } from "../lib/router.js";
import { readMode, writeMode, setGoing, clearGoing, goingTeacher } from "../educator/role.js";

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [backend, setBackend] = useState(null);
  const [backendError, setBackendError] = useState(null);
  const [user, setUser] = useState(undefined); // undefined = đang tải
  const [projects, setProjects] = useState([]);
  const [dissolvedProjects, setDissolvedProjects] = useState([]); // nhóm mình giải tán, còn khôi phục được
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [tasksByProject, setTasksByProject] = useState({});
  const [personal, setPersonal] = useState([]);
  const [toast, setToast] = useState(null);
  const [pending, setPending] = useState(0);
  const [slowSave, setSlowSave] = useState(false);
  const [modal, setModal] = useState(null);
  const taskSubs = useRef({});
  const [joinRequests, setJoinRequests] = useState({}); // { projectId: [yêu cầu chờ duyệt] } – chỉ nhóm mình làm trưởng
  const joinSubs = useRef({});
  const toastTimer = useRef(null);

  // Tải backend (demo hoặc Firebase)
  useEffect(() => {
    loadBackend().then(setBackend).catch(err => setBackendError(err));
  }, []);
  // Admin Control Center: ghi hành trình (khách và người dùng) vào Firestore "journey" – không ghi nội dung riêng tư
  useEffect(() => { if (backend?.logJourney) { if (backend.savePresence) setPresenceSink(d => backend.savePresence(d)); setSink(e => backend.logJourney(e)); installTracker(); } }, [backend]);
  useEffect(() => { setTrackedUser(user?.id || ""); }, [user?.id]);

  useEffect(() => {
    if (!backend) return undefined;
    return backend.onAuth(setUser);
  }, [backend]);

  const notify = useCallback((message, type = "info", retry = null) => {
    setToast({ message, type, retry, key: Date.now() });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), retry ? 9000 : 3200);
  }, []);

  // Theo dõi danh sách nhóm và việc cá nhân của người dùng
  useEffect(() => {
    if (!backend || !user) {
      setProjects([]);
      setDissolvedProjects([]);
      setPersonal([]);
      setProjectsLoaded(false);
      return undefined;
    }
    const onErr = err => console.error(err);
    const u1 = backend.watchProjects(user.id, list => {
      setProjects(list.filter(p => !p.dissolvedAt));
      setDissolvedProjects(list.filter(p => p.dissolvedAt && p.leaderId === user.id));
      setProjectsLoaded(true);
    }, onErr);
    const u2 = backend.watchPersonal(user.id, setPersonal, onErr);
    return () => { u1(); u2(); };
  }, [backend, user?.id]);

  // Quyền quản trị của người đang đăng nhập (gói dịch vụ gắn theo nhóm – xem useGroupPlan)
  const [adminDoc, setAdminDoc] = useState(null); // null = đang kiểm tra
  useEffect(() => {
    if (!backend?.watchAdmin || !user) { setAdminDoc(user === undefined ? null : false); return undefined; }
    setAdminDoc(null);
    return backend.watchAdmin(user.id, d => setAdminDoc(prev => (JSON.stringify(prev) === JSON.stringify(d) ? prev : d)));
  }, [backend, user?.id]);
  // Admin = có admins/{uid}, hoặc là chủ sở hữu ONTA đã xác minh email (khớp với firestore.rules)
  const ownerVerified = Boolean(user && backend?.mode === "firebase" && (OWNER_UIDS.includes(user.id) || (isOwnerEmail(user.email) && user.emailVerified)));
  const isAdmin = ownerVerified ? true : adminDoc === null ? null : Boolean(adminDoc);
  // Vai trò quản trị (đặc tả V4.0): chủ sở hữu luôn là Super Admin; admin cũ chưa có vai trò → Operations
  const adminRole = ownerVerified ? "super" : adminDoc ? adminRoleOf(adminDoc) : null;
  const adminGrants = !ownerVerified && adminDoc && Array.isArray(adminDoc.grants) ? adminDoc.grants : [];

  // Giảng viên: hồ sơ educators/{uid} (undefined = đang kiểm tra, null = không phải giảng viên)
  const [educator, setEducator] = useState(undefined), [eduMode, setMode] = useState("teacher");
  useEffect(() => {
    if (!backend?.watchEducator || !user) { setEducator(undefined); return undefined; }
    if (goingTeacher()) writeMode(user.id, "teacher"); // vừa chọn "Giảng viên" ở màn đăng nhập
    setEducator(undefined); setMode(readMode(user.id));
    // Mạng chậm: không giữ sinh viên ở màn tải quá lâu
    const t = setTimeout(() => setEducator(prev => (prev === undefined ? null : prev)), 8000);
    const off = backend.watchEducator(user.id, d => { clearTimeout(t); if (d) clearGoing(); setEducator(prev => (JSON.stringify(prev) === JSON.stringify(d) ? prev : d)); });
    return () => { clearTimeout(t); off(); };
  }, [backend, user?.id]);
  const setEduMode = useCallback(m => { if (user) writeMode(user.id, m); if (m === "teacher") setGoing("teacher"); else clearGoing(); setMode(m); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Theo dõi công việc của từng nhóm (tự thêm / bỏ khi danh sách nhóm thay đổi)
  useEffect(() => {
    if (!backend) return;
    const ids = new Set(projects.map(p => p.id));
    for (const id of ids) {
      if (!taskSubs.current[id]) {
        taskSubs.current[id] = backend.watchTasks(id,
          list => setTasksByProject(prev => ({ ...prev, [id]: list })),
          () => { /* mất quyền truy cập (bị xoá khỏi nhóm) */ });
      }
    }
    for (const id of Object.keys(taskSubs.current)) {
      if (!ids.has(id)) {
        taskSubs.current[id]();
        delete taskSubs.current[id];
        setTasksByProject(prev => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    }
  }, [backend, projects]);

  useEffect(() => {
    if (!backend?.watchJoinRequests || !user) return;
    const ids = new Set(projects.filter(p => p.leaderId === user.id && !p.dissolvedAt).map(p => p.id));
    for (const id of ids) {
      if (!joinSubs.current[id]) joinSubs.current[id] = backend.watchJoinRequests(id, list => setJoinRequests(prev => ({ ...prev, [id]: list })), () => {});
    }
    for (const id of Object.keys(joinSubs.current)) {
      if (!ids.has(id)) { joinSubs.current[id](); delete joinSubs.current[id]; setJoinRequests(prev => { const n = { ...prev }; delete n[id]; return n; }); }
    }
  }, [backend, projects, user]);
  useEffect(() => () => { Object.values(joinSubs.current).forEach(fn => fn()); joinSubs.current = {}; setJoinRequests({}); }, [user?.id]);

  useEffect(() => () => {
    Object.values(taskSubs.current).forEach(fn => fn());
    taskSubs.current = {};
    setTasksByProject({});
  }, [user?.id]);

  // ---------- Dữ liệu suy ra ----------
  const analysis = useMemo(() => {
    const today = todayStr();
    const out = {};
    for (const p of projects) out[p.id] = analyzeProject(p, tasksByProject[p.id] || [], today);
    return out;
  }, [projects, tasksByProject]);

  /** Dự báo về đích + điểm nguy cơ cho từng nhóm (xem lib/forecast.js). */
  const forecasts = useMemo(() => {
    const today = todayStr();
    const out = {};
    for (const p of projects) out[p.id] = forecastProject(p, tasksByProject[p.id] || [], today);
    return out;
  }, [projects, tasksByProject]);

  // Chỉ số "bị chặn bởi đầu vào" dùng chung mọi màn hình (tính lại mỗi khi danh sách việc thay đổi)
  useMemo(() => setBlockIndex(tasksByProject), [tasksByProject]);

  /** Tất cả việc của tôi: việc được giao trong các nhóm + việc cá nhân. */
  const myTasks = useMemo(() => {
    if (!user) return [];
    const group = projects.flatMap(p => {
      if (roleOf(p, user.id) === "teacher") return [];
      return (tasksByProject[p.id] || [])
        .filter(t => isAssignedTo(t, user.id))
        .map(t => ({ ...t, kind: "group", projectName: p.name, assigneeName: memberName(p, t.assigneeId) }));
    });
    const mine = personal.map(item => ({
      id: item.id,
      kind: "personal",
      title: item.title,
      dueDate: item.dueDate,
      hours: item.hours,
      type: item.type,
      level: item.level,
      status: item.done ? "approved" : "todo",
      projectName: "Cá nhân",
      priority: item.level === "Khó" ? "high" : item.level === "Dễ" ? "low" : "medium"
    }));
    return [...group, ...mine].sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""));
  }, [user, projects, tasksByProject, personal]);

  /** Đề tài / tài liệu / thông báo từ giảng viên & nhóm trưởng, gộp từ mọi nhóm. Bài ghim lên đầu. */
  const announcements = useMemo(() => projects
    .flatMap(p => (p.announcements || []).map(a => ({ ...a, projectId: p.id, projectName: p.name, course: p.course })))
    .sort((a, b) => (Number(!!b.pinned) - Number(!!a.pinned)) || (a.at < b.at ? 1 : -1)), [projects]);

  const role = useCallback(project => (user ? roleOf(project, user.id) : null), [user]);

  // ---------- Thao tác ----------
  // Mọi thao tác ghi đều qua đây: báo đang lưu, mạng chậm, lỗi kèm nút Thử lại.
  // Firestore không báo lỗi khi mất mạng mà treo chờ, nên kiểm tra mạng trước khi ghi.
  const run = useCallback(async (fn, success) => {
    const attempt = () => run(fn, success).catch(() => {});
    if (navigator.onLine === false) {
      const err = new Error("Bạn đang mất mạng nên chưa lưu được. Nội dung đang nhập vẫn được giữ.");
      notify(err.message, "error", attempt);
      throw err;
    }
    setPending(n => n + 1);
    const slow = setTimeout(() => setSlowSave(true), 6000);
    try {
      const result = await fn();
      if (success) notify(success, "success");
      return result;
    } catch (err) {
      notify(err?.message || "Đã có lỗi xảy ra.", "error", attempt);
      jt("fs_error", { err: String(err?.code || err?.name || "error").slice(0, 60) });
      throw err;
    } finally {
      clearTimeout(slow);
      setSlowSave(false);
      setPending(n => n - 1);
    }
  }, [notify]);

  // Đo lường theo nhóm: ghi loại hành động + mã nhóm + thời điểm, lỗi ghi không ảnh hưởng thao tác chính
  const track = useCallback((pid, type, extra = {}) => {
    if (!backend?.logEvent || !user || !pid) return;
    backend.logEvent({ type, pid, uid: user.id, at: nowIso(), ...extra }).catch(() => {});
  }, [backend, user]);
  const activeSeen = useRef(new Set());
  const tasksRef = useRef(tasksByProject);
  tasksRef.current = tasksByProject;
  const markActive = useCallback(pid => {
    if (!user || !pid) return;
    const key = activeKey(pid, user.id);
    if (activeSeen.current.has(key)) return;
    activeSeen.current.add(key);
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, "1"); } catch { /* không có bộ nhớ trình duyệt: vẫn ghi */ }
    track(pid, "active");
  }, [user, track]);
  // Nhóm trưởng xử lý việc đã trễ hạn (đổi hạn, đổi người, nhắc, bàn giao cứu bài)
  const trackLate = useCallback((project, task) => {
    if (!user || project.leaderId !== user.id || !isOverdue(task)) return;
    track(project.id, "late_handled", { tid: task.id, lateH: lateHours(task.dueDate) });
  }, [user, track]);

  const log = useCallback((projectId, text) => {
    if (backend && user) backend.logActivity(projectId, user, text);
    markActive(projectId);
  }, [backend, user, markActive]);

  const actions = useMemo(() => {
    if (!backend) return {};
    // ONTA Connect: báo máy chủ có sự kiện; máy chủ tự đọc việc, kiểm tra điều kiện, chống trùng rồi mới gửi thông báo đẩy
    const ping = (type, pid, tid) => { if (backend.pushPing && pid && tid) backend.pushPing(type, pid, tid); };
    // Rescue 2.0: việc đã có tiến độ chỉ đổi người khi người nhận đồng ý → đổi người = gửi đề xuất bàn giao
    const needsConsent = (task, patch) => patch.assigneeId !== undefined && patch.assigneeId !== task.assigneeId
      && task.assigneeId && task.assigneeId !== "all" && patch.assigneeId && patch.assigneeId !== "all" && task.status !== "approved"
      && (["doing", "help", "changes", "submitted"].includes(task.status) || (task.handoffs || []).length > 0 || (task.checkins || []).length > 0);
    const proposeInstead = async (project, task, to) => {
      const patch = RF.proposeHandover(task, to, "Đề xuất từ Cứu tiến độ", user.id, nowIso());
      await run(() => backend.updateTask(project.id, task.id, patch), `Đã gửi đề xuất cho ${memberName(project, to)} – đổi người khi họ đồng ý`);
      log(project.id, `đề xuất ${memberName(project, to)} tiếp nhận "${task.title}"`);
      trackLate(project, task);
      ping("handover_offer", project.id, task.id);
    };
    // Minh chứng tại một thời điểm (đọc bản nháp một lần): số chữ, số lần nộp, số nguồn, kết luận
    const evidenceSnap = (project, task) => new Promise(resolve => {
      let done = false, unsub = null;
      const finish = d => { if (done) return; done = true; try { unsub?.(); } catch { /* bỏ qua */ } const ev = evidenceOf(task, d, todayStr()); resolve({ words: ev.exec.words, submissions: ev.exec.submissions, sources: ev.exec.sources, label: ev.label, at: nowIso() }); };
      try { unsub = backend.watchDraft ? backend.watchDraft(project.id, task.id, d => finish(d), () => finish(null)) : null; } catch { finish(null); }
      if (!backend.watchDraft) finish(null);
      setTimeout(() => finish(null), 2500);
    });
    const api = {
      // Xác thực
      signIn: async (email, pw) => { try { const r = await run(() => backend.signIn(email, pw)); jt("login_ok"); return r; } catch (e) { jt("login_fail", { err: String(e?.code || "error").slice(0, 60) }); throw e; } },
      signUp: async (name, email, pw) => { try { const r = await run(() => backend.signUp(name, email, pw), "Đã tạo tài khoản. Chào mừng bạn đến ONTA!"); jt("signup_ok"); return r; } catch (e) { jt("signup_fail", { err: String(e?.code || "error").slice(0, 60) }); throw e; } },
      signInDemo: id => run(() => backend.signInDemo(id)),
      signOut: () => run(() => backend.signOut()),
      resetPassword: email => run(() => backend.resetPassword(email), "Đã gửi email đặt lại mật khẩu."),
      resetDemo: () => run(() => backend.resetDemo(), "Đã khôi phục dữ liệu mẫu."),

      // Nhóm
      createProject: async (input, drafts) => {
        let id;
        try { id = await run(() => backend.createProject(user, input, drafts), "Đã tạo nhóm mới"); } catch (e) { jt("group_fail", { meta: "create", err: String(e?.code || "error").slice(0, 60) }); throw e; }
        track(id, "group_created");
        jt("group_create", { space: "education" });
        return id;
      },
      markActive,
      // Đo phễu: mở nhiệm vụ (mỗi người, mỗi việc, mỗi ngày ghi một lần)
      markOpened: (project, task) => {
        if (!project || !task || roleOf(project, user.id) === "teacher") return;
        const k = `onta_open_${task.id}_${user.id}_${todayStr()}`;
        try { if (localStorage.getItem(k)) return; localStorage.setItem(k, "1"); } catch { /* vẫn ghi */ }
        track(project.id, "task_opened", { tid: task.id });
        markActive(project.id);
      },
      updateProject: async (project, patch, logText, success = "Đã lưu thay đổi") => {
        await run(() => backend.updateProject(project.id, patch), success);
        if (logText) log(project.id, logText);
      },
      deleteProject: project => run(() => backend.deleteProject(project.id), `Đã xoá hẳn nhóm "${project.name}"`),
      // Email báo thành viên chỉ gửi trên bản thật; gửi lỗi thì nhóm vẫn được giải tán / khôi phục
      dissolveProject: async project => {
        await run(() => backend.dissolveProject(project.id, user.id, purgeAtOf()));
        log(project.id, "đã giải tán nhóm");
        let mailed = "";
        if (backend.mode === "firebase") {
          try { const r = await backend.callNudgeServer("group", { projectId: project.id, action: "dissolved" }); mailed = `, đã email báo ${r.sent} thành viên`; }
          catch { mailed = ", chưa gửi được email báo thành viên"; }
        }
        notify(`Đã giải tán "${project.name}"${mailed}. Khôi phục được trong ${DISSOLVE_DAYS} ngày.`, "success");
      },
      restoreProject: async project => {
        await run(() => backend.restoreProject(project.id), `Đã khôi phục "${project.name}"`);
        log(project.id, "đã khôi phục nhóm");
        if (backend.mode === "firebase") backend.callNudgeServer("group", { projectId: project.id, action: "restored" }).catch(() => {});
      },
      joinByCode: async (code, part = "") => {
        let res;
        try { res = await run(() => backend.joinByCode(user, code, part)); } catch (e) { jt("group_fail", { meta: "join", err: String(e?.code || e?.message || "error").slice(0, 60) }); throw e; }
        if (res.pending) {
          jt("group_join_request", { space: "education" });
          backend.pushJoinRequest?.(res.projectId); // báo nhóm trưởng ngay để duyệt sớm
          savePending(user.id, [...myPending(user.id).filter(x => x.projectId !== res.projectId), { projectId: res.projectId, code: res.code, at: nowIso() }]);
          notify("Đã gửi yêu cầu vào nhóm. Khi nhóm trưởng đồng ý, nhóm sẽ tự hiện trong danh sách của bạn.", "success");
          return res;
        }
        jt("group_join", { space: "education" });
        if (!part) notify(`Đã tham gia "${res.name}" với vai trò ${res.role === "teacher" ? "Giảng viên" : "Thành viên"}`, "success");
        log(res.projectId, res.role === "teacher" ? "đã tham gia với vai trò giảng viên" : "đã tham gia nhóm");
        if (res.role !== "teacher") track(res.projectId, "member_joined");
        return res;
      },
      approveJoin: async (project, req) => {
        await run(() => backend.approveJoin(project.id, req), `Đã cho ${req.name} vào nhóm`);
        log(project.id, `đã duyệt ${req.name} vào nhóm${req.role === "teacher" ? " (giảng viên)" : ""}`);
        if (req.role !== "teacher") track(project.id, "member_joined");
        // Người xin vào đã chọn sẵn phần trên link mời → phần còn trống thì giao luôn (đúng lựa chọn của họ)
        const t = req.part && (tasksRef.current[project.id] || []).find(x => x.id === req.part);
        if (t && !t.assigneeId && !t.final) {
          const at = nowIso();
          await run(() => backend.updateTask(project.id, t.id, { assigneeId: req.uid, claimedBy: req.uid, claimedAt: at, ack: { state: "ok", by: req.uid, at, via: "claim" } })).catch(() => {});
          log(project.id, `giao "${t.title}" cho ${req.name} (phần bạn ấy chọn khi xin vào nhóm)`);
          ping("assigned", project.id, t.id);
        }
      },
      // Mission Card: thành viên tự nhận phần còn trống
      claimPart: async (project, task) => {
        await run(() => backend.claimTask(project.id, task.id, user), `Bạn đã nhận "${task.title}"`);
        jt("part_claim", { space: "education" });
        log(project.id, `đã nhận phần "${task.title}"`);
        // Mốc chung: phần cuối cùng vừa có người nhận → ghi vào lịch sử nhóm cho cả nhóm thấy
        const rest = (tasksRef.current[project.id] || []).filter(t => t.id !== task.id && !t.final && !t.deferred && t.assigneeId !== "all");
        if (rest.length && rest.every(t => t.assigneeId)) log(project.id, `🤝 cả nhóm đã nhận đủ ${rest.length + 1} phần`);
        ping("claimed", project.id, task.id);
      },
      // One-tap check-in: xác nhận việc được giao (Đã nhận / Cần hỗ trợ) – nhóm trưởng thấy ai đã xác nhận
      ackTask: async (project, task, state, note = "") => {
        const at = nowIso();
        const patch = { ack: { state, by: user.id, at, ...(note ? { note: String(note).slice(0, 300) } : {}) }, lastUpdateAt: at };
        if (state === "help") Object.assign(patch, { status: "help", helpNote: String(note || "Cần hỗ trợ để bắt đầu").slice(0, 300) });
        await run(() => backend.updateTask(project.id, task.id, patch), state === "help" ? "Đã báo nhóm trưởng bạn cần hỗ trợ" : "Đã xác nhận nhận việc");
        jt("task_ack", { space: "education", meta: state });
        log(project.id, state === "help" ? `cần hỗ trợ để làm "${task.title}"${note ? `: ${note}` : ""}` : `đã xác nhận nhận "${task.title}"`);
        if (state === "help") ping("rescue", project.id, task.id);
      },
      // "Không thể nhận": trả phần về chỗ trống kèm lý do → nhóm trưởng được báo, phần hiện lại trên link mời
      returnTask: async (project, task, reason) => {
        const at = nowIso();
        const returns = [...(task.returns || []), { by: user.id, at, reason: String(reason || "").slice(0, 200) }];
        await run(() => backend.updateTask(project.id, task.id, { assigneeId: "", claimedBy: "", claimedAt: "", ack: null, returns, status: "todo", lastUpdateAt: at }), "Đã trả lại – nhóm trưởng sẽ điều phối");
        jt("task_ack", { space: "education", meta: "cant" });
        log(project.id, `không nhận được "${task.title}"${reason ? `: ${reason}` : ""}`);
        ping("returned", project.id, task.id);
      },
      rejectJoin: async (project, req) => {
        await run(() => backend.rejectJoin(project.id, req.uid), `Đã từ chối ${req.name}`);
        log(project.id, `đã từ chối yêu cầu vào nhóm của ${req.name}`);
      },
      setJoinGuard: async (project, patch) => {
        const text = "joinMode" in patch ? (patch.joinMode === "open" ? "đã cho phép có mã là vào ngay" : "đã bật duyệt người vào nhóm")
          : patch.locked ? "đã khoá nhóm, không nhận thêm thành viên" : "đã mở khoá nhóm";
        await run(() => backend.updateProject(project.id, patch), "Đã lưu cài đặt bảo vệ nhóm");
        log(project.id, text);
      },
      cancelJoinRequest: async projectId => {
        await run(() => backend.cancelJoinRequest(user, projectId), "Đã huỷ yêu cầu");
        savePending(user.id, myPending(user.id).filter(x => x.projectId !== projectId));
      },
      regenerateCode: (project, kind) => run(() => backend.regenerateCode(project.id, kind), "Đã tạo mã mới, mã cũ không còn dùng được"),
      removeMember: async (project, memberId) => {
        const name = memberName(project, memberId);
        await run(() => backend.removeMember(project.id, memberId), `Đã xoá ${name} khỏi nhóm`);
        log(project.id, `đã xoá ${name} khỏi nhóm`);
      },
      leaveProject: async project => {
        log(project.id, "đã rời nhóm");
        await run(() => backend.removeMember(project.id, user.id), `Đã rời "${project.name}"`);
      },
      transferLeader: async (project, memberId) => {
        await run(() => backend.transferLeader(project.id, memberId), "Đã chuyển quyền nhóm trưởng");
        log(project.id, `đã chuyển quyền nhóm trưởng cho ${memberName(project, memberId)}`);
      },

      logActivity: (project, text) => log(project.id, text),

      // Công việc
      createTask: async (project, task) => {
        const id = await run(() => backend.createTask(project.id, { ...task, createdBy: user.id, ...(task.assigneeId ? { assignedAt: nowIso() } : {}) }), task.assigneeId ? "Đã giao việc" : "Đã thêm phần – thành viên tự nhận qua link mời");
        jt("task_create", { space: "education" });
        log(project.id, `đã giao "${task.title}" cho ${memberName(project, task.assigneeId)}`);
        track(project.id, "task_assigned", { tid: id });
        ping("assigned", project.id, id);
        return id;
      },
      updateTask: async (project, task, patch, logText, success = "Đã cập nhật công việc") => {
        if (needsConsent(task, patch)) {
          const { assigneeId, status, ...rest } = patch;
          if (Object.keys(rest).length) await run(() => backend.updateTask(project.id, task.id, rest));
          return proposeInstead(project, task, assigneeId);
        }
        // Đổi người làm → người mới phải xác nhận lại (One-tap check-in)
        if (patch.assigneeId !== undefined && patch.assigneeId !== task.assigneeId && !patch.ack) patch = { ...patch, ack: null, assignedAt: nowIso(), ...(patch.assigneeId !== task.claimedBy ? { claimedBy: "", claimedAt: "" } : {}) };
        // Người làm tự cập nhật → ghi nhận "có động tĩnh" để không bị tính là im lặng
        const own = isAssignedTo(task, user.id) && roleOf(project, user.id) !== "teacher";
        await run(() => backend.updateTask(project.id, task.id, own ? { ...patch, lastUpdateAt: nowIso() } : patch), success);
        if (logText) log(project.id, logText);
        if ((patch.dueDate && patch.dueDate !== task.dueDate) || (patch.assigneeId && patch.assigneeId !== task.assigneeId)) trackLate(project, task);
        if (patch.assigneeId && patch.assigneeId !== task.assigneeId) ping("assigned", project.id, task.id);
      },
      checkIn: async (project, task, { pct, eta, note }) => {
        const checkins = [...(task.checkins || []), { id: uid("c"), by: user.id, at: nowIso(), pct: Number(pct), eta: eta || "", note: note || "" }];
        const patch = { checkins, lastUpdateAt: nowIso(), ...(task.status === "todo" && Number(pct) > 0 ? { status: "doing" } : {}) };
        await run(() => backend.updateTask(project.id, task.id, patch), "Đã cập nhật tiến độ – cảm ơn bạn!");
        log(project.id, `cập nhật "${task.title}": ${pct}%${eta ? `, dự kiến xong ${eta.split("-").reverse().slice(0, 2).join("/")}` : ""}`);
      },
      extendReply: (project, task, hours = 24) => {
        const list = [...(task.nudges || [])];
        if (!list.length) return null;
        list[list.length - 1] = { ...list[list.length - 1], replyBy: new Date(Date.now() + hours * 3600000).toISOString() };
        log(project.id, `gia hạn phản hồi cho ${memberName(project, task.assigneeId)} về "${task.title}" thêm ${hours} giờ`);
        return run(() => backend.updateTask(project.id, task.id, { nudges: list }), `Đã gia hạn phản hồi thêm ${hours} giờ`);
      },
      setChecklist: (project, task, checklist) => run(() => backend.updateTask(project.id, task.id, {
        checklist, ...(isAssignedTo(task, user.id) ? { lastUpdateAt: nowIso() } : {})
      })),
      recordNudge: async (project, task, level, { msg = "", channel = "app", replyHours = 24 } = {}, success) => {
        // Phản hồi #4: mỗi yêu cầu cập nhật có hạn phản hồi; hết hạn → "Chưa phản hồi yêu cầu cập nhật" (không kết luận bỏ việc)
        const nudges = [...(task.nudges || []), { id: uid("n"), by: user.id, byName: user.name, at: nowIso(), level, msg, channel, replyBy: new Date(Date.now() + replyHours * 3600000).toISOString() }];
        await run(() => backend.updateTask(project.id, task.id, { nudges }), success);
        log(project.id, `đã nhắc ${memberName(project, task.assigneeId)} (mức ${level}) về "${task.title}"`);
        trackLate(project, task);
      },
      applyRescuePlan: async (project, steps) => {
        const ids = {};
        await run(async () => {
          for (const s of steps) {
            for (const op of s.ops || []) {
              if (op.kind === "create") { ids[op.tempId] = await backend.createTask(project.id, op.task); continue; }
              const cur = (tasksRef.current[project.id] || []).find(t => t.id === op.taskId);
              if (cur && needsConsent(cur, op.patch)) {
                const { assigneeId, status, ...rest } = op.patch;
                await backend.updateTask(project.id, op.taskId, { ...rest, ...RF.proposeHandover(cur, assigneeId, "Đề xuất từ kế hoạch cứu tiến độ", user.id, nowIso()) });
              } else await backend.updateTask(project.id, ids[op.taskId] || op.taskId, op.patch);
            }
          }
        }, `Đã áp dụng kế hoạch cứu (${steps.length} bước)`);
        log(project.id, `đã áp dụng kế hoạch cứu tiến độ: ${steps.map(s => s.title).join("; ")}`);
        const list = tasksRef.current[project.id] || [];
        new Set(steps.flatMap(s => (s.ops || []).filter(o => o.kind !== "create").map(o => o.taskId))).forEach(tid => { const t = list.find(x => x.id === tid); if (t) trackLate(project, t); });
      },
      deleteTask: async (project, task) => {
        await run(() => backend.deleteTask(project.id, task.id), "Đã xoá công việc");
        log(project.id, `đã xoá "${task.title}"`);
      },
      submitHandoff: async (project, task, { url, note, draft = false, desk = false, file = null, snapshot = null }) => {
        const nowS = nowIso();
        // snapshot: bản chụp nội dung phần bài trong tài liệu chung lúc gửi duyệt – người khác sửa tiếp cũng không đổi bản này
        const handoffs = [...(task.handoffs || []), { id: uid("h"), url: url || "", note: note || "", by: user.id, at: nowIso(), ...(draft || desk ? { draft: true } : {}), ...(file ? { file } : {}), ...(snapshot ? { snapshot } : {}) }];
        // Nộp bài: vấn đề Rescue đang mở coi như đã xử lý (việc vẫn chờ duyệt, không tự hoàn thành)
        // Rescue 3.0: nộp bài khi hồ sơ đang mở → "Chờ duyệt minh chứng", KHÔNG đóng hồ sơ
        const fixRescue = !draft && task.rescue?.state && task.rescue.state !== "resolved"
          ? RF.submitForVerify(task, user.id, nowS, await evidenceSnap(project, { ...task, handoffs, status: "submitted" })) : null;
        await run(() => backend.updateTask(project.id, task.id, { handoffs, status: "submitted", lastUpdateAt: nowS, ...(fixRescue || {}) }), `Đã nộp. Đang chờ ${memberName(project, project.leaderId)} duyệt.`);
        log(project.id, `đã bàn giao "${task.title}"`);
        if (!draft) { track(project.id, "handoff", { tid: task.id }); ping("submitted", project.id, task.id); }
      },
      trashMaterial: async (project, material) => {
        const patch = moveToTrash(project, material.id, user.id);
        if (!patch) return;
        await run(() => backend.updateProject(project.id, patch), "Đã chuyển vào thùng rác, khôi phục được trong 30 ngày");
        log(project.id, `đã xoá tài liệu "${material.name}"`);
      },
      restoreMaterial: async (project, item) => {
        const patch = restoreFromTrash(project, item.id);
        if (!patch) return;
        await run(() => backend.updateProject(project.id, patch), "Đã khôi phục tài liệu");
        log(project.id, `đã khôi phục tài liệu "${item.name}"`);
      },
      deleteTrashItem: async (project, item) => {
        await run(() => backend.updateProject(project.id, removeFromTrash(project, item.id)), "Đã xoá hẳn tài liệu");
      },
      // ---------- Rescue 2.0: mọi bước lưu vào task.rescue, có nhật ký; không tự đổi người / deadline ----------
      rescue: async (project, task, kind, ...args) => {
        const now = nowIso();
        // Hồ sơ mới: cấp mã R-### và chụp minh chứng "trước khi cứu"
        const meta = ["open", "cause", "propose", "support"].includes(kind) && (!task.rescue?.caseNo || task.rescue.state === "resolved")
          ? { caseNo: RF.nextCaseNo(tasksRef.current[project.id] || []), before: await evidenceSnap(project, task) } : {};
        const fn = {
          open: () => RF.openRescue(task, user.id, now, meta),
          cause: (id, data) => RF.setCause(task, id, data, user.id, now, meta),
          askPeer: (to, note) => RF.askPeer(task, to, note, user.id, now),
          answerPeer: (accept, note) => RF.answerPeer(task, user.id, accept, note, now),
          close: reason => RF.closeRescue(task, reason, user.id, now),
          // Hỗ trợ (kể cả nhóm trưởng chủ động từ Rescue Mission khi chưa có hồ sơ); helperId: người được phân công hỗ trợ
          support: (note, helperId) => {
            const base = !task.rescue?.state || task.rescue.state === "resolved" ? { ...task, ...RF.openRescue({ ...task, rescue: null }, user.id, now, meta) } : task;
            const out = RF.giveSupport(base, note, user.id, now);
            if (helperId) out.rescue = { ...out.rescue, helpers: [...new Set([...(out.rescue.helpers || []), helperId])] };
            return out;
          },
          assist: data => RF.saveAssist(task, data, user.id, now),
          newDate: date => RF.approveNewDate(task, date, user.id, now),
          propose: (to, note) => RF.proposeHandover(task, to, note, user.id, now),
          accept: () => RF.acceptHandover(task, user.id, now),
          decline: reason => RF.declineHandover(task, reason, user.id, now),
          resolve: text => RF.resolveRescue(task, user.id, now, text),
          cancel: () => RF.cancelProposal(task, user.id, now)
        }[kind];
        let patch;
        try { patch = fn(...args); } catch (e) { notify(e.message, "error"); throw e; }
        // Hồ sơ mở bằng bàn giao trực tiếp cũng có mã và minh chứng "trước khi cứu"
        if (patch?.rescue && meta.caseNo && !patch.rescue.caseNo) patch = { ...patch, rescue: { ...patch.rescue, caseNo: meta.caseNo, before: patch.rescue.before || meta.before } };
        if (!patch) return;
        const ok = { open: null, cause: "Đã cập nhật nguyên nhân", support: "Đã gửi hỗ trợ", newDate: "Đã đổi hạn", propose: "Đã gửi đề xuất bàn giao, chờ người nhận xác nhận", accept: "Bạn đã nhận phần việc này", decline: "Đã từ chối, nhóm trưởng sẽ điều phối lại", resolve: "Đã xác nhận giải quyết", cancel: "Đã huỷ đề xuất", askPeer: "Đã gửi lời nhờ – chờ bạn ấy nhận", assist: "Đã lưu kế hoạch vào hồ sơ", answerPeer: args[0] ? "Bạn đã nhận hỗ trợ" : "Đã báo lại", close: "Đã đóng hồ sơ" }[kind];
        await run(() => backend.updateTask(project.id, task.id, patch), ok);
        if (["support", "newDate", "propose", "askPeer", "close"].includes(kind)) jt("rescue_option", { meta: kind });
        const name = id => memberName(project, id);
        const text = {
          open: `mở Rescue cho "${task.title}"`,
          cause: `báo nguyên nhân "${RF.causeOf(args[0])?.label}" cho "${task.title}"`,
          support: `hỗ trợ "${task.title}"`,
          newDate: `đổi hạn "${task.title}" sang ${args[0]}`,
          propose: `đề xuất ${name(args[0])} tiếp nhận "${task.title}"`,
          accept: `đã nhận bàn giao "${task.title}" từ ${name(task.assigneeId)}`,
          decline: `từ chối tiếp nhận "${task.title}"`,
          resolve: `xác nhận đã giải quyết vấn đề của "${task.title}"`,
          cancel: `huỷ đề xuất tiếp nhận "${task.title}"`,
          askPeer: `nhờ ${name(args[0])} hỗ trợ "${task.title}"`,
          assist: `lưu kế hoạch làm tiếp cho "${task.title}"`,
          answerPeer: args[0] ? `nhận hỗ trợ "${task.title}"` : `chưa nhận hỗ trợ "${task.title}"`,
          close: `đóng hồ sơ cứu "${task.title}": ${args[0] || ""}`
        }[kind];
        log(project.id, text);
        const ev = { open: "rescue_opened", cause: !task.rescue?.cause ? "rescue_opened" : null, support: "rescue_supported", answerPeer: args[0] ? "rescue_supported" : null, accept: "handover_accepted", newDate: "late_handled", propose: "late_handled" }[kind];
        if (ev === "late_handled") trackLate(project, task);
        else if (ev) track(project.id, ev, { tid: task.id });
        if (kind === "open" || kind === "cause") ping("rescue", project.id, task.id);
        if (kind === "propose") ping("handover_offer", project.id, task.id);
        // Đóng hồ sơ khi đang giữ tiền thưởng đấu thầu: giải phóng tiền về quỹ
        if (kind === "close" && RM.fundOf(project).holds[task.id]) await run(() => backend.updateProject(project.id, { fund: RM.releaseReward(RM.fundOf(project), task.id, task.title, user.id, now) }));
      },
      // ---------- Rescue Market (V4): đấu thầu cứu tiến độ bằng quỹ nhóm ----------
      // Quỹ: project.fund (chỉ nhóm trưởng ghi). Phiên thầu: task.rescue.market (thành viên ghi được để đăng ký).
      market: async (project, task, kind, ...args) => {
        const now = nowIso();
        const fund = RM.fundOf(project);
        const name = id => memberName(project, id);
        const saveFund = f => backend.updateProject(project.id, { fund: f });
        // Lỗi quy tắc (quỹ không đủ, chưa chọn nguyên nhân…) báo ngay; lỗi lưu đã được run báo
        const pure = fn => { try { return fn(); } catch (e) { notify(e.message, "error"); throw e; } };
        if (kind === "fund") {
          const f = pure(() => RM.setupFund(fund, args[0], user.id, now));
          await run(() => saveFund(f), "Đã cập nhật quỹ nhóm");
          return log(project.id, "cập nhật quỹ cứu tiến độ");
        }
        if (kind === "open") {
          const meta = !task.rescue?.caseNo || task.rescue.state === "resolved" ? { caseNo: RF.nextCaseNo(tasksRef.current[project.id] || []), before: await evidenceSnap(project, task) } : {};
          const patch = pure(() => RM.openMarket(task, args[0], user.id, now, meta));
          const f = pure(() => RM.holdReward(fund, task.id, RM.REWARDS[0], task.title, user.id, now));
          await run(async () => { await saveFund(f); await backend.updateTask(project.id, task.id, patch); }, `Đã mở đấu thầu ${RM.money(RM.REWARDS[0])}`);
          track(project.id, "rescue_opened", { tid: task.id });
          ping("rescue", project.id, task.id);
          return log(project.id, `mở đấu thầu cứu "${task.title}"`);
        }
        if (kind === "bid" || kind === "decline") {
          const patch = pure(() => (kind === "bid" ? RM.placeBid(task, user.id, now) : RM.declineBid(task, user.id)));
          if (!patch) return;
          await run(() => backend.updateTask(project.id, task.id, patch), kind === "bid" ? "Đã đăng ký – chờ nhóm trưởng chọn" : "Đã báo bận, không ảnh hưởng uy tín");
          if (kind === "bid") log(project.id, `đăng ký nhận cứu "${task.title}"`);
          return;
        }
        if (kind === "raise") {
          const old = RM.marketOf(task).reward;
          const patch = pure(() => RM.raiseReward(task, RM.fundAvailable(fund), user.id, now));
          const m = patch.rescue.market;
          const closed = m.status === "closed";
          const f = closed ? RM.releaseReward(fund, task.id, task.title, user.id, now) : pure(() => RM.holdReward(fund, task.id, m.reward, task.title, user.id, now));
          await run(async () => { await saveFund(f); await backend.updateTask(project.id, task.id, patch); }, closed ? "Đã đóng phiên và giải phóng tiền thưởng" : `Đã tăng thưởng lên ${RM.money(m.reward)}`);
          return log(project.id, closed ? `đóng phiên đấu thầu "${task.title}" (không có người nhận)` : `tăng thưởng cứu "${task.title}" từ ${RM.money(old)} lên ${RM.money(m.reward)}`);
        }
        if (kind === "pick") {
          const patch = pure(() => RM.pickWinner(task, args[0], user.id, now));
          await run(() => backend.updateTask(project.id, task.id, patch), `Đã bàn giao cho ${name(args[0])} và khoá khoản thưởng`);
          track(project.id, "handover_accepted", { tid: task.id });
          ping("assigned", project.id, task.id);
          return log(project.id, `chọn ${name(args[0])} cứu "${task.title}" qua đấu thầu`);
        }
        if (kind === "pay") {
          const m = RM.marketOf(task);
          const patch = pure(() => RM.markPaid(task, user.id, now));
          const f = pure(() => RM.payReward(fund, task.id, m.winner, task.title, m.fault ? m.owner : "", user.id, now));
          await run(async () => { await saveFund(f); await backend.updateTask(project.id, task.id, patch); }, "Đã ghi nhận chi thưởng");
          return log(project.id, `xác nhận đã chi thưởng ${RM.money(m.reward)} cho ${name(m.winner)}`);
        }
        if (kind === "suggest") {
          const rescue = { ...task.rescue, log: [...(task.rescue?.log || []), { by: user.id, at: now, state: task.rescue?.state, text: `Đề xuất phương án: ${args[0]}` }] };
          await run(() => backend.updateTask(project.id, task.id, { rescue }), "Đã ghi nhận đề xuất – cần cả nhóm thống nhất");
          return log(project.id, `đề xuất "${args[0]}" cho "${task.title}"`);
        }
      },
      // ---------- Tài liệu chung (Free): nhóm trưởng tạo từ đề tài, mỗi phần là một việc ----------
      setupDoc: async (project, { title, template, rows, linkTaskIds = [] }) => {
        const clean = rows.filter(r => r.title.trim());
        if (!title.trim()) throw new Error("Nhập đề tài");
        if (!clean.length && !linkTaskIds.length) throw new Error("Cần ít nhất một phần");
        const sections = [];
        await run(async () => {
          for (const r of clean) {
            const id = await backend.createTask(project.id, {
              title: r.title.trim(), assigneeId: r.assigneeId || project.leaderId, dueDate: r.dueDate || project.deadline || "", checkpointDate: "",
              priority: "medium", hours: 4, dependsOn: [], docSection: true,
              expectedOutput: `Viết phần “${r.title.trim()}” trong tài liệu chung`, description: `Phần của tài liệu chung “${title.trim()}”. Mở “Phần bài của tôi” để viết, xong bấm “Gửi duyệt phần này”.`
            });
            sections.push({ id: uid("s"), taskId: id, title: r.title.trim() });
            track(project.id, "task_assigned", { tid: id });
          }
          for (const tid of linkTaskIds) {
            const t = (tasksRef.current[project.id] || []).find(x => x.id === tid);
            if (t) sections.push({ id: uid("s"), taskId: t.id, title: t.title });
          }
          await backend.updateProject(project.id, { doc: { title: title.trim(), template, sections, roles: {}, createdAt: nowIso(), by: user.id } });
        }, "Đã tạo tài liệu chung và giao việc cho từng phần");
        log(project.id, `đã tạo tài liệu chung "${title.trim()}" với ${sections.length} phần`);
      },
      addDocSection: async (project, { title, assigneeId, dueDate }) => {
        if (!title.trim()) throw new Error("Nhập tên phần");
        const id = await run(() => backend.createTask(project.id, { title: title.trim(), assigneeId: assigneeId || project.leaderId, dueDate: dueDate || project.deadline || "", checkpointDate: "", priority: "medium", hours: 4, dependsOn: [], docSection: true, expectedOutput: `Viết phần “${title.trim()}” trong tài liệu chung`, description: "" }));
        await run(() => backend.updateProject(project.id, { doc: { ...project.doc, sections: [...(project.doc?.sections || []), { id: uid("s"), taskId: id, title: title.trim() }] } }), "Đã thêm phần và giao việc");
        log(project.id, `đã thêm phần "${title.trim()}" vào tài liệu chung`);
        track(project.id, "task_assigned", { tid: id });
      },
      renameDoc: (project, title) => run(() => backend.updateProject(project.id, { doc: { ...project.doc, title } }), "Đã đổi tên tài liệu"),
      setDocRole: async (project, memberId, role) => {
        const roles = { ...(project.doc?.roles || {}) };
        if (role === "write") delete roles[memberId]; else roles[memberId] = role;
        await run(() => backend.updateProject(project.id, { doc: { ...project.doc, roles } }), "Đã cập nhật quyền");
        log(project.id, `đổi quyền tài liệu của ${memberName(project, memberId)}`);
      },
      // Bàn giao cứu bài: chuyển người phụ trách, giữ nguyên bản nháp và nguồn, báo người tiếp nhận trong ONTA.
      // Không ghi lastUpdateAt: lời nhắc chỉ tắt khi chính người tiếp nhận có cập nhật
      handoverTask: async (project, task, to, note) => {
        const from = memberName(project, task.assigneeId);
        const name = memberName(project, to);
        const msg = `Bạn tiếp nhận phần "${task.title}" từ ${from}.${note ? ` Ghi chú: ${note}` : ""}`;
        const nudges = [...(task.nudges || []), { id: uid("n"), by: user.id, byName: user.name, at: nowIso(), level: 1, msg, channel: "app" }];
        const handover = { id: uid("hv"), by: user.id, fromName: from, toName: name, note, at: nowIso() };
        await run(() => backend.updateTask(project.id, task.id, { assigneeId: to, status: "doing", handover, handovers: [...(task.handovers || []), handover], nudges }), `Đã bàn giao cho ${name}`);
        log(project.id, `đã bàn giao cứu bài "${task.title}" từ ${from} sang ${name}`);
        trackLate(project, task);
        ping("assigned", project.id, task.id);
      },
      // Rút bài chưa duyệt: giữ lịch sử nộp, ghi thêm một sự kiện rút
      withdrawHandoff: async (project, task) => {
        const withdrawals = [...(task.withdrawals || []), { id: uid("w"), by: user.id, at: nowIso() }];
        await run(() => backend.updateTask(project.id, task.id, { withdrawals, status: "doing", lastUpdateAt: nowIso() }), "Đã rút lại bài nộp, bạn có thể nộp lại");
        log(project.id, `đã rút lại bài nộp "${task.title}"`);
      },
      // Huỷ yêu cầu sửa: không xoá dấu vết, ghi một sự kiện huỷ và trả bài về chờ duyệt
      cancelChanges: async (project, task) => {
        const reviews = [...(task.reviews || []), { id: uid("r"), decision: "cancelled", comment: "", by: user.id, at: nowIso() }];
        await run(() => backend.updateTask(project.id, task.id, { reviews, status: "submitted" }), "Đã huỷ yêu cầu sửa");
        log(project.id, `đã huỷ yêu cầu sửa "${task.title}"`);
      },
      // Rescue 3.0 – phản hồi ghi công: thành viên báo ghi nhận chưa đúng; nhóm trưởng xem xét (lưu như bình luận đặc biệt)
      creditDispute: async (project, task, text, role) => {
        const comments = [...(task.comments || []), { id: uid("cm"), by: user.id, text: text.trim(), at: nowIso(), kind: "credit", role: role || "", status: "open" }];
        await run(() => backend.updateTask(project.id, task.id, { comments }), "Đã gửi phản hồi – nhóm trưởng sẽ xem xét");
        log(project.id, `phản hồi ghi công cho "${task.title}"`);
      },
      resolveDispute: async (project, task, commentId, resolution) => {
        const comments = (task.comments || []).map(c => (c.id === commentId ? { ...c, status: "resolved", resolution: resolution.trim(), resolvedBy: user.id, resolvedAt: nowIso() } : c));
        await run(() => backend.updateTask(project.id, task.id, { comments }), "Đã ghi kết quả xem xét");
        log(project.id, `xem xét phản hồi ghi công của "${task.title}"`);
      },
      addTaskComment: async (project, task, text) => {
        const comments = [...(task.comments || []), { id: uid("cm"), by: user.id, text, at: nowIso() }];
        await run(() => backend.updateTask(project.id, task.id, { comments }));
      },
      reviewTask: async (project, task, decision, comment) => {
        const reviews = [...(task.reviews || []), { id: uid("r"), decision, comment: comment || "", by: user.id, at: nowIso() }];
        // Rescue 3.0: chỉ duyệt đạt mới là "Cứu thành công"; yêu cầu sửa → quay lại khắc phục kèm lý do
        const status = decision === "approved" ? "approved" : "changes";
        const rescuePatch = task.rescue?.state && task.rescue.state !== "resolved"
          ? RF.verifyResult(task, decision, comment, user.id, nowIso(), decision === "approved" ? await evidenceSnap(project, { ...task, status }) : null) : null;
        if (rescuePatch?.rescue?.result === "verified") { track(project.id, "rescue_resolved", { tid: task.id }); jt("rescue_done"); }
        await run(() => backend.updateTask(project.id, task.id, { reviews, status, ...(rescuePatch || {}) }),
          decision === "approved" ? "Đã duyệt kết quả" : "Đã yêu cầu chỉnh sửa");
        log(project.id, decision === "approved" ? `đã duyệt "${task.title}"` : `yêu cầu sửa "${task.title}"`);
        if (decision === "approved") track(project.id, "approved", { tid: task.id });
        if (decision === "changes") track(project.id, "changes_requested", { tid: task.id });
        ping("reviewed", project.id, task.id);
      },

      // Đề tài & tài liệu (giảng viên / nhóm trưởng đăng, có thể gửi cùng lúc cho nhiều nhóm)
      postAnnouncement: async (targets, item) => {
        const ts = nowIso();
        await run(() => Promise.all(targets.map(p => backend.updateProject(p.id, {
          announcements: [...(p.announcements || []), {
            ...item, id: uid("an"), by: user.id, byName: user.name, byRole: roleOf(p, user.id), at: ts
          }]
        }))), targets.length > 1 ? `Đã đăng cho ${targets.length} nhóm` : "Đã đăng");
        targets.forEach(p => log(p.id, `đã đăng ${(ANNOUNCE_KINDS[item.kind]?.label || "tài liệu").toLowerCase()} "${item.title}"`));
      },
      updateAnnouncement: (project, id, patch, success) => run(() => backend.updateProject(project.id, {
        announcements: (project.announcements || []).map(a => (a.id === id ? { ...a, ...patch } : a))
      }), success),
      deleteAnnouncement: async (project, a) => {
        await run(() => backend.updateProject(project.id, {
          announcements: (project.announcements || []).filter(x => x.id !== a.id)
        }), "Đã xoá bài đăng");
        log(project.id, `đã xoá bài đăng "${a.title}"`);
      },

      // Việc cá nhân
      addPersonal: item => run(() => backend.addPersonal(user.id, item), "Đã thêm deadline"),
      togglePersonal: item => run(() => backend.updatePersonal(user.id, item.id, { done: item.status !== "approved" })),
      deletePersonal: id => run(() => backend.deletePersonal(user.id, id), "Đã xoá"),

      log
    };
    return api;
  }, [backend, user, run, log, notify, track, trackLate, markActive]);

  const value = {
    backend,
    backendError,
    mode: backend?.mode,
    user,
    isAdmin,
    adminRole,
    adminGrants,
    educator,
    eduMode,
    setEduMode,
    projects,
    dissolvedProjects,
    projectsLoaded,
    tasksByProject,
    joinRequests,
    personal,
    analysis,
    forecasts,
    myTasks,
    announcements,
    role,
    actions,
    notify,
    toast,
    saveState: slowSave ? "slow" : pending ? "saving" : "idle",
    modal,
    openModal: (type, props = {}) => {
      // Mở một việc nhóm → vào thẳng trang làm phần việc #/viec/<nhóm>/<việc>.
      // Không còn bảng chi tiết việc: báo khó khăn (?kho=1) và cập nhật tiến độ (?capnhat=1) cũng nằm ngay trên trang đó.
      if (type === "taskDetail" && projects.some(p => p.id === props.projectId)) {
        setModal(null);
        navigate(`/viec/${props.projectId}/${props.taskId}${props.stuck ? "?kho=1" : props.checkin ? "?capnhat=1" : ""}`);
        return;
      }
      if (type === "project") jt("group_create_open", { space: "education" }); if (type === "taskForm" && !props.task) jt("assign_open", { space: "education" }); setModal({ type, props }); },
    closeModal: () => setModal(null),
    isDone
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp phải nằm trong AppProvider");
  return ctx;
}
