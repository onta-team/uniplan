// Việc của tôi – theo ONTA Workspace V4: gọn, chỉ Danh sách / Kanban + nút thêm nhiệm vụ.
// Bấm việc nhóm → mở trang làm phần việc; bấm việc cá nhân → đánh dấu xong / mở lại.
// (Bản cũ nhiều thẻ số và bộ lọc vẫn nằm ở MyTasks.jsx để đối chiếu.)
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { isDone, memberName } from "../lib/task.js";
import { rescueState } from "../lib/rescueFlow.js";
import { formatShort, todayStr } from "../lib/date.js";

const VIEW_KEY = "onta_tasks_view";

/** Trạng thái hiển thị: [nhãn, màu, cột kanban] */
function statusOf(t, real, today) {
  if (isDone(t)) return [t.kind === "personal" ? "Hoàn thành" : "Đã duyệt", "ok", "done"];
  if (t.kind === "personal") return ["Chưa xong", "gray", "todo"];
  if (t.status === "submitted") return ["Chờ duyệt", "info", "doing"];
  if (t.status === "changes") return ["Cần sửa", "bad", "doing"];
  if (real && rescueState(real, today)) return ["Có rủi ro", "bad", t.status === "todo" ? "todo" : "doing"];
  if (["doing", "help"].includes(t.status)) return ["Đang làm", "gray", "doing"];
  return ["Chưa bắt đầu", "gray", "todo"];
}

export default function MyTasksV4() {
  const { user, myTasks, projects, tasksByProject, openModal, actions } = useApp();
  const [view, setView] = useState(() => { try { return localStorage.getItem(VIEW_KEY) || "list"; } catch { return "list"; } });
  const pick = v => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* bỏ qua */ } };
  const today = todayStr();

  const rows = [...myTasks]
    .sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || String(a.dueDate || "9").localeCompare(String(b.dueDate || "9")))
    .map(t => {
      const p = projects.find(x => x.id === t.projectId);
      const real = t.kind === "group" ? (tasksByProject[t.projectId] || []).find(x => x.id === t.id) || t : t;
      const owner = t.kind === "personal" ? "Cá nhân" : t.assigneeId === "all" ? "Cả nhóm" : memberName(p || { members: {} }, t.assigneeId);
      const [label, tone, col] = statusOf(t, real, today);
      return { t, owner, label, tone, col, due: t.dueDate ? formatShort(t.dueDate) : "Chưa đặt", late: t.dueDate && t.dueDate < today && !isDone(t) && t.status !== "submitted" };
    });

  const open = r => {
    if (r.t.kind === "group") return navigate(`/viec/${r.t.projectId}/${r.t.id}`);
    if (window.confirm(isDone(r.t) ? `Mở lại “${r.t.title}”?` : `Đánh dấu “${r.t.title}” là xong?`)) actions.togglePersonal(r.t);
  };
  const Tag = ({ r }) => <span className={`v4-tag ${r.tone}`}>{r.label}</span>;

  return (
    <div className="v4">
      <div className="v4-eyebrow">ONTA EDUCATION</div>
      <h1 className="v4-h1">Việc của tôi</h1>
      <p className="v4-sub">Công việc của {user.name}</p>

      <div className="v4-bar">
        <div className="v4-toggle" role="tablist" aria-label="Kiểu xem">
          <button role="tab" aria-selected={view === "list"} className={view === "list" ? "on" : ""} onClick={() => pick("list")}>☷ Danh sách</button>
          <button role="tab" aria-selected={view === "board"} className={view === "board" ? "on" : ""} onClick={() => pick("board")}>▥ Kanban</button>
        </div>
        <button className="v4-btn" onClick={() => openModal("deadline")}>+ Nhiệm vụ</button>
      </div>

      {view === "list" ? (
        <div className="v4-card">
          <div className="v4-row v4-head"><span>Tên nhiệm vụ</span><span>Phụ trách</span><span>Deadline</span><span>Trạng thái</span></div>
          {rows.map(r => (
            <button key={`${r.t.kind}:${r.t.id}`} className={`v4-row ${isDone(r.t) ? "done" : ""}`} onClick={() => open(r)}>
              <b>{r.t.title}{r.t.projectName && <small>{r.t.projectName}</small>}</b>
              <span>{r.owner}</span>
              <span className={r.late ? "v4-late" : ""}>{r.due}</span>
              <span><Tag r={r} /></span>
            </button>
          ))}
          {!rows.length && <div className="v4-empty">Không có nhiệm vụ.</div>}
        </div>
      ) : (
        <div className="v4-board">
          {[["todo", "Chưa bắt đầu"], ["doing", "Đang thực hiện"], ["done", "Hoàn thành"]].map(([col, label]) => {
            const list = rows.filter(r => r.col === col);
            return (
              <div key={col} className="v4-col">
                <div className="v4-colh"><b>{label}</b><span>{list.length}</span></div>
                {list.map(r => (
                  <button key={`${r.t.kind}:${r.t.id}`} className="v4-task" onClick={() => open(r)}>
                    <Tag r={r} />
                    <b>{r.t.title}</b>
                    <div><span className="v4-chip">{r.owner}</span><small className={r.late ? "v4-late" : ""}>{r.due}</small></div>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
