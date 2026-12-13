// Việc của tôi (theo thiết kế): 5 thẻ số · bộ lọc môn / nhóm / hạn nộp / tìm kiếm · danh sách chia theo trạng thái
// (Đang làm · Chưa bắt đầu · Chờ duyệt · Đã hoàn thành) · cột phải chi tiết việc đang chọn (Thông tin / Bàn làm bài / Ghi chú / Lịch sử).
// Mọi nút “Bắt đầu / Tiếp tục làm bài” mở trang làm phần việc #/viec/<nhóm>/<việc> (giao diện Free / Plus / Pro theo gói).
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { RowMenu } from "../components/Glyph.jsx";
import { HandoffTimeline } from "../components/TaskDetail.jsx";
import { isDone, lastHandoff, memberName } from "../lib/task.js";
import { rescueState } from "../lib/rescueFlow.js";
import { daysUntil, formatDate, formatDateTime, todayStr } from "../lib/date.js";
import { buildICS } from "../lib/ics.js";
import { downloadFile } from "../lib/utils.js";
import { navigate, useRoute } from "../lib/router.js";
import { pickNextTask } from "../lib/taskFlow.js";
import "./mytasks.css";

// Việc đã bàn giao đúng hạn trên tổng số việc có ngày bàn giao (dùng ở bản điện thoại).
export function onTimeRate(tasks) {
  const known = tasks.filter(t => isDone(t) && t.kind === "group" && lastHandoff(t)?.at);
  if (!known.length) return null;
  return Math.round((known.filter(t => lastHandoff(t).at.slice(0, 10) <= t.dueDate).length / known.length) * 100);
}

const I = {
  list: "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01",
  play: "M7 4.5v15l12-7.5z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2",
  wait: "M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9",
  check: "M5 12.5l4.5 4.5L19 7.5",
  doc: "M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14 3v5h5M9 13h6M9 17h6",
  user: "M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  cal: "M7 3v4M17 3v4M4 9h16M6 5h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
  note: "M21 12a8 8 0 0 1-11.7 7.1L4 20l1-4.6A8 8 0 1 1 21 12z",
  search: "M21 21l-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z",
  down: "M6 9l6 6 6-6",
  star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 12.5a.5.5 0 1 0 0-1 .5.5 0 0 0 0 1z",
  gauge: "M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM12 12l4-4",
  box: "M4 4h16v16H4zM8 12l3 3 5-6",
  hist: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2",
  ext: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  x: "M6 6l12 12M18 6L6 18",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4",
  alert: "M12 9v4M12 17h.01M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  plus: "M12 5v14M5 12h14"
};
const Ic = ({ d, s = 18 }) => <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

const SECTIONS = [
  { id: "doing", label: "Đang làm", tone: "blue", fn: t => !isDone(t) && ["doing", "changes", "help"].includes(t.status) },
  { id: "todo", label: "Chưa bắt đầu", tone: "orange", fn: t => !isDone(t) && (t.kind === "personal" || t.status === "todo") },
  { id: "submitted", label: "Chờ duyệt", tone: "violet", fn: t => !isDone(t) && t.status === "submitted" },
  { id: "done", label: "Đã hoàn thành", tone: "green", fn: t => isDone(t) }
];
const DUE = [["", "Hạn nộp: Tất cả"], ["late", "Đã quá hạn"], ["today", "Hôm nay"], ["week", "Trong 7 ngày"], ["later", "Sau 7 ngày"]];
const key = t => `${t.kind}:${t.id}`;
const ago = iso => {
  if (!iso) return "";
  const d = new Date(iso), now = new Date();
  const hm = d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return `Hôm nay, ${hm}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `Hôm qua, ${hm}`;
  return formatDateTime(iso);
};
const dueNote = t => {
  if (!t.dueDate) return "";
  if (isDone(t) || t.status === "submitted") return "";
  const n = daysUntil(t.dueDate);
  return n < 0 ? `Quá hạn ${-n} ngày` : n === 0 ? "Hôm nay" : `Còn ${n} ngày`;
};

export default function MyTasks() {
  const { myTasks, projects, tasksByProject, forecasts, openModal, actions, notify, user, backend } = useApp();
  const { query } = useRoute();
  const today = todayStr();
  const [course, setCourse] = useState("");
  const [group, setGroup] = useState("");
  const [due, setDue] = useState("");
  const [q, setQ] = useState("");
  const [only, setOnly] = useState(SECTIONS.some(s => s.id === query.filter) ? query.filter : "");
  const [shut, setShut] = useState({});
  const [more, setMore] = useState({});
  const [sel, setSel] = useState(null); // key của việc đang mở ở cột phải
  const [closed, setClosed] = useState(false);
  const [tab, setTab] = useState("info");
  const [notes, setNotes] = useState({});
  useEffect(() => backend.watchTaskNotes?.(user.id, setNotes, () => setNotes({})), [backend, user.id]);

  const projOf = t => projects.find(p => p.id === t.projectId);
  const realOf = t => (t.kind === "group" ? (tasksByProject[t.projectId] || []).find(x => x.id === t.id) || t : t);
  const courseOf = t => projOf(t)?.course || "";
  const courses = useMemo(() => [...new Set(myTasks.map(courseOf).filter(Boolean))], [myTasks, projects]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => [...new Set(myTasks.filter(t => t.kind === "group").map(t => t.projectName).filter(Boolean))], [myTasks]);
  const next = pickNextTask(myTasks, today)?.task;
  const pctOf = t => {
    if (isDone(t) || t.status === "submitted") return 100;
    const cl = realOf(t).checklist || [];
    if (cl.length) return Math.round((cl.filter(c => c.done).length / cl.length) * 100);
    return t.kind === "group" ? Math.round((forecasts?.[t.projectId]?.tasks?.[t.id]?.progress || 0) * 100) : 0;
  };

  const match = t => {
    if (course && courseOf(t) !== course) return false;
    if (group && t.projectName !== group) return false;
    if (q.trim() && !`${t.title} ${t.projectName || ""} ${t.expectedOutput || ""}`.toLowerCase().includes(q.trim().toLowerCase())) return false;
    if (due) {
      if (!t.dueDate) return false;
      const n = daysUntil(t.dueDate);
      if (due === "late" && !(n < 0 && !isDone(t) && t.status !== "submitted")) return false;
      if (due === "today" && n !== 0) return false;
      if (due === "week" && !(n >= 0 && n <= 7)) return false;
      if (due === "later" && !(n > 7)) return false;
    }
    return true;
  };
  const sortIn = (a, b) => (next && key(a) === key(next) ? -1 : next && key(b) === key(next) ? 1 : 0) || String(a.dueDate || "9999").localeCompare(String(b.dueDate || "9999"));
  const filtered = myTasks.filter(match);
  const bySec = SECTIONS.map(s => ({ ...s, list: filtered.filter(s.fn).sort(s.id === "done" ? (a, b) => String(b.dueDate).localeCompare(String(a.dueDate)) : sortIn) }));
  const count = id => myTasks.filter(SECTIONS.find(s => s.id === id).fn).length;
  const hasFilter = course || group || due || q.trim() || only;

  // Cột phải: mặc định là việc nên làm tiếp (đánh dấu “Được ưu tiên hôm nay”)
  useEffect(() => {
    if (closed) return;
    if (sel && myTasks.some(t => key(t) === sel)) return;
    const first = next || myTasks.find(t => !isDone(t)) || myTasks[0];
    setSel(first ? key(first) : null);
  }, [myTasks, next, sel, closed]);
  const cur = myTasks.find(t => key(t) === sel) || null;
  const pick = (t, tb = "info") => { setSel(key(t)); setClosed(false); setTab(tb); if (window.innerWidth < 1100) setTimeout(() => document.querySelector(".vt-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); };

  const work = (t, extra = "") => navigate(`/viec/${t.projectId}/${t.id}${extra}`);
  const exportOne = t => {
    downloadFile("onta-deadline.ics", buildICS([{ id: t.id, title: `${t.title}${t.projectName ? ` (${t.projectName})` : ""}`, date: t.dueDate, description: t.expectedOutput ? `Đầu ra: ${t.expectedOutput}` : "" }]), "text/calendar;charset=utf-8");
    notify("Đã tải file lịch – mở file để thêm vào Google Calendar / Apple Calendar.", "success");
  };
  // Nút chính của mỗi việc
  const primaryOf = t => {
    if (t.kind === "personal") return isDone(t) ? { label: "Mở lại", fn: () => actions.togglePersonal(t), soft: true } : { label: "Đánh dấu xong", fn: () => actions.togglePersonal(t) };
    if (isDone(t)) return { label: "Xem kết quả", icon: I.list, fn: () => work(t), soft: true };
    if (t.status === "submitted") return { label: "Xem bài đã nộp", icon: I.ext, fn: () => work(t), soft: true };
    if (t.status === "todo") return { label: "Bắt đầu làm bài", icon: I.play, fn: () => work(t) };
    if (t.status === "changes") return { label: "Sửa bài", icon: I.play, fn: () => work(t) };
    return next && key(next) === key(t) ? { label: "Tiếp tục làm bài", icon: I.play, fn: () => work(t) } : { label: "Tiếp tục", icon: I.play, fn: () => work(t), soft: true };
  };
  const chipOf = t => {
    if (t.kind === "group" && t.rescue?.proposal?.to === user.id && t.rescue.state === "handover_wait") return { cls: "info", icon: I.bell, text: "Đề nghị bạn tiếp nhận" };
    if (isDone(t)) return { cls: "ok", icon: I.check, text: "Đã hoàn thành" };
    if (t.status === "submitted") return { cls: "violet", icon: I.wait, text: "Đã nộp · Chờ nhóm trưởng duyệt" };
    if (t.status === "changes") return { cls: "bad", icon: I.alert, text: "Cần sửa theo góp ý" };
    if (t.status === "help") return { cls: "bad", icon: I.alert, text: "Đã báo cần hỗ trợ" };
    const st = t.kind === "group" ? rescueState(t, today) : null;
    if (st === "risk") return { cls: "bad", icon: I.alert, text: "Có nguy cơ trễ" };
    if (t.dueDate && daysUntil(t.dueDate) < 0) return { cls: "bad", icon: I.alert, text: `Quá hạn ${-daysUntil(t.dueDate)} ngày` };
    if (next && key(next) === key(t)) return { cls: "warn", icon: I.star, text: "Được ưu tiên hôm nay" };
    if (t.kind === "personal") return { cls: "gray", icon: I.cal, text: "Việc cá nhân" };
    return null;
  };
  const ownerOf = t => (t.kind === "personal" ? "Cá nhân" : t.assigneeId === "all" ? "Cả nhóm" : t.assigneeId === user.id ? "Cá nhân" : memberName(projOf(t) || { members: [] }, t.assigneeId));
  const menuOf = t => (t.kind === "personal"
    ? [[isDone(t) ? "Mở lại" : "Đánh dấu xong", () => actions.togglePersonal(t)], t.dueDate && ["Thêm vào lịch (.ics)", () => exportOne(t)], ["Xoá", () => { if (window.confirm(`Xoá “${t.title}”?`)) actions.deletePersonal(t.id); }, true]]
    : [["Mở trang làm bài", () => work(t)], !isDone(t) && t.status !== "submitted" && ["Cập nhật tiến độ", () => work(t, "?capnhat=1")], !isDone(t) && t.status !== "submitted" && ["Gặp khó khăn?", () => work(t, "?kho=1")], ["Mở nhóm", () => navigate(`/projects/${t.projectId}`)], t.dueDate && ["Thêm vào lịch (.ics)", () => exportOne(t)]]);

  return (
    <div className="vt">
      <div className="vt-main">
        <header className="vt-head">
          <div><h1>Việc của tôi</h1><p>Quản lý, thực hiện và theo dõi toàn bộ công việc được giao.</p></div>
          <button className="btn btn-outline btn-small" onClick={() => openModal("deadline")}><Ic d={I.plus} s={16} />Thêm việc cá nhân</button>
        </header>

        <div className="vt-filters">
          <label className="vt-search"><Ic d={I.search} s={17} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm công việc..." aria-label="Tìm công việc" />{q && <button aria-label="Xoá tìm kiếm" onClick={() => setQ("")}><Ic d={I.x} s={14} /></button>}</label>
        </div>

        {!myTasks.length ? (
          <section className="vt-empty">
            <b>Bạn chưa có công việc nào</b>
            <p>Khi nhóm trưởng giao việc, việc sẽ hiện ở đây – bấm vào là bắt đầu làm bài ngay. Bạn cũng có thể tự tạo nhóm hoặc thêm việc cá nhân.</p>
            <div><button className="btn btn-primary btn-small" onClick={() => navigate("/projects")}>Vào nhóm của tôi</button><button className="btn btn-outline btn-small" onClick={() => openModal("deadline")}>Thêm việc cá nhân</button></div>
          </section>
        ) : (
          <>
            {hasFilter && <p className="vt-filtered">Đang lọc: {filtered.filter(t => !only || SECTIONS.find(s => s.id === only).fn(t)).length} công việc · <button onClick={() => { setCourse(""); setGroup(""); setDue(""); setQ(""); setOnly(""); }}>Bỏ lọc</button></p>}
            {bySec.filter(s => !only || s.id === only).map(s => {
              const open = !shut[s.id];
              const lim = s.id === "done" && !more[s.id] ? 5 : 999;
              return (
                <section key={s.id} className={`vt-sec ${s.tone}`}>
                  <button className="vt-sec-h" aria-expanded={open} onClick={() => setShut(x => ({ ...x, [s.id]: open }))}><Ic d={I.down} s={18} /><b>{s.label} ({s.list.length})</b></button>
                  {open && (s.list.length ? (
                    <ul className="vt-list">
                      {s.list.slice(0, lim).map(t => {
                        const chip = chipOf(t), pr = primaryOf(t), pct = pctOf(t), note = dueNote(t);
                        return (
                          <li key={key(t)} className={`vt-card ${sel === key(t) && !closed ? "on" : ""}`} onClick={() => pick(t)}>
                            <span className="vt-ic"><Ic d={I.doc} s={22} /></span>
                            <div className="vt-body">
                              <div className="vt-top">
                                <b className={isDone(t) ? "done" : ""}>{t.title}</b>
                                {chip && <em className={`vt-chip ${chip.cls}`}><Ic d={chip.icon} s={13} />{chip.text}</em>}
                              </div>
                              <small className="vt-sub">{[...new Set([courseOf(t), t.kind === "group" ? t.projectName : "Việc cá nhân"].filter(Boolean))].join(" · ")}</small>
                              <div className="vt-meta">
                                <span><Ic d={I.user} s={15} />{ownerOf(t)}</span>
                                {t.dueDate && <span className={note.startsWith("Quá") ? "late" : ""}><Ic d={I.cal} s={15} />{formatDate(t.dueDate)}{note && ` (${note})`}</span>}
                                <span className="vt-prog"><i><em style={{ width: `${pct}%` }} className={pct === 100 ? "full" : ""} /></i>{pct}%</span>
                                <span className="vt-acts" onClick={e => e.stopPropagation()}>
                                  <button className={`btn btn-small ${pr.soft ? "btn-outline" : "btn-primary"}`} onClick={pr.fn}>{pr.icon && <Ic d={pr.icon} s={15} />}{pr.label}</button>
                                  <button className={`btn btn-small btn-outline ${notes[t.id]?.text ? "has" : ""}`} onClick={() => pick(t, "note")}><Ic d={I.note} s={15} />Ghi chú</button>
                                  <RowMenu items={menuOf(t)} />
                                </span>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="vt-none">{s.id === "doing" ? "Chưa có việc đang làm." : s.id === "todo" ? "Không có việc nào đang chờ bắt đầu." : s.id === "submitted" ? "Không có bài nào đang chờ duyệt." : "Chưa có việc hoàn thành."}</p>)}
                  {open && s.list.length > lim && <button className="vt-more" onClick={() => setMore(x => ({ ...x, [s.id]: true }))}>Xem thêm {s.list.length - lim} việc</button>}
                </section>
              );
            })}
          </>
        )}
      </div>

      <TaskPanel key={sel || "none"} t={closed ? null : cur} tab={tab} setTab={setTab} onClose={() => setClosed(true)} project={cur ? projOf(cur) : null} real={cur ? realOf(cur) : null}
        primary={cur ? primaryOf(cur) : null} chip={cur ? chipOf(cur) : null} owner={cur ? ownerOf(cur) : ""} pct={cur ? pctOf(cur) : 0} note={notes[cur?.id]?.text || ""} courseOf={courseOf}
        upcoming={myTasks.filter(t => !isDone(t) && t.dueDate && t.dueDate >= today).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 4)} onPick={pick} />
    </div>
  );
}

function TaskPanel({ t, tab, setTab, onClose, project, real, primary, chip, owner, pct, note, courseOf, upcoming, onPick }) {
  const { backend, actions, user, notify } = useApp();
  const group = t?.kind === "group";
  const [draft, setDraft] = useState(undefined);
  useEffect(() => (group ? backend.watchDraft(t.projectId, t.id, d => setDraft(d || null), () => setDraft(null)) : undefined), [backend, group, t?.projectId, t?.id]);
  // Ghi chú riêng: tự lưu sau khi ngừng gõ
  const [text, setText] = useState(note);
  const [noteState, setNoteState] = useState("");
  const timer = useRef(null);
  const dirty = useRef(false);
  useEffect(() => { if (!dirty.current) setText(note); }, [note]);
  const saveNote = async v => {
    try { await backend.saveTaskNote(user.id, t.id, v.slice(0, 4000)); dirty.current = false; setNoteState("Đã lưu"); }
    catch { setNoteState("Chưa lưu được – kiểm tra mạng"); }
  };
  const typeNote = v => { setText(v); dirty.current = true; setNoteState("Đang lưu…"); clearTimeout(timer.current); timer.current = setTimeout(() => saveNote(v), 800); };
  useEffect(() => () => { clearTimeout(timer.current); if (dirty.current && t) backend.saveTaskNote(user.id, t.id, text.slice(0, 4000)).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [step, setStep] = useState("");

  if (!t) {
    return (
      <aside className="vt-panel idle" aria-label="Chi tiết công việc">
        <h2>Hạn nộp sắp tới</h2>
        {upcoming.length ? <ul className="vt-up">{upcoming.map(x => (
          <li key={key(x)}><button onClick={() => onPick(x)}><i><b>{x.dueDate.slice(8, 10)}</b><small>Th{Number(x.dueDate.slice(5, 7))}</small></i><span><b>{x.title}</b><small>{dueNote(x)}{x.projectName ? ` · ${x.projectName}` : ""}</small></span></button></li>
        ))}</ul> : <p className="vt-mute">Không có hạn nộp nào sắp tới.</p>}
        <p className="vt-mute">Bấm một công việc ở danh sách để xem chi tiết.</p>
      </aside>
    );
  }

  const done = isDone(t);
  const checklist = real?.checklist || [];
  const canTick = group && project && !done && (t.assigneeId === user.id || t.assigneeId === "all" || project.leaderId === user.id);
  const setChecklist = list => actions.setChecklist(project, real, list);
  const addStep = e => { e.preventDefault(); const v = step.trim(); if (!v) return; setChecklist([...checklist, { id: `k${Date.now()}`, text: v.slice(0, 160), done: false }]); setStep(""); };
  const handoffs = (real?.handoffs || []).slice().reverse();
  const tabs = group ? [["info", "Thông tin"], ["desk", "Bàn làm bài"], ["note", "Ghi chú"], ["hist", "Lịch sử"]] : [["info", "Thông tin"], ["note", "Ghi chú"]];
  const n = t.dueDate ? daysUntil(t.dueDate) : null;
  const openDesk = () => navigate(`/viec/${t.projectId}/${t.id}`);
  const preview = (draft?.text || "").trim();

  return (
    <aside className="vt-panel" aria-label={`Chi tiết: ${t.title}`}>
      <div className="vt-ph">
        <span className="vt-ic"><Ic d={I.doc} s={22} /></span>
        <div><h2>{t.title}</h2><small>{[...new Set([courseOf(t), group ? t.projectName : "Việc cá nhân"].filter(Boolean))].join(" · ")}</small></div>
        <button className="vt-x" aria-label="Đóng chi tiết" onClick={onClose}><Ic d={I.x} s={18} /></button>
      </div>
      {chip && <em className={`vt-chip ${chip.cls} vt-pchip`}><Ic d={chip.icon} s={13} />{chip.text}</em>}
      <div className="vt-tabs" role="tablist">{tabs.map(([id, l]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{l}</button>)}</div>

      <div className="vt-pb">
        {tab === "info" && <>
          <section className="vt-box">
            <h3><Ic d={I.target} s={19} />Đầu ra cần nộp</h3>
            <div className="vt-out">{t.expectedOutput ? <b>{t.expectedOutput}</b> : <span className="vt-mute">{group ? "Nhóm trưởng chưa ghi rõ đầu ra." : "Việc cá nhân – không có đầu ra cần nộp."}</span>}{t.description && <p>{t.description}</p>}</div>
          </section>
          <section className="vt-box vt-facts">
            <div><Ic d={I.user} s={20} /><span><small>Người phụ trách</small><b>{owner}</b></span></div>
            <div><Ic d={I.cal} s={20} /><span><small>Hạn nộp</small><b>{t.dueDate ? formatDate(t.dueDate) : "Chưa đặt"}</b>{dueNote(t) && <em className={n < 0 ? "late" : ""}>({dueNote(t)})</em>}</span></div>
            <div><Ic d={I.gauge} s={20} /><span><small>Tiến độ</small><b>{pct}%</b><i className="vt-bar"><em style={{ width: `${pct}%` }} /></i></span></div>
          </section>
          {group && (
            <section className="vt-box">
              <h3><Ic d={I.box} s={19} />Checklist thực hiện{checklist.length > 0 && <em className="vt-cnt">{checklist.filter(c => c.done).length}/{checklist.length} hoàn thành</em>}</h3>
              {checklist.length ? <ul className="vt-cl">{checklist.map(c => (
                <li key={c.id}><label className={c.done ? "done" : ""}><input type="checkbox" checked={!!c.done} disabled={!canTick} onChange={() => setChecklist(checklist.map(x => (x.id === c.id ? { ...x, done: !x.done } : x)))} /><span>{c.text}</span></label></li>
              ))}</ul> : <p className="vt-mute">Chưa có bước nhỏ. Chia việc thành 3–4 bước để thấy mình đang tới đâu.</p>}
              {canTick && <form className="vt-add" onSubmit={addStep}><input value={step} onChange={e => setStep(e.target.value)} placeholder="+ Thêm bước" aria-label="Thêm bước" maxLength={160} />{step.trim() && <button className="btn btn-soft btn-small">Thêm</button>}</form>}
            </section>
          )}
          {group && (
            <section className="vt-box">
              <h3><Ic d={I.doc} s={19} />Bản nháp gần nhất</h3>
              {draft === undefined ? <span className="ad-skel wide" /> : draft?.words ? (
                <div className="vt-draft"><span className="vt-dic"><Ic d={I.doc} s={20} /></span><span><b>Bản nháp – {t.title}</b><small>Cập nhật: {ago(draft.updatedAt)} · {draft.words} từ</small></span><button className="btn btn-outline btn-small" onClick={openDesk}>Mở bản nháp<Ic d={I.ext} s={14} /></button></div>
              ) : <p className="vt-mute">Chưa có bản nháp. {done || t.status === "submitted" ? "" : <button className="vt-link" onClick={openDesk}>Bắt đầu viết trong trang làm bài →</button>}</p>}
            </section>
          )}
          <section className="vt-box">
            <h3><Ic d={I.note} s={19} />Ghi chú</h3>
            <button className="vt-notep" onClick={() => setTab("note")}><span>{text.trim() ? text.trim().slice(0, 220) : "Chưa có ghi chú. Bấm để ghi lại điều cần nhớ cho việc này."}</span><Ic d={I.edit} s={16} /></button>
          </section>
          {group && (
            <section className="vt-box">
              <h3><Ic d={I.hist} s={19} />Lịch sử nộp bài</h3>
              {handoffs.length ? <ul className="vt-hs">{handoffs.slice(0, 3).map(h => <li key={h.id || h.at}><b>{formatDateTime(h.at)}</b><small>{h.snapshot ? `${h.snapshot.words} từ trong Bàn làm bài` : h.file ? "Nộp file" : h.url ? "Nộp link" : "Đã nộp"}</small></li>)}</ul> : <p className="vt-mute">Chưa có lượt nộp bài nào.</p>}
              {handoffs.length > 3 && <button className="vt-link" onClick={() => setTab("hist")}>Xem tất cả ({handoffs.length})</button>}
            </section>
          )}
        </>}

        {tab === "desk" && group && (
          <section className="vt-box">
            <h3><Ic d={I.doc} s={19} />Bàn làm bài</h3>
            {draft === undefined ? <span className="ad-skel wide" /> : preview ? <>
              <small className="vt-mute">{draft.words} từ · lưu {ago(draft.updatedAt)}{draft.updatedBy && project ? ` bởi ${memberName(project, draft.updatedBy)}` : ""}</small>
              <div className="vt-prev">{preview.slice(0, 900)}{preview.length > 900 ? "…" : ""}</div>
            </> : <p className="vt-mute">Phần này chưa có nội dung. Trang làm bài có sẵn dàn ý, tự lưu, tải file Word và nộp kết quả.</p>}
            <button className="btn btn-primary btn-small" onClick={openDesk}><Ic d={I.play} s={15} />{done || t.status === "submitted" ? "Mở trang làm bài" : preview ? "Tiếp tục làm bài" : "Bắt đầu làm bài"}</button>
          </section>
        )}

        {tab === "note" && (
          <section className="vt-box">
            <h3><Ic d={I.note} s={19} />Ghi chú riêng{noteState && <em className={`vt-cnt ${/Chưa/.test(noteState) ? "bad" : ""}`}>{noteState}</em>}</h3>
            <textarea className="vt-note" rows={8} value={text} onChange={e => typeNote(e.target.value)} placeholder="VD: Ưu tiên phần mô tả vấn đề trước, sau đó trao đổi với nhóm về phạm vi khách hàng." aria-label="Ghi chú riêng" autoFocus maxLength={4000} />
            <small className="vt-mute">Chỉ mình bạn thấy · tự lưu vào tài khoản.{group && " Muốn nhắn cả nhóm: dùng ô Trao đổi với nhóm trong trang làm bài."}</small>
          </section>
        )}

        {tab === "hist" && group && project && real && (
          <section className="vt-box"><h3><Ic d={I.hist} s={19} />Lịch sử nộp & duyệt</h3><HandoffTimeline project={project} task={real} /></section>
        )}
      </div>

      {primary && <button className={`btn vt-cta ${primary.soft ? "btn-outline" : "btn-primary"}`} onClick={() => { primary.fn(); if (t.kind === "personal") notify(isDone(t) ? "Đã mở lại việc" : "Đã đánh dấu xong", "success"); }}>{primary.icon && <Ic d={primary.icon} s={17} />}{primary.label}</button>}
    </aside>
  );
}
