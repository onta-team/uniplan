// ONTA Connect – Smart Reminder: quyết định sự kiện nào đủ điều kiện gửi thông báo đẩy (Web Push), gửi cho ai, khi nào.
// Hàm thuần, dùng chung cho máy chủ (api/push.js, api/daily-nudges.js), bản demo và kiểm thử.
// Nguyên tắc chống làm phiền:
//   - Nội dung chỉ lấy từ dữ liệu thật của việc trên máy chủ, không nhận chữ tuỳ ý từ trình duyệt.
//   - Mỗi sự kiện gửi đúng 1 lần (khoá chống trùng), không báo cho chính người vừa thao tác.
//   - Không nhắc việc đã xong / đã tạm gác; không nhắc người không còn trong nhóm.
//   - Người nhận tự chọn loại tin; giờ yên lặng 22:00–07:00 (trừ khẩn cấp nếu người dùng cho phép); tối đa 10 tin / ngày.

export const PUSH_TYPES = [
  { id: "assigned", label: "Được giao nhiệm vụ mới", sub: "Khi có người giao việc hoặc bàn giao việc cho bạn", def: true },
  { id: "due", label: "Công việc sắp đến hạn", sub: "Lúc 8:00 nếu bạn có việc trễ, sắp hạn chưa nộp", def: true },
  { id: "review", label: "Bàn giao và phê duyệt", sub: "Có bài chờ bạn duyệt, bài của bạn được duyệt / cần sửa, có đề nghị tiếp nhận việc, thành viên nhận phần", def: true },
  { id: "urgent", label: "Yêu cầu hỗ trợ khẩn cấp", sub: "Thành viên báo gặp khó khăn (Cứu tiến độ)", def: true },
  { id: "group", label: "Quỹ nhóm, cuộc họp và cơ hội hỗ trợ", sub: "Lời mời làm thủ quỹ, đối soát góp quỹ, đấu thầu cứu tiến độ, lịch họp", def: true },
  { id: "digest", label: "Tổng hợp công việc hằng ngày", sub: "Nhóm trưởng: tóm tắt tình hình nhóm lúc 8:00", def: false }
];
export const DAILY_CAP = 10;
export const QUIET_FROM = 22;
export const QUIET_TO = 7;
/** Loại sự kiện tức thời trình duyệt được phép báo cho máy chủ kiểm tra. */
export const PING_TYPES = ["assigned", "submitted", "reviewed", "rescue", "handover_offer", "claimed", "returned"];

const pushPrefs = prefs => prefs?.push || {};
/** Người dùng có muốn nhận loại tin này không (mặc định theo PUSH_TYPES). */
export function wantsType(prefs, type) {
  const v = pushPrefs(prefs)[type];
  return typeof v === "boolean" ? v : Boolean(PUSH_TYPES.find(t => t.id === type)?.def);
}
/** Giờ theo Việt Nam (0–23). */
export const vnHour = (now = Date.now()) => new Date(now + 7 * 3600000).getUTCHours();
export const vnDay = (now = Date.now()) => new Date(now + 7 * 3600000).toISOString().slice(0, 10);
/** Đang trong giờ yên lặng (mặc định bật). */
export function inQuiet(prefs, now = Date.now()) {
  if (pushPrefs(prefs).quiet === false) return false;
  const h = vnHour(now);
  return h >= QUIET_FROM || h < QUIET_TO;
}

const dm = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
const nameOf = (project, id) => project?.members?.[id]?.name || "Một thành viên";
const isMember = (project, id) => Boolean(id) && (project?.memberIds || Object.keys(project?.members || {})).includes(id);
const last = a => (Array.isArray(a) && a.length ? a[a.length - 1] : null);
export const taskPath = (pid, tid, tab = "tasks") => `/#/projects/${pid}?tab=${tab}&task=${tid}`;

/**
 * Từ trạng thái hiện tại của việc, dựng thông báo cho một sự kiện tức thời.
 * Trả về { to, type, key, title, body, url } hoặc { skip: lý do }.
 */
export function eventFor({ ping, project, task, callerId }) {
  if (!project || !task) return { skip: "Không tìm thấy việc" };
  if (project.dissolvedAt) return { skip: "Nhóm đã giải tán" };
  if (!isMember(project, callerId)) return { skip: "Người gọi không thuộc nhóm" };
  const pid = project.id, tid = task.id, t = `“${task.title}”`;
  const base = { url: taskPath(pid, tid), tag: `onta-${tid}` };
  let ev;
  if (ping === "assigned") {
    const to = task.assigneeId;
    if (!to || to === "all") return { skip: "Việc chưa giao cho một người" };
    if (task.status === "approved" || task.deferred) return { skip: "Việc đã xong hoặc tạm gác" };
    ev = { to, type: "assigned", key: `asg:${tid}:${to}`, title: "Bạn được giao việc mới", body: `${nameOf(project, callerId)} giao cho bạn ${t}${task.dueDate ? ` · hạn ${dm(task.dueDate)}` : ""} · ${project.name}` };
  } else if (ping === "submitted") {
    const h = last(task.handoffs);
    if (task.status !== "submitted" || !h || h.draft) return { skip: "Việc chưa nộp" };
    ev = { to: project.leaderId, type: "review", key: `sub:${tid}:${(task.handoffs || []).length}`, title: "Có bài chờ bạn duyệt", body: `${nameOf(project, h.by || task.assigneeId)} đã nộp ${t} · ${project.name}` };
  } else if (ping === "reviewed") {
    const r = last(task.reviews);
    if (!r || !["approved", "changes"].includes(task.status)) return { skip: "Việc chưa được duyệt" };
    if (task.assigneeId === "all") return { skip: "Việc chung cả nhóm" };
    ev = r.decision === "approved"
      ? { to: task.assigneeId, type: "review", key: `rev:${tid}:${task.reviews.length}`, title: "Bài của bạn đã được duyệt", body: `${t} đã đạt · ${project.name}` }
      : { to: task.assigneeId, type: "review", key: `rev:${tid}:${task.reviews.length}`, title: "Bài của bạn cần sửa", body: `${t}${r.comment ? `: ${String(r.comment).slice(0, 90)}` : ""} · ${project.name}` };
  } else if (ping === "rescue") {
    const rs = task.rescue;
    if (!rs?.state || rs.state === "resolved") return { skip: "Không có hồ sơ cứu đang mở" };
    if (task.status === "approved") return { skip: "Việc đã xong" };
    ev = { to: project.leaderId, type: "urgent", key: `res:${tid}:${rs.caseNo || rs.openedAt || ""}`, title: "Thành viên cần hỗ trợ", body: `${nameOf(project, task.assigneeId)} báo gặp khó khăn ở ${t} · ${project.name}`, url: taskPath(pid, tid, "rescue") };
  } else if (ping === "handover_offer") {
    const pr = task.rescue?.proposal;
    if (task.rescue?.state !== "handover_wait" || !pr?.to) return { skip: "Không có đề nghị tiếp nhận" };
    ev = { to: pr.to, type: "review", key: `hvo:${tid}:${pr.at}`, title: "Đề nghị bạn tiếp nhận việc", body: `${nameOf(project, pr.by)} đề nghị bạn tiếp nhận ${t} · ${project.name}` };
  } else if (ping === "claimed") {
    if (!task.claimedBy || task.assigneeId !== task.claimedBy) return { skip: "Phần chưa có người tự nhận" };
    ev = { to: project.leaderId, type: "review", key: `clm:${tid}:${task.claimedAt || ""}`, title: "Thành viên đã nhận phần", body: `${nameOf(project, task.claimedBy)} nhận ${t} · ${project.name}` };
  } else if (ping === "returned") {
    const r = last(task.returns);
    if (!r || task.assigneeId) return { skip: "Phần không bị trả lại" };
    ev = { to: project.leaderId, type: "urgent", key: `ret:${tid}:${r.at}`, title: "Có phần chưa có người làm", body: `${nameOf(project, r.by)} không nhận được ${t}${r.reason ? `: ${String(r.reason).slice(0, 80)}` : ""} · ${project.name}` };
  } else return { skip: "Loại sự kiện không hỗ trợ" };
  if (!isMember(project, ev.to)) return { skip: "Người nhận không còn trong nhóm" };
  if (ev.to === callerId) return { skip: "Không báo cho chính người thao tác" };
  return { ...base, ...ev };
}

// ---------- Thông báo từ giao diện V4 (không gian nhóm) ----------
// Trình duyệt chỉ báo "có thông báo loại X cho người Y trong nhóm Z"; máy chủ tự dựng tiêu đề / nội dung chung,
// không đưa nội dung bài làm hay số tiền ra màn hình khoá.
export const V4_TYPES = {
  task: { type: "assigned", title: "Bạn có nhiệm vụ cần xem", body: "Có việc mới hoặc sắp đến hạn" },
  risk: { type: "due", title: "Nhắc cập nhật tiến độ", body: "Có yêu cầu cập nhật hoặc nhắc tiến độ" },
  review: { type: "review", title: "Có cập nhật bài nộp / phản hồi", body: "Có bài nộp, nhận xét hoặc phản hồi mới" },
  auction: { type: "urgent", title: "Có cơ hội hỗ trợ nhóm", body: "Nhóm đang cần người nhận việc" },
  fund: { type: "group", title: "Quỹ nhóm cần bạn xem", body: "Có việc cần bạn xử lý ở Quỹ nhóm" },
  meeting: { type: "group", title: "Lịch họp nhóm", body: "Có thay đổi về cuộc họp của nhóm" }
};
const v4Name = n => String(n || "").replace(/\(.*?\)/g, "").trim();
/** ev: { to: tên thành viên trong V4, kind: một khoá của V4_TYPES, key: mã thông báo trong V4 }. */
export function v4Event({ project, callerId, to, kind, key }) {
  if (!project || project.dissolvedAt) return { skip: "Không có nhóm" };
  if (!isMember(project, callerId)) return { skip: "Người gọi không thuộc nhóm" };
  const t = V4_TYPES[kind];
  if (!t) return { skip: "Loại sự kiện không hỗ trợ" };
  const name = v4Name(to), k = String(key || "");
  if (!name || !k || k.length > 200) return { skip: "Thiếu thông tin sự kiện" };
  const ids = Object.entries(project.members || {}).filter(([, m]) => m?.role !== "teacher" && v4Name(m?.name) === name).map(([id]) => id);
  if (ids.length !== 1) return { skip: ids.length ? "Trùng tên thành viên" : "Không tìm thấy người nhận" };
  const uid = ids[0];
  if (!isMember(project, uid)) return { skip: "Người nhận không còn trong nhóm" };
  if (uid === callerId) return { skip: "Không báo cho chính người thao tác" };
  return { to: uid, type: t.type, key: `v4:${project.id}:${k}`, tag: `onta-v4-${project.id}-${kind}`, title: t.title, body: `${t.body} · ${project.name}`, url: "/#/thong-bao" };
}

/** Có người xin vào nhóm (chế độ duyệt) → báo nhóm trưởng ngay để duyệt sớm; kèm phần họ chọn trên link mời. */
export function joinRequestEvent({ project, req, uid, task }) {
  if (!project || !req || project.dissolvedAt) return { skip: "Không có yêu cầu" };
  if ((project.memberIds || []).includes(uid)) return { skip: "Đã là thành viên" };
  return {
    to: project.leaderId, type: "review", key: `jrq:${project.id}:${uid}:${req.at}`, tag: `onta-jrq-${project.id}`,
    title: "Có bạn xin vào nhóm", body: `${String(req.name || "Một bạn").slice(0, 60)} xin vào ${project.name}${task ? ` · muốn nhận “${task.title}”` : ""} – duyệt để bạn ấy bắt đầu`,
    url: `/#/projects/${project.id}?tab=overview`
  };
}

/**
 * Có gửi không: theo lựa chọn, thiết bị, chống trùng, giờ yên lặng, hạn mức ngày.
 * sent: Set khoá đã gửi; today: số tin đã gửi hôm nay cho người này.
 */
export function shouldSend({ ev, prefs, devices = 0, sent = new Set(), today = 0, now = Date.now() }) {
  if (!ev || ev.skip) return { ok: false, reason: ev?.skip || "Không có sự kiện" };
  if (pushPrefs(prefs).enabled === false) return { ok: false, reason: "Người nhận đã tắt thông báo đẩy" };
  if (!devices) return { ok: false, reason: "Người nhận chưa bật thông báo trên thiết bị nào" };
  if (!wantsType(prefs, ev.type)) return { ok: false, reason: "Người nhận đã tắt loại tin này" };
  if (sent.has(ev.key)) return { ok: false, reason: "Đã gửi sự kiện này" };
  if (inQuiet(prefs, now) && !(ev.type === "urgent" && pushPrefs(prefs).urgentQuiet)) return { ok: false, reason: "Giờ yên lặng" };
  if (today >= DAILY_CAP) return { ok: false, reason: `Đã đủ ${DAILY_CAP} thông báo hôm nay` };
  return { ok: true };
}

/** Tin nhắc 8:00 cho thành viên (từ danh sách việc của email nhắc việc). items: [{ title, projectName, reason, projectId, taskId }] */
export function dailyMemberPush(items, day) {
  if (!items?.length) return null;
  const first = items[0];
  return {
    type: "due", key: `due:${day}`, tag: `onta-due-${day}`,
    title: items.length === 1 ? "1 việc cần bạn chú ý hôm nay" : `${items.length} việc cần bạn chú ý hôm nay`,
    body: `${first.title} – ${first.reason}${first.projectName ? ` · ${first.projectName}` : ""}${items.length > 1 ? ` (+${items.length - 1} việc khác)` : ""}`,
    url: first.projectId && first.taskId ? taskPath(first.projectId, first.taskId) : "/#/tasks"
  };
}
/** Tóm tắt 8:00 cho nhóm trưởng. groups: [{ name, lines? / late?, ... }] – chỉ cần tên và số dòng cần chú ý. */
export function dailyLeaderPush(groups, day) {
  if (!groups?.length) return null;
  return {
    type: "digest", key: `dig:${day}`, tag: `onta-dig-${day}`,
    title: "Tóm tắt nhóm hôm nay",
    body: groups.slice(0, 3).map(g => `${g.name}${g.note ? `: ${g.note}` : ""}`).join(" · ") + (groups.length > 3 ? ` (+${groups.length - 3} nhóm)` : ""),
    url: "/#/projects"
  };
}
