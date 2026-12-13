// Bảng nhiệm vụ kiểu Notion: 3 chế độ xem (Tất cả · Theo trạng thái · Của tôi), sửa ngay trong ô,
// cột Trạng thái / Người được giao / Hạn chót / Mức độ ưu tiên / Loại nhiệm vụ / Mô tả, dòng "+ nhiệm vụ mới" ở cuối.
// Quyền theo luật dữ liệu: nhóm trưởng sửa mọi ô; người phụ trách chỉ đổi trạng thái Chưa làm / Đang làm / Cần hỗ trợ.
// Nộp bài và duyệt vẫn qua trang làm bài (nút MỞ).
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { STATUS, PRIORITY } from "../lib/constants.js";
import { isDone, memberName, workers } from "../lib/task.js";
import { todayStr } from "../lib/date.js";

export const TASK_TYPES = ["Nghiên cứu", "Viết nội dung", "Phân tích số liệu", "Thiết kế", "Thuyết trình", "Tổng hợp", "Khác"];
const SELF_STATUS = ["todo", "doing", "help"];
const TONE = { todo: "gray", doing: "blue", help: "violet", submitted: "info", changes: "red", approved: "green" };
const PTONE = { high: "red", medium: "amber", low: "green" };
const VIEWS = [["all", "★", "Tất cả nhiệm vụ"], ["status", "◔", "Theo trạng thái"], ["mine", "👤", "Nhiệm vụ của tôi"]];

function Cell({ edit, children, value, onSave, type = "text", placeholder }) {
  const [v, setV] = useState(null);
  if (!edit) return children;
  return (
    <input className="nt-in" type={type} value={v ?? value ?? ""} placeholder={placeholder}
      onChange={e => { setV(e.target.value); if (type === "date") { onSave(e.target.value); setV(null); } }}
      onBlur={() => { if (type !== "date" && v !== null && v !== (value ?? "")) onSave(v.trim()); setV(null); }}
      onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setV(null); e.currentTarget.blur(); } }} />
  );
}

export default function TaskTable({ project, tasks, role }) {
  const { user, actions, openModal } = useApp();
  const [view, setView] = useState("all");
  const [q, setQ] = useState("");
  const [title, setTitle] = useState("");
  const leader = role === "leader";
  const people = workers(project);
  const today = todayStr();
  const save = (t, patch) => actions.updateTask(project, t, patch);
  const canStatus = t => leader ? SELF_STATUS.includes(t.status) : t.assigneeId === user.id && SELF_STATUS.includes(t.status);

  const list = tasks
    .filter(t => view !== "mine" || t.assigneeId === user.id || t.assigneeId === "all")
    .filter(t => !q || `${t.title} ${t.description || ""} ${t.type || ""}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || String(a.dueDate || "9").localeCompare(String(b.dueDate || "9")));

  const add = async () => {
    const t = title.trim();
    if (!t) return;
    setTitle(""); // xoá trước để Enter rồi rời ô không tạo trùng
    await actions.createTask(project, { title: t, assigneeId: view === "mine" ? user.id : "", priority: "medium", status: "todo" });
  };

  const statusPill = t => canStatus(t)
    ? <select className={`nt-pill ${TONE[t.status]}`} value={t.status} onChange={e => save(t, { status: e.target.value })}>{SELF_STATUS.map(s => <option key={s} value={s}>{STATUS[s].label}</option>)}</select>
    : <span className={`nt-pill ${TONE[t.status] || "gray"}`}>{STATUS[t.status]?.label || t.status}</span>;
  const who = t => (t.assigneeId === "all" ? "Cả nhóm" : t.assigneeId ? memberName(project, t.assigneeId) : "");

  return (
    <div className="nt">
      <div className="nt-bar">
        <div className="nt-views" role="tablist">
          {VIEWS.map(([id, ic, label]) => <button key={id} role="tab" aria-selected={view === id} className={view === id ? "on" : ""} onClick={() => setView(id)}><i>{ic}</i>{label}</button>)}
        </div>
        <div className="nt-tools">
          <input className="nt-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm nhiệm vụ…" aria-label="Tìm nhiệm vụ" />
          {leader && <button className="nt-new" onClick={() => openModal("taskForm", { project })}>Mới</button>}
        </div>
      </div>

      {view === "status" ? (
        <div className="nt-board">
          {Object.entries(STATUS).map(([s, info]) => {
            const col = list.filter(t => t.status === s);
            return (
              <div key={s} className="nt-col">
                <div className="nt-colh"><span className={`nt-pill ${TONE[s]}`}>{info.label}</span><small>{col.length}</small></div>
                {col.map(t => (
                  <button key={t.id} className="nt-card" onClick={() => navigate(`/viec/${project.id}/${t.id}`)}>
                    <b>{t.title}</b>
                    <div>{who(t) && <span className="nt-chip">{who(t)}</span>}{t.priority && <span className={`nt-pill ${PTONE[t.priority]}`}>{PRIORITY[t.priority]?.label}</span>}</div>
                    {t.dueDate && <small className={t.dueDate < today && !isDone(t) ? "nt-late" : ""}>{t.dueDate.split("-").reverse().join("/")}</small>}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="nt-wrap">
          <table className="nt-table">
            <thead><tr><th>Tên nhiệm vụ</th><th>Trạng thái</th><th>Người được giao</th><th>Hạn chót</th><th>Mức độ ưu tiên</th><th>Loại nhiệm vụ</th><th>Mô tả</th></tr></thead>
            <tbody>
              {list.map(t => (
                <tr key={t.id} className={isDone(t) ? "done" : ""}>
                  <td className="nt-title">
                    <Cell edit={leader} value={t.title} onSave={v => v && save(t, { title: v })}><b>{t.title}</b></Cell>
                    <button className="nt-open" onClick={() => navigate(`/viec/${project.id}/${t.id}`)}>MỞ</button>
                  </td>
                  <td>{statusPill(t)}</td>
                  <td>{leader && !isDone(t)
                    ? <select className="nt-sel" value={t.assigneeId || ""} onChange={e => save(t, { assigneeId: e.target.value })}><option value="">– Chưa giao –</option><option value="all">Cả nhóm</option>{people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                    : who(t) || <span className="nt-mute">Chưa giao</span>}</td>
                  <td className={t.dueDate && t.dueDate < today && !isDone(t) ? "nt-late" : ""}>
                    <Cell edit={leader} type="date" value={t.dueDate} onSave={v => save(t, { dueDate: v })}>{t.dueDate ? t.dueDate.split("-").reverse().join("/") : ""}</Cell>
                  </td>
                  <td>{leader
                    ? <select className={`nt-pill ${PTONE[t.priority] || "gray"}`} value={t.priority || "medium"} onChange={e => save(t, { priority: e.target.value })}>{Object.entries(PRIORITY).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</select>
                    : <span className={`nt-pill ${PTONE[t.priority] || "gray"}`}>{PRIORITY[t.priority]?.label || "Vừa"}</span>}</td>
                  <td>{leader
                    ? <select className="nt-sel" value={t.type || ""} onChange={e => save(t, { type: e.target.value })}><option value="">–</option>{TASK_TYPES.map(x => <option key={x}>{x}</option>)}</select>
                    : t.type ? <span className="nt-chip">{t.type}</span> : null}</td>
                  <td className="nt-desc"><Cell edit={leader} value={t.description} placeholder="Ghi chú…" onSave={v => save(t, { description: v })}><span title={t.description}>{t.description}</span></Cell></td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={7} className="nt-mute nt-empty">{q ? "Không tìm thấy nhiệm vụ." : "Chưa có nhiệm vụ."}</td></tr>}
            </tbody>
          </table>
          {leader && (
            <div className="nt-add">
              <span>＋</span>
              <input value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === "Enter" && add()} onBlur={add} placeholder="nhiệm vụ mới" aria-label="Thêm nhiệm vụ mới" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
