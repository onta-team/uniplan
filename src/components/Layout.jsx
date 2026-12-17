import { replyState } from "../lib/nudges.js";
import { clearGoing } from "../educator/role.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { Avatar } from "./ui.jsx";
import { buildICS } from "../lib/ics.js";
import { downloadFile } from "../lib/utils.js";
import { dueLabel, todayStr, daysUntil } from "../lib/date.js";
import { isDone, roleOf, memberName } from "../lib/task.js";
import { useSeen, markSeen } from "../lib/seen.js";
import { eduNotices, organizeNotices, TIERS } from "../lib/notices.js";
import { blockOf } from "../lib/blocking.js";
import { SpaceSwitcher, useShowAdmin, useGroupPlan } from "../spaces/shared.jsx";
import { nudgesFor } from "../lib/nudges.js";
import { NudgeInbox } from "./Rescue.jsx";
import { RenewNotice } from "./BillingBits.jsx";
import PushPrompt from "./PushPrompt.jsx";
import { FeedbackForm } from "./Feedback.jsx";
import { useFlag } from "../lib/useSite.js";
import { Glyph } from "./Glyph.jsx";
import { useViewMode } from "../lib/viewMode.js";
import { usePhone } from "../lib/usePhone.js";
import { useQualityLog } from "../lib/useQualityLog.js";

// Trang có giao diện điện thoại riêng (tự vẽ đầu trang) – ẩn thanh trên và tiêu đề chung khi là điện thoại
const PHONE_NATIVE = p => ["/", "/app/education", "/tasks", "/projects", "/calendar", "/docs", "/study", "/more", "/stats", "/mau"].includes(p) || /^\/projects\/[^/]+$/.test(p);
const MORE_PATHS = ["/more", "/docs", "/study", "/rescue", "/stats", "/mau", "/teacher"];

// Biểu tượng nét mảnh dùng chung cho menu dọc và thanh dưới điện thoại
const ICONS = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  task: "M9 11l2 2 4-4M6 4h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2z",
  group: "M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 19v-1a4 4 0 00-3-3.8M16 3.2a3.5 3.5 0 010 6.6",
  calendar: "M7 3v4M17 3v4M4 9h16M6 5h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2z",
  study: "M2 9l10-5 10 5-10 5-10-5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5",
  work: "M5 4h10l4 4v12H5zM14 4v5h5M8.500 13h7M8.500 17h4",
  teacher: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21v-1a6 6 0 016-6h4a6 6 0 016 6v1",
  gear: "M12 9a3 3 0 100 6 3 3 0 000-6zm7.4 3a7.4 7.4 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 00-2-1.2L14.5 3h-5l-.4 2.6a7.6 7.6 0 00-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 000 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 002 1.2l.4 2.6h5l.4-2.6a7.6 7.6 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z",
  docs: "M3 7h6l2 2h10v10a1 1 0 01-1 1H4a1 1 0 01-1-1V7zM3 7V5a1 1 0 011-1h5l2 2",
  tools: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  menu: "M4 6h16M4 12h16M4 18h16",
  bell: "M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0"
};
export const Icon = ({ name }) => <svg className="e-ico" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;

// Cấu trúc Education: Hôm nay → Việc của tôi → Nhóm của tôi → Lịch & Deadline → Tài liệu → Tiện ích học tập.
// Bàn làm bài (Plus) mở từ trong nhiệm vụ; Work và Family chỉ nằm trong bộ chọn không gian.
const NAV = [
  { path: "/", icon: "home", label: "Hôm nay", hint: "Việc cần chú ý và hành động tiếp theo" },
  { path: "/tasks", icon: "task", label: "Việc của tôi", hint: "Nhận việc, thực hiện, bàn giao và sửa" },
  { path: "/projects", icon: "group", label: "Nhóm của tôi", hint: "Thành viên, công việc nhóm, tiến độ và Rescue" },
  { path: "/calendar", icon: "calendar", label: "Lịch & Deadline", hint: "Các hạn quan trọng và lịch học/thi" },
  { path: "/docs", icon: "docs", label: "Tài liệu", hint: "Nguồn, tệp và kết quả bài nhóm" },
  { path: "/study", icon: "tools", label: "Tiện ích học tập", hint: "Pomodoro, GPA, đếm ngược kỳ thi và công cụ phụ", sub: [["Pomodoro", ".sg-focus"], ["Kỳ thi & lịch ôn", ".sg-exams"], ["Tính GPA", ".sg-gpa"], ["Mục tiêu học tập", ".sg-goals"]] },
  { path: "/teacher", icon: "teacher", label: "Giảng viên", key: "teacher" }
];

// Điện thoại: 4 mục chính ở thanh dưới đáy, các mục còn lại trong “Thêm”
const BOTTOM_MAIN = ["/", "/tasks", "/projects", "/calendar"];
function BottomNav({ items, active }) {
  const { path } = useRoute();
  const main = items.filter(n => BOTTOM_MAIN.includes(n.path)).slice(0, 4);
  const go = n => n.go();
  const moreOn = MORE_PATHS.some(p => path === p || path.startsWith(`${p}/`));
  const SHORT = { "/": "Hôm nay", "/tasks": "Việc", "/projects": "Nhóm", "/calendar": "Lịch", "/docs": "Tài liệu", "/study": "Tiện ích", "/teacher": "Giảng viên" };
  return createPortal(
    <>
      <nav className="e-bnav" aria-label="Điều hướng chính">
        {main.map(n => <button key={n.path} className={active(n.path) && !moreOn ? "on" : ""} aria-current={active(n.path) && !moreOn ? "page" : undefined} onClick={() => go(n)}><Icon name={n.icon} />{SHORT[n.path] || n.label}</button>)}
        <button className={moreOn ? "on" : ""} aria-current={moreOn ? "page" : undefined} onClick={() => navigate("/more")}><Icon name="menu" />Thêm</button>
      </nav>
    </>,
    document.body
  );
}

export function useNotifications() {
  const { user, projects, tasksByProject, joinRequests, analysis, forecasts, myTasks, announcements } = useApp();
  const seenDocs = useSeen(user?.id);
  return useMemo(() => {
    if (!user) return [];
    const items = [];
    // Nhiều lời nhắc trong một nhóm gom thành một dòng
    const byProject = {};
    nudgesFor(user.id, projects, tasksByProject).forEach(x => { (byProject[x.project.id] ||= []).push(x); });
    Object.values(byProject).forEach(list => {
      const x = list[0];
      items.push(list.length > 1
        ? { id: `nd:${x.project.id}`, level: "high", title: `${list.length} lời nhắc ở ${x.project.name}`, meta: list.slice(0, 2).map(i => i.task.title).join(", "), go: `/projects/${x.project.id}?tab=tasks` }
        : { id: `nd:${x.nudge.id}`, level: "high", title: `${x.nudge.byName || "Nhóm trưởng"} nhắc bạn: ${x.task.title}`, meta: x.project.name, go: `/projects/${x.project.id}?tab=tasks&task=${x.task.id}` });
    });
    projects.filter(p => roleOf(p, user.id) !== "teacher" && forecasts[p.id] && !forecasts[p.id].onTrack).forEach(p => items.push({
      id: `fc:${p.id}`, level: "high", title: `${p.name} dự kiến trễ ${-forecasts[p.id].slack} ngày`,
      meta: "Mở phòng cứu hộ để lập kế hoạch cứu", go: roleOf(p, user.id) === "leader" ? "/rescue" : `/projects/${p.id}?tab=rescue`
    }));
    announcements.filter(a => a.by !== user.id && !seenDocs.has(a.id)).slice(0, 5).forEach(a => items.push({
      id: `an:${a.projectId}:${a.id}`, level: a.dueDate && daysUntil(a.dueDate) <= 2 ? "high" : "low",
      title: `${a.byName} đăng: ${a.title}`, meta: a.projectName, go: "/docs"
    }));
    for (const p of projects) {
      const role = roleOf(p, user.id);
      const a = analysis[p.id];
      if (!a) continue;
      if (role === "leader") {
        a.risks.filter(r => r.level !== "low" || r.code === "WAITING_REVIEW").slice(0, 6).forEach(r => items.push({
          id: `${p.id}:${r.id}`, level: r.level, title: r.title, meta: p.name,
          go: r.taskId ? `/projects/${p.id}?tab=rescue&task=${r.taskId}` : `/projects/${p.id}?tab=rescue`
        }));
      }
      if (role === "member") {
        (tasksByProject[p.id] || []).filter(t => t.assigneeId === user.id && t.status === "changes").forEach(t => items.push({
          id: `chg:${t.id}`, level: "medium", title: `Cần sửa: "${t.title}"`, meta: p.name, go: `/projects/${p.id}?tab=tasks&task=${t.id}`
        }));
      }
    }
    // Phản hồi #4: nhóm trưởng – thành viên chưa phản hồi yêu cầu cập nhật (không kết luận bỏ việc)
    for (const p of projects) if (roleOf(p, user.id) === "leader") for (const t of tasksByProject[p.id] || []) {
      const rs = replyState(t);
      if (rs.state === "no_reply") items.push({ id: `nr:${t.id}:${rs.nudge.id}`, level: "high", taskId: t.id, title: `${memberName(p, t.assigneeId)} chưa phản hồi yêu cầu cập nhật`, meta: `${p.name} · “${t.title}” · chọn bước tiếp theo`, go: `/projects/${p.id}?tab=tasks&task=${t.id}` });
    }
    // Người làm đầu vào: có bạn đang chờ phần của mình để làm tiếp
    for (const p of projects) for (const t of tasksByProject[p.id] || []) {
      const b = blockOf(t.id);
      if (!b?.blocked || b.level === "none" || t.blockNote?.state === "can_work" || t.assigneeId === user.id) continue;
      for (const w of b.waiting) if (w.state === "todo" && (tasksByProject[p.id] || []).find(x => x.id === w.id)?.assigneeId === user.id) items.push({
        id: `dep:${w.id}:${t.id}`, level: "high", taskId: w.id, title: `${memberName(p, t.assigneeId)} đang chờ phần “${w.title}” của bạn`,
        meta: `${p.name} · bàn giao phần tối thiểu để bạn ấy làm tiếp`, go: `/projects/${p.id}?tab=tasks&task=${w.id}`
      });
    }
    myTasks.filter(t => !isDone(t) && t.status !== "submitted" && daysUntil(t.dueDate) <= 1).forEach(t => items.push({
      id: `due:${t.id}`, overdue: daysUntil(t.dueDate) < 0, level: daysUntil(t.dueDate) < 0 ? "high" : "medium",
      title: `${t.title} – ${dueLabel(t.dueDate)}`, meta: t.projectName,
      go: t.kind === "group" ? `/projects/${t.projectId}?tab=tasks&task=${t.id}` : "/tasks"
    }));
    items.push(...eduNotices({ userId: user.id, projects, tasksByProject, joinRequests }).filter(n => !n.seenable || !seenDocs.has(n.id)));
    const seen = new Set();
    const uniq = items.filter(i => (seen.has(i.id) ? false : seen.add(i.id)));
    const tasks = {}, blocks = {}, daysLeft = {};
    for (const p of projects) { for (const t of tasksByProject[p.id] || []) { tasks[t.id] = t; const b = blockOf(t.id); if (b) blocks[t.id] = b; } if (forecasts[p.id]) daysLeft[p.id] = forecasts[p.id].daysLeft ?? 99; }
    return organizeNotices(uniq, { tasks, blocks, daysLeft });
  }, [user, projects, tasksByProject, joinRequests, analysis, forecasts, myTasks, announcements, seenDocs]);
}

// Mục con của Nhóm học tập: Tủ tài liệu luôn dễ mở; Cứu tiến độ chỉ hiện khi có nhóm gặp vấn đề
const GROUP_PATHS = ["/projects", "/rescue"];
function GroupNav({ path }) {
  const { user, projects, forecasts } = useApp();
  const late = projects.filter(p => roleOf(p, user.id) !== "teacher" && forecasts[p.id] && !forecasts[p.id].onTrack).length;
  const items = [["/projects", "Nhóm của tôi", 0], (late > 0 || path === "/rescue") && ["/rescue", "Cứu tiến độ", late]].filter(Boolean);
  if (items.length < 2) return null;
  return <nav className="e-subnav" aria-label="Nhóm học tập">{items.map(([to, label, n]) => <button key={to} className={path === to ? "on" : ""} onClick={() => navigate(to)}>{label}{n > 0 && <em>{n}</em>}</button>)}</nav>;
}

// Thẻ gói ở menu trái: nhóm đang xem (hoặc nhóm mình làm trưởng) đã có Pro thì nói rõ + mở công cụ Pro, chưa có thì mời nâng cấp
// Thẻ gói ở menu trái: luôn dẫn tới Bảng giá – người chưa mua xem gói, người đã mua xem lại tính năng / lên gói cao hơn
export function SidebarPlan({ projectId }) {
  const plan = useGroupPlan("project", projectId);
  const pro = plan?.tier === "pro" && !plan.personal;
  return (
    <div className={`e-pro ${pro ? "on" : ""}`}>
      <i aria-hidden="true">👑</i>
      <b>{pro ? "Nhóm đang dùng Pro" : "Nâng cấp Pro"}</b>
      <span>{pro ? "Xem lại tính năng các gói hoặc gia hạn." : "Thêm công cụ hoàn thiện bài nhóm và ONTA AI."}</span>
      <button data-track={pro ? "sidebar_plan_pro" : "sidebar_upgrade"} onClick={() => navigate("/bang-gia")}>Nâng cấp</button>
    </div>
  );
}

const GROUP_KEY = uid => `onta_group_${uid}`;
/** Nhóm đang chọn: nhóm trên URL, không thì nhóm chọn lần trước, không thì nhóm gần hạn nhất. */
export function useCurrentGroup() {
  const { user, projects } = useApp();
  const { path } = useRoute();
  const pid = (path.match(/^\/(?:projects|bai-nhom)\/([^/?]+)/) || [])[1];
  useEffect(() => { if (pid) try { localStorage.setItem(GROUP_KEY(user.id), pid); } catch { /* bỏ qua */ } }, [pid, user.id]);
  let last = null;
  try { last = localStorage.getItem(GROUP_KEY(user.id)); } catch { /* bỏ qua */ }
  const list = [...projects].sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)));
  return list.find(p => p.id === pid) || list.find(p => p.id === last) || list[0] || null;
}
/** Ô chuyển nhóm một chạm ở góc trên bên phải: sổ xuống các nhóm đang tham gia, giữ nguyên mục đang xem. */
function GroupSwitch() {
  const { projects } = useApp();
  const { path, query } = useRoute();
  const group = useCurrentGroup();
  if (!group) return null;
  const go = id => navigate(`/projects/${id}?tab=${/^\/projects\//.test(path) ? query.tab || "overview" : "overview"}`);
  return (
    <select className="e-gswitch" aria-label="Chuyển nhóm" value={group.id} onChange={e => go(e.target.value)}>
      {projects.map(p => <option key={p.id} value={p.id}>{p.course ? `${p.course} · ${p.name}` : p.name}</option>)}
    </select>
  );
}

// Trang Thông báo (mục trong menu trái, cùng nội dung với chuông)
export function NotificationsPage() {
  const items = useNotifications();
  const { user } = useApp();
  if (!items.length) return <div className="card"><div className="empty">Không có gì cần xử lý. Tuyệt vời!</div></div>;
  return (
    <div className="card notif-page">
      {TIERS.map(([tier, label]) => [tier, label, items.filter(i => i.tier === tier)]).map(([tier, label, list]) => list.length > 0 && (
        <div key={tier}>
          <div className={`notif-group t-${tier}`}>{label} ({list.length})</div>
          {list.map(i => (
            <button key={i.id} className="notif-item" onClick={() => { if (i.seenable) markSeen(user.id, [i.id]); navigate(i.go); }}>
              <span className={`risk-dot t-${tier}`} /><span><span className="notif-title">{i.title}</span><span className="notif-meta">{i.meta}</span></span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

// Menu dọc bên trái: chọn không gian, 5 mục chính, thẻ gói Pro
function Sidebar() {
  const { user, projects, myTasks, announcements } = useApp();
  const seenDocs = useSeen(user.id);
  const unreadDocs = announcements.filter(a => a.by !== user.id && !seenDocs.has(a.id)).length;
  const { path } = useRoute();
  const isTeacher = projects.some(p => roleOf(p, user.id) === "teacher");
  const teacherOnly = isTeacher && projects.every(p => roleOf(p, user.id) === "teacher");
  // Bài nhóm mở nhóm vừa làm, chưa có thì nhóm có deadline gần nhất; chưa có nhóm thì về danh sách nhóm
  const mine = projects.filter(p => roleOf(p, user.id) !== "teacher").sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)));
  let last = null;
  try { last = localStorage.getItem(`onta_work_${user.id}`); } catch { /* bỏ qua */ }
  const nearest = mine.find(p => p.id === last) || mine[0];
  const target = p => (p === "/" ? "/app/education" : p === "/bai-nhom" ? (nearest ? `/bai-nhom/${nearest.id}` : "/projects") : p);
  const nav = NAV.filter(n => (n.key !== "teacher" || isTeacher) && !(teacherOnly && ["/tasks", "/study"].includes(n.path))).map(n => ({ ...n, go: () => navigate(target(n.path)) }));
  const need = myTasks.filter(t => !isDone(t) && (["changes", "help"].includes(t.status) || (t.dueDate && t.dueDate < todayStr() && t.status !== "submitted"))).length;
  // Thẻ gói theo nhóm đang mở; ngoài trang nhóm thì theo nhóm mình làm trưởng gần hạn nhất
  const openPid = (path.match(/^\/(?:projects|bai-nhom)\/([^/?]+)/) || [])[1];
  const planPid = (mine.find(p => p.id === openPid) || mine.find(p => p.leaderId === user.id))?.id;
  const active = p => (p === "/" ? path === "/" || path === "/app/education" : p === "/projects" ? GROUP_PATHS.some(x => path.startsWith(x)) : path.startsWith(p));
  // Nhóm đang chọn: nhóm đang mở, không thì nhóm chọn gần nhất (chọn ở ô "Chuyển nhóm" góc trên bên phải)
  return (
    <aside className="e-side">
      <button className="e-brand" onClick={() => navigate("/app/education")} title="ONTA Education – Hôm nay">
        <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><path d="M20 6L2 15l18 9 18-9z" fill="#ffffff" /><path d="M9 21v8c3.2 3.4 7 5 11 5s7.8-1.6 11-5v-8l-11 5.5z" fill="#9cc0ff" /><path d="M36 16v9" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" /></svg>
        <span><b>ONTA</b><small>Education</small></span>
      </button>
      {/* Cấu trúc ONTA Workspace V4: mục chính → Không gian nhóm (mục con của nhóm đang chọn) → Không gian riêng */}
      <nav className="e-nav" aria-label="Điều hướng chính">
        {[["/", "home", "Trang chủ"], ["/tasks", "task", "Việc của tôi", need], ["/calendar", "calendar", "Lịch của tôi"], ["/thong-bao", "bell", "Thông báo"]].filter(([to]) => !(teacherOnly && to === "/tasks")).map(([to, icon, label, n]) => (
          <div key={to} className="e-nav-i"><button className={active(to) ? "on" : ""} aria-current={active(to) ? "page" : undefined} onClick={() => navigate(target(to))}><Icon name={icon} /><span>{label}</span>{n > 0 && <em>{n}</em>}</button></div>
        ))}
        <div className="e-sec">Không gian nhóm</div>
        <div className="e-nav-i"><button className={active("/projects") ? "on" : ""} onClick={() => navigate("/projects")}><Icon name="group" /><span>Nhóm của tôi</span></button></div>
        <div className="e-sec">Không gian riêng</div>
        {[["/tasks", "task", "Công việc cá nhân"], ["/docs", "docs", "Tài liệu"], ["/study", "tools", "Tiện ích học tập"], isTeacher && ["/teacher", "teacher", "Giảng viên"]].filter(Boolean).filter(([to]) => !(teacherOnly && to === "/study")).map(([to, icon, label]) => (
          <div key={"p" + to} className="e-nav-i"><button className={to !== "/tasks" && active(to) ? "on" : ""} onClick={() => navigate(to)}><Icon name={icon} /><span>{label}</span>{to === "/docs" && unreadDocs > 0 && <em>{unreadDocs}</em>}</button></div>
        ))}
      </nav>
      {!teacherOnly && planPid && <SidebarPlan key={planPid} projectId={planPid} />}
      <button className={`e-theme ${path === "/account" ? "on" : ""}`} onClick={() => navigate("/account")}><Icon name="gear" /><b>Cài đặt</b></button>
      <BottomNav items={nav} active={active} />
    </aside>
  );
}

// Chế độ tối: nhớ lựa chọn trên máy này
function useTheme() {
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem("onta_theme") || "light"; } catch { return "light"; } });
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("onta_theme", theme); } catch { /* bỏ qua */ } }, [theme]);
  return [theme, () => setTheme(t => (t === "dark" ? "light" : "dark"))];
}

// Ảnh đại diện góc trên: tài khoản, bảng giá, quản trị, đăng xuất
export function AccountMenu({ v4 = null }) {
  const { user, actions, mode, backend, projects, educator, eduMode, setEduMode } = useApp();
  const showAdmin = useShowAdmin();
  const [menu, setMenu] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const isLeader = projects.some(p => roleOf(p, user.id) === "leader");
  const own = useViewMode(user.id, isLeader);
  const [view, setView] = v4 ? [v4.view, v4.setView] : own; // v4: chỉ bản demo V4
  const { path } = useRoute();
  const home = path === "/" || path === "/app/education";
  const menuRef = useRef(null);
  useEffect(() => {
    const close = e => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenu(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <div className="e-me" ref={menuRef}>
      {mode === "demo" && <span className="e-demo">Demo</span>}
      <div className="e-me-box">
        <button className="e-me-btn" onClick={() => setMenu(m => !m)} aria-label="Tài khoản" aria-expanded={menu}>
          <Avatar name={user.name} id={user.id} size={40} />
          <span className="e-me-t"><b>{user.name}</b><small>{view === "gv" ? "Giảng viên" : view === "leader" ? "Nhóm trưởng" : view === "me" ? "Sinh viên" : isLeader || v4 ? "Thành viên" : "Sinh viên"}</small></span>
          <span className="e-me-caret" aria-hidden="true">⌄</span>
        </button>
        {(v4?.setView || (!v4 && isLeader && home)) && (
          <div className="e-view" role="radiogroup" aria-label="Góc nhìn trang Hôm nay">
            {[["member", "Thành viên"], ["leader", "Nhóm trưởng"]].map(([id, t]) => <button key={id} role="radio" aria-checked={view === id} className={view === id ? "on" : ""} onClick={() => setView(id)}>{t}</button>)}
          </div>
        )}
      </div>
      {menu && (
        <div className="e-menu">
          <div className="e-menu-h"><b>{user.name}</b><small>{user.email}</small></div>
          {mode === "demo" && backend.demoUsers().map(u => (
            <button key={u.id} className={u.id === user.id ? "on" : ""} onClick={() => { setMenu(false); clearGoing(); actions.signInDemo(u.id); navigate("/app/education"); }}>
              <Avatar name={u.name} id={u.id} size={26} /><span>{u.name}<small>{u.hint || u.email}</small></span>
            </button>
          ))}
          {mode === "demo" && <button onClick={() => { if (!window.confirm("Khôi phục dữ liệu mẫu? Mọi thay đổi trong bản demo sẽ bị xoá và ngày tháng được tính lại theo hôm nay.")) return; setMenu(false); actions.resetDemo().then(() => navigate("/auth/education")); }}><span className="e-ic acc">↺</span><span>Khôi phục dữ liệu mẫu<small>Làm mới ngày tháng theo hôm nay</small></span></button>}
          {educator && <button onClick={() => { const on = view === "gv" || eduMode !== "student"; setMenu(false); setEduMode(on ? "student" : "teacher"); navigate(on ? "/" : "/giang-vien"); }}><span className="e-ic acc">⇄</span><span>{view === "gv" || eduMode !== "student" ? "Sang trang sinh viên" : "Sang trang giảng viên"}</span></button>}
          <button onClick={() => { setMenu(false); navigate("/account"); }}><span className="e-ic acc">⚙️</span><span>Cài đặt tài khoản</span></button>
          <button onClick={toggleTheme}><span className="e-ic acc">{theme === "dark" ? "☀" : "☾"}</span><span>{theme === "dark" ? "Chế độ sáng" : "Chế độ tối"}</span></button>
          <button onClick={() => { setMenu(false); navigate("/bang-gia"); }}><span className="e-ic acc">💎</span><span>Các gói ONTA</span></button>
          <button onClick={() => { setMenu(false); navigate("/account?focus=tx"); }}><span className="e-ic acc">🧾</span><span>Lịch sử giao dịch</span></button>
          {showAdmin && <button onClick={() => { setMenu(false); navigate("/admin"); }}><span className="e-ic acc">🛡️</span><span>Trang quản trị</span></button>}
          <button onClick={() => { setMenu(false); actions.signOut(); navigate("/"); }}><span className="e-ic">⎋</span><span>Đăng xuất</span></button>
        </div>
      )}
    </div>
  );
}

export function NotificationBell() {
  const items = useNotifications();
  const { user } = useApp();
  const seenable = items.filter(i => i.seenable);
  const need = items.filter(i => i.tier === "urgent" || i.tier === "action").length;
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  return (
    <div className="dropdown-wrap" ref={ref}>
      <button className="icon-btn" title="Thông báo" aria-label="Thông báo" onClick={() => setOpen(o => !o)}>
        <Glyph name="bell" size={22} stroke={1.8} />
        {need > 0 && <span className="e-bell-n" title="Khẩn cấp + cần hành động">{need > 9 ? "9+" : need}</span>}
      </button>
      {open && (
        <div className="dropdown">
          <div className="account-menu-title notif-head">Thông báo ({items.length}){seenable.length > 0 && <button onClick={() => markSeen(user.id, seenable.map(i => i.id))}>Đánh dấu đã xem</button>}</div>
          {items.length === 0 && <div className="empty" style={{ padding: 18 }}>Không có gì cần xử lý. Tuyệt vời!</div>}
          <div className="dropdown-scroll">
            {TIERS.map(([tier, label]) => [tier, label, items.filter(i => i.tier === tier)]).map(([tier, label, list]) => list.length > 0 && (
              <div key={tier}>
                <div className={`notif-group t-${tier}`}>{label} ({list.length})</div>
                {list.map(i => (
                  <button key={i.id} className="notif-item" title={i.count > 1 ? i.parts.join("\n") : ""} onClick={() => { setOpen(false); const ids = [i.id, ...(i.digest || []).map(x => x.id)]; const sn = items.filter(x => x.seenable).map(x => x.id); if (i.seenable || i.digest) markSeen(user.id, ids.filter(x => sn.includes(x) || x === i.id)); navigate(i.go); }}>
                    <span className={`risk-dot t-${tier}`} />
                    <span>
                      <span className="notif-title">{i.title}</span>
                      <span className="notif-meta">{i.meta}</span>
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Tìm nhanh toàn app (Ctrl K / ⌘K): nhóm, công việc, đề tài & tài liệu
function SearchPalette({ onClose }) {
  const { projects, tasksByProject, announcements, openModal } = useApp();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const term = q.trim().toLowerCase();
  const results = useMemo(() => {
    const has = (...xs) => !term || xs.join(" ").toLowerCase().includes(term);
    const out = [];
    for (const p of projects) {
      if (has(p.name, p.course)) out.push({ id: `p${p.id}`, icon: "▣", title: p.name, meta: p.course || "Nhóm", go: () => navigate(`/projects/${p.id}`) });
      for (const t of tasksByProject[p.id] || []) {
        if (has(t.title, t.expectedOutput, memberName(p, t.assigneeId))) out.push({ id: `t${t.id}`, icon: "✓", title: t.title, meta: `${p.name} · ${memberName(p, t.assigneeId)} · ${dueLabel(t.dueDate)}`, go: () => openModal("taskDetail", { projectId: p.id, taskId: t.id }) });
      }
    }
    for (const a of announcements) if (has(a.title, a.body, ...(a.links || []).map(l => l.name))) out.push({ id: `a${a.id}${a.projectId}`, icon: "❐", title: a.title, meta: `${a.byName} · ${a.projectName}`, go: () => navigate("/docs") });
    const pages = [["/", "⌂", "Hôm nay"], ["/tasks", "✓", "Việc của tôi"], ["/projects", "◍", "Nhóm của tôi"], ["/calendar", "▦", "Lịch & Deadline"], ["/docs", "❐", "Tài liệu"], ["/study", "▣", "Tiện ích học tập"], ["/rescue", "⚑", "Cứu tiến độ"]];
    for (const [path, icon, label] of pages) if (term && has(label)) out.unshift({ id: path, icon, title: label, meta: "Trang", go: () => navigate(path) });
    return out.slice(0, 12);
  }, [term, projects, tasksByProject, announcements, openModal]);

  useEffect(() => setI(0), [term]);
  const pick = r => { onClose(); r.go(); };

  return (
    <div className="modal-backdrop show palette-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="palette" role="dialog" aria-label="Tìm nhanh">
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm việc, nhóm, tài liệu..."
          onKeyDown={e => {
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowDown") { e.preventDefault(); setI(x => Math.min(x + 1, results.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setI(x => Math.max(x - 1, 0)); }
            if (e.key === "Enter" && results[i]) pick(results[i]);
          }} />
        <div className="palette-list">
          {results.length ? results.map((r, k) => (
            <button key={r.id} className={`palette-item ${k === i ? "on" : ""}`} onMouseEnter={() => setI(k)} onClick={() => pick(r)}>
              <i>{r.icon}</i><span><b>{r.title}</b><small>{r.meta}</small></span>
            </button>
          )) : <div className="empty" style={{ padding: 18 }}>Không tìm thấy kết quả.</div>}
        </div>
        <div className="palette-foot"><kbd>↑</kbd><kbd>↓</kbd> chọn · <kbd>Enter</kbd> mở · <kbd>Esc</kbd> đóng</div>
      </div>
    </div>
  );
}

// Trợ giúp: hành trình một bài nhóm trên ONTA, nói ngắn
function HelpButton() {
  const [open, setOpen] = useState(false);
  const [fb, setFb] = useState(false);
  const feedbackOn = useFlag("feedback");
  const ref = useRef(null);
  useEffect(() => {
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <div className="e-help" ref={ref}>
      <button className="e-help-btn" aria-label="Trợ giúp" aria-expanded={open} onClick={() => setOpen(o => !o)}>?</button>
      {open && (
        <div className="e-menu e-help-pop">
          <div className="e-menu-h"><b>Làm bài nhóm trên ONTA</b><small>6 bước, mỗi bước một chỗ</small></div>
          <ol>
            <li><b>Tạo nhóm</b> – người tạo là nhóm trưởng, mời bạn bằng mã 6 ký tự.</li>
            <li><b>Phân công</b> – mỗi việc có người phụ trách, hạn, kết quả cần bàn giao.</li>
            <li><b>Thực hiện</b> – vào Hôm nay / Việc của tôi, bấm “Tiếp tục làm bài”.</li>
            <li><b>Gặp khó khăn?</b> – bấm “Tôi đang gặp khó khăn”, chọn nguyên nhân để nhóm hỗ trợ.</li>
            <li><b>Bàn giao</b> – bấm “Nộp kết quả”, dán link hoặc chọn file.</li>
            <li><b>Duyệt</b> – nhóm trưởng duyệt hoặc yêu cầu sửa kèm nhận xét.</li>
          </ol>
          {!feedbackOn ? null : fb ? <FeedbackForm onDone={() => { setFb(false); setOpen(false); }} /> : <button className="btn btn-soft btn-small fb-open" data-track="help_feedback" onClick={() => setFb(true)}>Góp ý / báo lỗi cho ONTA</button>}
        </div>
      )}
    </div>
  );
}

export default function Layout({ title, subtitle, bare, children }) {
  const { openModal, myTasks, notify, projects, user } = useApp();
  const leadGroups = useMemo(() => [...(user?.id ? [{ kind: "user", id: user.id, name: "Plus cá nhân" }] : []), ...(projects || []).filter(p => p.leaderId === user?.id).map(p => ({ kind: "project", id: p.id, name: p.name }))], [projects, user?.id]);
  const { path, query } = useRoute();
  const phone = usePhone();
  // Đo phản hồi #3 (số thông báo mỗi người / ngày) và #5 (lịch sử dự báo để đối chiếu ngày xong thật)
  const noticeItems = useNotifications();
  useQualityLog(noticeItems);
  const native = phone && PHONE_NATIVE(path) && !query.full;
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const onKey = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearching(s => !s); } };
    const onSearch = () => setSearching(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("onta-search", onSearch);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("onta-search", onSearch); };
  }, []);

  const exportICS = () => {
    const open = myTasks.filter(t => !isDone(t) && t.dueDate && t.dueDate >= todayStr());
    if (!open.length) return notify("Chưa có việc nào sắp tới để xuất.");
    downloadFile("uniplan-deadline.ics", buildICS(open.map(t => ({
      id: t.id, title: `${t.title} (${t.projectName})`, date: t.dueDate,
      description: t.expectedOutput ? `Đầu ra: ${t.expectedOutput}` : ""
    }))), "text/calendar;charset=utf-8");
    notify("Đã tải file lịch. Mở file để thêm vào Google Calendar hoặc Apple Calendar.", "success");
  };

  return (
    <div className={`e-app ${native ? "m-native" : ""}`}>
      <Sidebar />
      <main className="e-main">
        {!native && <div className="e-bar">
          <span className="e-bar-space"><SpaceSwitcher current="education" brand /></span>
          <button className="e-search" onClick={() => setSearching(true)} title="Tìm nhanh (Ctrl K)"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M21 21l-4.3-4.3M11 18a7 7 0 100-14 7 7 0 000 14z" /></svg><span>Tìm kiếm công việc, môn học, nhóm... (Ctrl + K)</span></button>
          <GroupSwitch />
          <NotificationBell />
          <HelpButton />
          <AccountMenu />
        </div>}
        {!bare && !native && (
          <section className="e-head">
            <div className="e-head-t">
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <div className="e-head-a">
              {path === "/projects" && <button className="e-btn ghost hide-mobile" onClick={() => openModal("join")}>Nhập mã nhóm</button>}
              {path === "/calendar" && <button className="e-btn ghost hide-mobile" onClick={exportICS}>Xuất lịch</button>}
              <button className="e-btn ghost" onClick={() => openModal("deadline")}>＋ Deadline</button>
            </div>
          </section>
        )}
        {GROUP_PATHS.includes(path) && !native && <GroupNav path={path} />}
        <RenewNotice groups={leadGroups} />
        {/* Điện thoại: ô nằm dưới lời chào ở trang Hôm nay (MToday) */}
        {!native && <PushPrompt />}
        {/* Trang Hôm nay đã có dải cảnh báo riêng – không lặp hộp lời nhắc */}
        {!(path === "/" || path === "/app/education") && (!native || path === "/tasks") && <NudgeInbox />}
        <div className="e-content">{children}</div>
      </main>
      {searching && <SearchPalette onClose={() => setSearching(false)} />}
    </div>
  );
}
