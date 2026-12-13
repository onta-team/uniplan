import { usePhone } from "../lib/usePhone.js";
import { MProject, MProjectTasks } from "../mobile/Mobile.jsx";
import { useEffect, useMemo, useState } from "react";
import { SetupCheck } from "../components/SetupCheck.jsx";
import { DueText } from "../components/DueText.jsx";
import { useApp } from "../context/AppContext.jsx";
import { Card, Empty, Progress, StatusBadge, Avatar, ExternalLink, Field } from "../components/ui.jsx";
import { RiskCard, Contribution, printContribution } from "../components/Shared.jsx";
import { HandoffTimeline } from "../components/TaskDetail.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { formatDate, formatShort, formatDateTime, dueLabel, daysUntil, todayStr } from "../lib/date.js";
import { isDone, isOverdue, memberName, roleOf, workers, lastHandoff } from "../lib/task.js";
import { HEALTH_LABEL } from "../lib/risk.js";
import { STATUS, PRIORITY, ROLE, MATERIAL_CATEGORIES } from "../lib/constants.js";
import { track as jt } from "../lib/tracker.js";
import { copyText, uid, normalizeUrl, isValidUrl, linkKind, nowIso } from "../lib/utils.js";
import { RescueRoom, ForecastStrip, FlowStrip } from "../components/Rescue.jsx";
import { MarketBoard, FundCard } from "../components/RescueMarket.jsx";
import TaskSheet from "../components/TaskSheet.jsx";
import TaskTable from "../components/TaskTable.jsx";
import { TierBadge, useGroupPlan } from "../spaces/shared.jsx";
import { StudyEngine, RequirementChecker, LockedFeature } from "../components/PaidTools.jsx";
import { ProjectStudio } from "../components/ProjectStudio.jsx";
import { EmailNudgePanel } from "../components/EmailNudge.jsx";
import { LibraryRoom, ChangeControl } from "../components/LibraryTools.jsx";
import { dissolveImpact, DISSOLVE_DAYS } from "../lib/dissolve.js";
import { FeedbackFix } from "../components/Delivery.jsx";
import { canUse } from "../lib/plans.js";
import { joinModeOf, isLocked } from "../lib/joinGate.js";
import { FileLink } from "../components/FileLink.jsx";
import { GroupOverview } from "../components/GroupOverview.jsx";
import { useMemberReach, ReachChip, ReachSummary } from "../components/MemberReach.jsx";
import { Glyph, RowMenu } from "../components/Glyph.jsx";
import MissionBoard from "../components/MissionBoard.jsx";
import { PulseLine } from "../components/FocusCard.jsx";
import Milestone from "../components/Milestone.jsx";
import ProPanel from "../components/ProPanel.jsx";
import { missionUrl } from "../lib/mission.js";
import { rescueState, RESCUE_STATES, causeOf, detectRisk } from "../lib/rescueFlow.js";

// Rescue 2.0 – điều phối của nhóm trưởng: việc có nguy cơ, nguyên nhân đã xác nhận, đề nghị hỗ trợ / chuyển giao, đang chờ quyết định
const C_RANK = { coord: 0, handover_wait: 1, cause_wait: 2, risk: 3, supported: 4, fixing: 5 };
function Coordination({ project, tasks, role }) {
  const { openModal } = useApp();
  const today = todayStr();
  const rows = tasks.map(t => ({ t, st: rescueState(t, today) })).filter(x => x.st).sort((a, b) => C_RANK[a.st] - C_RANK[b.st]);
  const groups = [
    ["Chờ bạn quyết định", rows.filter(x => x.st === "coord")],
    ["Đang chờ người tiếp nhận xác nhận", rows.filter(x => x.st === "handover_wait")],
    ["Có nguy cơ – chưa rõ nguyên nhân", rows.filter(x => x.st === "risk" || x.st === "cause_wait")],
    ["Đang được hỗ trợ / đang khắc phục", rows.filter(x => x.st === "supported" || x.st === "fixing")]
  ].filter(g => g[1].length);
  const isLeader = role === "leader";
  return (
    <section className="coord">
      <div className="coord-h"><b>{isLeader ? "Điều phối Rescue" : "Rescue của nhóm"}</b><small>{isLeader ? "Bấm một việc để hỗ trợ, điều chỉnh hạn hoặc đề xuất người tiếp nhận." : "Những phần việc đang được nhóm xử lý."}</small></div>
      {groups.length ? groups.map(([title, list]) => (
        <div key={title} className="coord-g">
          <small>{title} ({list.length})</small>
          {list.map(({ t, st }) => (
            <button key={t.id} className="coord-row" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>
              <span className="coord-t"><b>{t.title}</b><small>{memberName(project, t.assigneeId)} · {t.rescue?.cause && st !== "risk" ? causeOf(t.rescue.cause)?.label + (t.rescue.note ? ` – “${t.rescue.note}”` : "") : detectRisk(t, today) || RESCUE_STATES[st].meaning}</small></span>
              <em className={`rs-badge ${RESCUE_STATES[st].tone}`}>{st === "risk" ? "Có nguy cơ" : RESCUE_STATES[st].label}</em>
            </button>
          ))}
        </div>
      )) : <p className="coord-empty">Không có việc nào cần điều phối. Khi thành viên báo khó khăn hoặc việc có nguy cơ trễ, chúng sẽ hiện ở đây.</p>}
    </section>
  );
}

// ================= Tổng quan =================
function Overview({ project, tasks, role }) {
  const { analysis, forecasts, actions, openModal, notify } = useApp();
  const a = analysis[project.id];
  const fc = forecasts[project.id];
  const done = tasks.filter(isDone).length;
  const progress = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const health = HEALTH_LABEL[a.status];
  const upcoming = tasks.filter(t => !isDone(t)).slice(0, 5);
  const [finalUrl, setFinalUrl] = useState(project.finalSubmission?.url || "");
  const isLeader = role === "leader";

  const saveFinal = async () => {
    if (finalUrl && !isValidUrl(finalUrl)) return notify("Link bài nộp không hợp lệ.", "error");
    const finalSubmission = finalUrl ? { url: normalizeUrl(finalUrl), at: nowIso() } : null;
    await actions.updateProject(project, { finalSubmission }, finalUrl ? "đã cập nhật bài nộp cuối cùng" : "đã xoá link bài nộp", finalUrl ? "Đã lưu bài nộp cuối cùng" : "Đã xoá link bài nộp");
  };

  return (
    <>
      <FlowStrip project={project} />
      {fc?.finish && (
        <Card style={{ marginBottom: 18 }} title="Dự báo về đích"
          actions={role !== "teacher" && <button className={`btn btn-small ${fc.onTrack ? "btn-soft" : "btn-primary"}`} onClick={() => navigate(`/projects/${project.id}?tab=rescue`)}>{fc.onTrack ? "Xem chi tiết" : "⚡ Mở phòng cứu hộ"}</button>}>
          <ForecastStrip project={project} forecast={fc} />
        </Card>
      )}
      <Card style={{ marginBottom: 18 }}>
        <div className="mini-stats">
          <div className="mini-stat"><div className="mini-stat-label">Tiến độ (đã duyệt)</div><div className="mini-stat-value">{progress}%</div></div>
          <div className="mini-stat"><div className="mini-stat-label">Việc dự kiến trễ</div><div className="mini-stat-value" style={{ color: fc?.lateCount ? "var(--red)" : "var(--green)" }}>{fc?.lateCount || 0}</div></div>
          <div className="mini-stat"><div className="mini-stat-label">Chờ duyệt</div><div className="mini-stat-value">{a.reviewQueue.length}</div></div>
          <div className="mini-stat"><div className="mini-stat-label">Quá hạn</div><div className="mini-stat-value" style={{ color: tasks.some(t => isOverdue(t)) ? "var(--red)" : "var(--green)" }}>{tasks.filter(t => isOverdue(t)).length}</div></div>
        </div>
        <div className="group-progress-line"><span>Deadline chung: {formatDate(project.deadline)} ({dueLabel(project.deadline)})</span><strong>{done}/{tasks.length} việc</strong></div>
        <Progress value={progress} />
      </Card>

      <div style={{ marginBottom: 18 }}>
        <Card title="Sắp đến hạn" description="Các việc chưa hoàn thành gần nhất.">
          <div className="task-list">
            {upcoming.length ? upcoming.map(t => (
              <div key={t.id} className="task-item clickable" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>
                <span className={`task-dot ${t.status}`} />
                <div className="task-body">
                  <div className="task-name">{t.title}</div>
                  <div className="task-meta"><span>{memberName(project, t.assigneeId)}</span><DueText task={t} names={id => memberName(project, id)} /></div>
                </div>
                <StatusBadge task={t} />
              </div>
            )) : <Empty>Tất cả công việc đã hoàn thành 🎉</Empty>}
          </div>
        </Card>
      </div>

      <Card title="Bài nộp cuối cùng" description="Link bài hoàn chỉnh để cả nhóm và giảng viên cùng theo dõi.">
        <div className="submit-box">
          <div className="submit-status">
            <span>Trạng thái</span>
            {project.finalSubmission?.url
              ? <span className="badge badge-green">Đã nộp · {formatDateTime(project.finalSubmission.at)}</span>
              : <span className="badge badge-gray">Chưa nộp</span>}
          </div>
          {isLeader ? (
            <div className="submit-input">
              <input value={finalUrl} onChange={e => setFinalUrl(e.target.value)} placeholder="Dán link bài nộp cuối cùng..." aria-label="Link bài nộp cuối" />
              <button className="btn btn-primary btn-small" onClick={saveFinal}>Lưu</button>
            </div>
          ) : !project.finalSubmission?.url && <small className="muted">Nhóm trưởng sẽ cập nhật link khi nộp bài.</small>}
          {project.finalSubmission?.url && <div style={{ marginTop: 10 }}><ExternalLink href={project.finalSubmission.url} className="resource-link"><span>↗ Mở bài nộp</span></ExternalLink></div>}
        </div>
      </Card>
    </>
  );
}

// ================= Workspace tài liệu =================
function Workspace({ project, tasks, role }) {
  const { actions, user } = useApp();
  const [form, setForm] = useState({ name: "", url: "", category: MATERIAL_CATEGORIES[0] });
  const [error, setError] = useState("");
  const canEdit = role === "leader" || role === "member";
  const materials = project.materials || [];
  const outputs = tasks.filter(t => lastHandoff(t)).map(t => ({ task: t, h: lastHandoff(t) })).sort((a, b) => (a.h.at < b.h.at ? 1 : -1));

  const add = async e => {
    e.preventDefault();
    setError("");
    if (!isValidUrl(form.url)) return setError("Link không hợp lệ.");
    const item = { id: uid("m"), name: form.name.trim() || linkKind(form.url), url: normalizeUrl(form.url), category: form.category, addedBy: user.id, addedAt: nowIso() };
    await actions.updateProject(project, { materials: [...materials, item] }, `đã thêm tài liệu "${item.name}"`, "Đã thêm tài liệu");
    setForm(f => ({ ...f, name: "", url: "" }));
  };
  const remove = m => {
    actions.trashMaterial(project, m);
  };

  const groups = MATERIAL_CATEGORIES.map(c => [c, materials.filter(m => (m.category || "Khác") === c)]).filter(([, l]) => l.length);

  return (
    <div className="resource-grid" style={{ marginTop: 0 }}>
      <div className="resource-card card">
        <h3 className="resource-title">Kho tài liệu dự án</h3>
        <p className="resource-description">Đề bài, Google Docs/Drive, Canva, tài liệu tham khảo – tất cả ở một chỗ, không trôi trong Zalo.</p>
        {groups.length ? groups.map(([cat, list]) => (
          <div key={cat} style={{ marginBottom: 12 }}>
            <div className="dep-label">{cat}</div>
            <div className="link-list">
              {list.map(m => (
                <div key={m.id} className="resource-link">
                  <a href={m.url} target="_blank" rel="noopener noreferrer"><span>↗ {m.name}</span></a>
                  <span className="resource-meta">{linkKind(m.url)} · {memberName(project, m.addedBy)}</span>
                  {(role === "leader" || m.addedBy === user.id) && <button className="icon-mini" onClick={() => remove(m)} title="Xoá">×</button>}
                </div>
              ))}
            </div>
          </div>
        )) : <Empty>Chưa có tài liệu nào.</Empty>}

        {canEdit && (
          <form className="panel" onSubmit={add}>
            <div className="form-grid">
              <Field label="Link" htmlFor="mt-url" full><input id="mt-url" required value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} placeholder="https://docs.google.com/..." /></Field>
              <Field label="Tên hiển thị" htmlFor="mt-name"><input id="mt-name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Tự đặt theo loại link" /></Field>
              <Field label="Phân loại" htmlFor="mt-cat">
                <select id="mt-cat" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>{MATERIAL_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
              </Field>
            </div>
            {error && <div className="form-error">{error}</div>}
            <button className="btn btn-soft btn-small">+ Thêm liên kết</button>
          </form>
        )}
      </div>

      <div className="resource-card card">
        <h3 className="resource-title">Kết quả đã bàn giao</h3>
        <p className="resource-description">Bản bàn giao mới nhất của từng công việc – dùng để ghép bài và làm bằng chứng đóng góp.</p>
        <div className="link-list">
          {outputs.length ? outputs.map(({ task, h }) => (
            <div key={task.id} className="resource-link">
              {h.url ? <a href={h.url} target="_blank" rel="noopener noreferrer"><span>↗ {task.title}</span></a> : h.file ? <span>{task.title} <FileLink projectId={project.id} file={h.file} /></span> : <span>{task.title} (trong Bàn làm bài)</span>}
              <span className="resource-meta">{memberName(project, h.by)} · {formatShort(h.at.slice(0, 10))}</span>
              <StatusBadge task={task} />
            </div>
          )) : <Empty>Chưa có kết quả nào được bàn giao.</Empty>}
        </div>
      </div>
    </div>
  );
}

// ================= Bàn giao & duyệt =================
function Handoffs({ project, tasks, role }) {
  const { openModal } = useApp();
  const queue = tasks.filter(t => t.status === "submitted");
  const withHistory = tasks.filter(t => (t.handoffs || []).length || (t.reviews || []).length)
    .sort((a, b) => ((lastHandoff(a)?.at || "") < (lastHandoff(b)?.at || "") ? 1 : -1));

  return (
    <>
      <Card style={{ marginBottom: 18 }} title={`Chờ duyệt (${queue.length})`}
        description={role === "leader" ? "Kiểm tra link kết quả, sau đó duyệt hoặc yêu cầu sửa kèm nhận xét." : "Các bài đã bàn giao đang chờ nhóm trưởng duyệt."}>
        <div className="task-list">
          {queue.length ? queue.map(t => {
            const h = lastHandoff(t);
            return (
              <div key={t.id} className="task-item">
                <Avatar name={memberName(project, h?.by)} id={h?.by} size={32} />
                <div className="task-body">
                  <div className="task-name">{t.title}</div>
                  <div className="task-meta">
                    <span>{memberName(project, h?.by)} · {formatDateTime(h?.at)}</span>
                    {h?.note && <span>“{h.note}”</span>}
                  </div>
                </div>
                {h?.url ? <ExternalLink href={h.url}>↗ Xem</ExternalLink> : h?.file ? <FileLink projectId={project.id} file={h.file} /> : <span className="muted">Trong Bàn làm bài</span>}
                {role === "leader" && <button className="btn btn-primary btn-small" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>Duyệt</button>}
              </div>
            );
          }) : <Empty>Không có bài nào đang chờ duyệt.</Empty>}
        </div>
      </Card>

      <Card title="Lịch sử bàn giao" description="Mọi lần nộp và duyệt được lưu lại – minh bạch khi đánh giá đóng góp.">
        {withHistory.length ? withHistory.map(t => (
          <div key={t.id} className="history-block">
            <div className="history-head clickable" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>
              <strong>{t.title}</strong><StatusBadge task={t} />
            </div>
            <HandoffTimeline project={project} task={t} />
          </div>
        )) : <Empty>Chưa có lịch sử bàn giao.</Empty>}
      </Card>
    </>
  );
}

// ================= Cứu tiến độ =================
function Rescue({ project, role }) {
  const { analysis } = useApp();
  const a = analysis[project.id];
  const waiting = a.risks.filter(r => r.code === "WAITING_REVIEW");
  return (
    <>
      <Card style={{ marginBottom: 18 }} title="Phòng cứu hộ"
        description={role === "leader"
          ? "Dự báo ngày về đích, điểm nguy cơ của từng việc và kế hoạch cứu 1 chạm."
          : "Việc của bạn ảnh hưởng thế nào tới cả nhóm – cập nhật nhanh để nhóm trưởng kịp xoay xở."}>
        <RescueRoom project={project} />
      </Card>
      {role === "leader" && (
        <Card style={{ marginBottom: 18 }} title="Nhắc qua email" description="Thành viên im lặng thường không mở app – email đưa việc trễ tới tận hộp thư (Gmail / Outlook trường).">
          <EmailNudgePanel project={project} />
        </Card>
      )}
      {role === "leader" && waiting.length > 0 && (
        <Card title={`Đang chờ bạn duyệt (${waiting.length})`} description="Duyệt sớm để thành viên làm tiếp phần sau.">
          <div className="risk-list">{waiting.map(r => <RiskCard key={r.id} project={project} risk={r} />)}</div>
        </Card>
      )}
    </>
  );
}

// ================= Nơi làm việc (V4): khung tiến độ + ô mở từng mục + nhiệm vụ gần đây =================
const RESCUE_TABS = [["rescue", "Tổng quan"], ["market", "Đấu thầu công việc"], ["fund", "Quỹ nhóm"], ["contribution", "Đóng góp"]];
function WorkspaceHome({ project, tasks, role, onTab, invite }) {
  const { openModal } = useApp();
  const [view, setView] = useState("list");
  const today = todayStr();
  const done = tasks.filter(isDone).length;
  const risky = tasks.filter(t => rescueState(t, today)).length;
  const member = role !== "teacher";
  const tiles = [
    ["tasks", "☷", "Nhiệm vụ", "Bảng công việc của cả nhóm"],
    member && ["rescue", "◉", "Cứu tiến độ", risky ? `${risky} nhiệm vụ cần hỗ trợ` : "Chưa có việc cần cứu"],
    ["workspace", "▤", "Tủ tài liệu", "Đề bài, nguồn và báo cáo"],
    ["meetings", "◷", "Cuộc họp", "Lịch họp và trao đổi nhóm"],
    member && ["fund", "▣", "Quỹ nhóm", "Quỹ cứu tiến độ của nhóm"],
    ["contribution", "▥", "Đóng góp", "Công sức thực tế của từng người"]
  ].filter(Boolean);
  const more = [["members", "Thành viên"], ["handoffs", "Bàn giao"], member && ["studio", "Hoàn thiện bài"], member && ["tools", "Công cụ"], ["activity", "Lịch sử hoạt động"]].filter(Boolean);
  const recent = [...tasks].sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || String(a.dueDate || "9").localeCompare(String(b.dueDate || "9"))).slice(0, 10);
  const tag = t => isDone(t) ? ["Đã duyệt", "ok"] : t.status === "submitted" ? ["Chờ duyệt", "info"] : t.status === "changes" ? ["Cần sửa", "bad"] : rescueState(t, today) ? ["Có rủi ro", "bad"] : ["doing", "help"].includes(t.status) ? ["Đang làm", "gray"] : ["Chưa bắt đầu", "gray"];
  return (
    <>
      {invite && <MissionBoard project={project} tasks={tasks} role={role} fresh />}
      <div className="ws-hero">
        <small>{project.course ? project.course.toUpperCase() : "NHÓM HỌC TẬP"}</small>
        <h2>{project.name}</h2>
        {project.description && <p>{project.description}</p>}
        <div className="ws-prog"><span>Tiến độ đầu ra đã duyệt</span><b>{done}/{tasks.length}</b></div>
        <div className="ws-bar"><div style={{ width: `${tasks.length ? (100 * done) / tasks.length : 0}%` }} /></div>
      </div>
      <h3 className="ws-h">Nơi làm việc</h3>
      <div className="ws-tiles">
        {tiles.map(([id, ic, t, d]) => <button key={id} className="ws-tile" onClick={() => onTab(id)}><i>{ic}</i><b>{t}</b><small>{d}</small></button>)}
      </div>
      <div className="ws-more">{more.map(([id, t]) => <button key={id} onClick={() => onTab(id)}>{t}</button>)}</div>
      <h3 className="ws-h">Nhiệm vụ gần đây</h3>
      <div className="v4-bar">
        <div className="v4-toggle" role="tablist" aria-label="Kiểu xem">
          <button role="tab" aria-selected={view === "list"} className={view === "list" ? "on" : ""} onClick={() => setView("list")}>☷ Danh sách</button>
          <button role="tab" aria-selected={view === "board"} className={view === "board" ? "on" : ""} onClick={() => setView("board")}>▥ Kanban</button>
        </div>
        {role === "leader" && <button className="v4-btn" onClick={() => openModal("taskForm", { project })}>+ Nhiệm vụ</button>}
      </div>
      {view === "board" ? (
        <div className="v4-board">
          {[["todo", "Chưa bắt đầu"], ["doing", "Đang thực hiện"], ["done", "Hoàn thành"]].map(([col, label]) => {
            const list = tasks.filter(t => (col === "done" ? isDone(t) : col === "todo" ? !isDone(t) && t.status === "todo" : !isDone(t) && t.status !== "todo"));
            return (
              <div key={col} className="v4-col">
                <div className="v4-colh"><b>{label}</b><span>{list.length}</span></div>
                {list.map(t => { const [l, c] = tag(t); return (
                  <button key={t.id} className="v4-task" onClick={() => navigate(`/viec/${project.id}/${t.id}`)}>
                    <span className={`v4-tag ${c}`}>{l}</span><b>{t.title}</b>
                    <div><span className="v4-chip">{t.assigneeId === "all" ? "Cả nhóm" : t.assigneeId ? memberName(project, t.assigneeId) : "Chưa giao"}</span><small>{t.dueDate ? formatShort(t.dueDate) : ""}</small></div>
                  </button>); })}
              </div>
            );
          })}
        </div>
      ) : (
      <div className="v4-card">
        <div className="v4-row v4-head"><span>Tên nhiệm vụ</span><span>Phụ trách</span><span>Deadline</span><span>Trạng thái</span></div>
        {recent.map(t => { const [l, c] = tag(t); return (
          <button key={t.id} className={`v4-row ${isDone(t) ? "done" : ""}`} onClick={() => navigate(`/viec/${project.id}/${t.id}`)}>
            <b>{t.title}</b><span>{t.assigneeId === "all" ? "Cả nhóm" : t.assigneeId ? memberName(project, t.assigneeId) : "Chưa giao"}</span><span>{t.dueDate ? formatShort(t.dueDate) : "Chưa đặt"}</span><span><span className={`v4-tag ${c}`}>{l}</span></span>
          </button>); })}
        {!recent.length && <div className="v4-empty">Chưa có nhiệm vụ.</div>}
      </div>
      )}
    </>
  );
}

// ================= Cuộc họp (V4): nhóm trưởng tạo lịch họp, cả nhóm xem =================
function Meetings({ project, role }) {
  const { actions } = useApp();
  const [form, setForm] = useState(null);
  const list = [...(project.meetings || [])].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const save = async () => {
    await actions.updateProject(project, { meetings: [...(project.meetings || []), { id: uid("mt"), name: form.name.trim(), at: form.at, note: form.note.trim() }] }, `tạo cuộc họp "${form.name.trim()}"`, "Đã tạo cuộc họp");
    setForm(null);
  };
  const remove = m => actions.updateProject(project, { meetings: (project.meetings || []).filter(x => x.id !== m.id) }, `huỷ cuộc họp "${m.name}"`, "Đã huỷ cuộc họp");
  return (
    <Card title="Cuộc họp" description="Lịch họp và trao đổi của nhóm."
      actions={role === "leader" && !form && <button className="btn btn-primary btn-small" onClick={() => setForm({ name: "", at: "", note: "" })}>+ Tạo cuộc họp</button>}>
      {form && (
        <div className="rs-form" style={{ marginBottom: 14 }}>
          <label>Tên cuộc họp<input autoFocus value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="VD: Kiểm tra tiến độ giữa kỳ" /></label>
          <label>Thời gian<input type="datetime-local" value={form.at} onChange={e => setForm(f => ({ ...f, at: e.target.value }))} /></label>
          <label>Ghi chú / link họp<input value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} placeholder="VD: Google Meet, phòng A2.03" /></label>
          <div className="rs-actions"><button className="btn btn-primary" disabled={!form.name.trim()} onClick={save}>Tạo cuộc họp</button><button className="btn btn-outline" onClick={() => setForm(null)}>Huỷ</button></div>
        </div>
      )}
      {!list.length && !form && <Empty>Chưa có cuộc họp nào.{role === "leader" ? " Bấm “Tạo cuộc họp” để hẹn cả nhóm." : ""}</Empty>}
      {list.map(m => (
        <div key={m.id} className="mk-row">
          <b>{m.name}</b>
          <small>{m.at ? formatDateTime(m.at) : "Chưa đặt giờ"}{m.note ? ` · ${m.note}` : ""}</small>
          {role === "leader" && <button className="btn btn-soft btn-small" onClick={() => remove(m)}>Huỷ</button>}
        </div>
      ))}
    </Card>
  );
}

// ================= Hoạt động =================
function Activity({ project }) {
  const { backend } = useApp();
  const [items, setItems] = useState(null);
  useEffect(() => backend.watchActivity(project.id, setItems, () => setItems([])), [backend, project.id]);
  if (!items) return <Card><Empty>Đang tải...</Empty></Card>;
  return (
    <Card title="Hoạt động gần đây" description="Nhật ký giao việc, bàn giao, duyệt và thay đổi trong nhóm.">
      {items.length ? (
        <ul className="activity">
          {items.map(i => (
            <li key={i.id}><Avatar name={i.byName} id={i.by} size={26} /><span><b>{i.byName}</b> {i.text}</span><time>{formatDateTime(i.at)}</time></li>
          ))}
        </ul>
      ) : <Empty>Chưa có hoạt động.</Empty>}
    </Card>
  );
}

// ================= Bảo vệ nhóm: duyệt người vào, khoá nhóm =================
function JoinGuard({ project }) {
  const { actions, joinRequests } = useApp();
  const reqs = joinRequests[project.id] || [];
  const approve = joinModeOf(project) === "approve";
  const locked = isLocked(project);
  const [busy, setBusy] = useState("");
  const act = (k, fn) => async () => { setBusy(k); try { await fn(); } catch { /* đã báo lỗi */ } finally { setBusy(""); } };
  return (
    <Card style={{ marginBottom: 18 }} className="jg" title="Bảo vệ nhóm"
      description="Người có link / mã mời chỉ thấy tên nhóm, hạn và tên các phần việc (ai đã nhận) để chọn phần – không thấy tài liệu, bài làm, email. Máy chủ kiểm tra, không chỉ ẩn trên giao diện.">
      {reqs.length > 0 && (
        <div className="jg-reqs">
          <h4>Đang chờ bạn duyệt ({reqs.length})</h4>
          {reqs.map(r => (
            <div key={r.uid} className="member-row jg-req">
              <Avatar name={r.name} id={r.uid} size={34} />
              <div className="member-info"><strong>{r.name}{r.role === "teacher" ? " · Giảng viên" : ""}</strong><span>{r.email} · nhập mã {r.code} lúc {formatDateTime(r.at)}</span></div>
              <span className="member-actions">
                <button className="btn btn-primary btn-small" disabled={!!busy} onClick={act("a" + r.uid, () => actions.approveJoin(project, r))}>Đồng ý</button>
                <button className="btn btn-outline btn-small" disabled={!!busy} onClick={act("r" + r.uid, () => actions.rejectJoin(project, r))}>Từ chối</button>
              </span>
            </div>
          ))}
          <p className="jg-tip">Không quen người này? Bấm <b>Từ chối</b> rồi <b>Đổi mã</b> bên dưới để mã cũ hết tác dụng.</p>
        </div>
      )}
      <label className="jg-opt">
        <input type="checkbox" checked={approve} disabled={!!busy || locked} onChange={act("m", () => actions.setJoinGuard(project, { joinMode: approve ? "open" : "approve" }))} />
        <span><b>Duyệt người vào nhóm</b><small>{approve ? "Đang bật: người nhập mã phải chờ bạn đồng ý, trước đó không xem được gì của nhóm." : "Đang tắt: ai có mã là vào nhóm ngay và xem được tài liệu. Nên bật lại."}</small></span>
      </label>
      <label className="jg-opt">
        <input type="checkbox" checked={locked} disabled={!!busy} onChange={act("l", () => actions.setJoinGuard(project, { locked: !locked }))} />
        <span><b>Khoá nhóm</b><small>{locked ? "Đang khoá: không ai vào thêm được, kể cả có mã." : "Bật khi nhóm đã đủ người – không ai vào thêm được, kể cả có mã."}</small></span>
      </label>
    </Card>
  );
}

// ================= Cài đặt & thành viên =================
function Settings({ project, role }) {
  const { actions, user, notify, openModal } = useApp();
  const isLeader = role === "leader";
  const people = Object.entries(project.members || {}).map(([id, m]) => ({ id, ...m }));
  const reach = useMemberReach(people.map(p => p.id), isLeader);

  const copy = async (text, label) => {
    const ok = await copyText(text);
    if (ok && (label === "lời mời" || label === "mã")) jt("invite_sent", { space: "education", meta: label === "mã" ? "code" : "message" });
    notify(ok ? `Đã sao chép ${label}` : "Không sao chép được", ok ? "success" : "error");
  };
  // Lời mời thành viên = link nhận phần (mở là thấy các phần, chọn phần mình làm); giảng viên vẫn dùng mã
  const inviteMessage = (code, kind) => kind === "member" ? `Mời bạn vào nhóm "${project.name}" trên ONTA – mở link để chọn phần bạn làm: ${missionUrl(window.location.origin, code)}` : `Mời thầy/cô xem tiến độ nhóm "${project.name}" trên ONTA.\n1. Mở ${window.location.origin}\n2. Đăng nhập → bấm "Nhập mã nhóm"\n3. Nhập mã: ${code}`;

  return (
    <>
      {isLeader && <JoinGuard project={project} />}
      {isLeader && (
        <div className="resource-grid" style={{ marginTop: 0, marginBottom: 18 }}>
          {[["member", "Mã mời thành viên", project.inviteCode, "Gửi cho bạn cùng nhóm qua Zalo."], ["teacher", "Mã dành cho giảng viên", project.teacherCode, "Giảng viên chỉ xem được tiến độ, không chỉnh sửa."]].map(([kind, label, code, hint]) => (
            <div key={kind} className="card">
              <h3 className="resource-title">{label}</h3>
              <p className="resource-description">{hint}</p>
              <div className="code-box">{code}</div>
              <div className="detail-actions" style={{ marginTop: 12 }}>
                <button className="btn btn-primary btn-small" onClick={() => copy(inviteMessage(code, kind), "lời mời")}>Sao chép lời mời</button>
                <button className="btn btn-outline btn-small" onClick={() => copy(code, "mã")}>Chỉ sao chép mã</button>
                <button className="btn btn-outline btn-small" onClick={() => { if (window.confirm("Tạo mã mới? Mã cũ sẽ không dùng được nữa.")) actions.regenerateCode(project, kind); }}>Đổi mã</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Card style={{ marginBottom: 18 }} title={`Thành viên (${people.length})`}
        actions={isLeader && <button className="btn btn-outline btn-small" onClick={() => openModal("project", { project })}>✎ Sửa thông tin nhóm</button>}>
        {isLeader && <ReachSummary people={people} reach={reach} />}
        {people.map(p => (
          <div key={p.id} className="member-row">
            <Avatar name={p.name} id={p.id} size={34} />
            <div className="member-info"><strong>{p.name}{p.id === user.id ? " (bạn)" : ""}</strong><span>{p.email}</span>{isLeader && <ReachChip project={project} member={p} prefs={reach[p.id]} isLeader={p.id !== user.id} />}</div>
            <span className={`badge ${p.role === "leader" ? "badge-purple" : p.role === "teacher" ? "badge-blue" : "badge-gray"}`}>{ROLE[p.role]}</span>
            {isLeader && p.id !== user.id && (
              <span className="member-actions">
                {p.role === "member" && <button className="btn btn-outline btn-small" onClick={() => { if (window.confirm(`Chuyển quyền nhóm trưởng cho ${p.name}? Bạn sẽ trở thành thành viên.`)) actions.transferLeader(project, p.id); }}>Trao quyền NT</button>}
                <button className="btn btn-danger btn-small" onClick={() => { if (window.confirm(`Xoá ${p.name} khỏi nhóm? Các việc của họ sẽ cần giao lại.`)) actions.removeMember(project, p.id); }}>Xoá</button>
              </span>
            )}
          </div>
        ))}
      </Card>

      <Card title="Vùng nguy hiểm">
        {isLeader ? <DissolveGroup project={project} /> : (
          <button className="btn btn-danger" onClick={() => {
            if (window.confirm(`Rời khỏi "${project.name}"?`)) actions.leaveProject(project).then(() => navigate("/projects"));
          }}>Rời nhóm</button>
        )}
      </Card>
    </>
  );
}

// ================= Trang chi tiết =================
// Giải tán: cho thấy trước sẽ mất gì, gõ đúng tên nhóm mới bấm được
function DissolveGroup({ project }) {
  const { actions, tasksByProject } = useApp();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const impact = dissolveImpact(project, tasksByProject[project.id]);
  if (!open) return <button className="btn btn-danger" onClick={() => setOpen(true)}>Giải tán nhóm</button>;
  const go = async () => {
    setBusy(true);
    try { await actions.dissolveProject(project); navigate("/projects"); }
    catch { setBusy(false); }
  };
  return (
    <div className="dg-box">
      <b>Giải tán “{project.name}”?</b>
      <ul>
        <li>{impact.members} thành viên sẽ không còn thấy nhóm và nhận email báo.</li>
        <li>{impact.tasks} việc, {impact.materials} tài liệu nhóm và lịch sử được giữ {DISSOLVE_DAYS} ngày.</li>
        <li>Trong {DISSOLVE_DAYS} ngày bạn khôi phục được ở trang Nhóm của tôi. Quá hạn, toàn bộ dữ liệu và gói của nhóm bị xoá vĩnh viễn.</li>
      </ul>
      <label htmlFor="dg-name">Gõ đúng tên nhóm để xác nhận</label>
      <input id="dg-name" value={name} onChange={e => setName(e.target.value)} placeholder={project.name} autoComplete="off" />
      <div>
        <button className="btn btn-outline" onClick={() => { setOpen(false); setName(""); }}>Huỷ</button>
        <button className="btn btn-danger" disabled={busy || name !== project.name} onClick={go}>{busy ? "Đang giải tán…" : "Giải tán nhóm"}</button>
      </div>
    </div>
  );
}

// Hai tab gộp để thanh tab không quá dài: [id mục con, nhãn, gói]
const SUBTABS = {
  studio: [["studio", "Sẵn sàng nộp", "Pro"], ["requirements", "Yêu cầu đề bài", "Pro"], ["feedback", "Góp ý giảng viên", "Pro"]],
  tools: [["study", "Ôn tập", "Plus"], ["library", "Thư viện", "Plus"], ["facts", "Số liệu", "Pro"]]
};

export default function ProjectDetail({ id }) {
  const phone = usePhone();
  const { projects, tasksByProject, joinRequests, analysis, forecasts, user, openModal, projectsLoaded, notify, actions } = useApp();
  const { query } = useRoute();
  const project = projects.find(p => p.id === id);
  const tasks = useMemo(() => tasksByProject[id] || [], [tasksByProject, id]);
  const role = project ? roleOf(project, user.id) : null;
  const plan = useGroupPlan("project", id);

  // Đo lường: mở nhóm = có hoạt động hôm nay (tối đa 1 lần / ngày)
  const activeId = project && role !== "teacher" ? project.id : null;
  useEffect(() => { if (activeId) actions.markActive?.(activeId); }, [activeId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!project || !query.task) return;
    // Link mở một việc (thông báo, nhắc việc…) → vào thẳng trang làm phần việc
    if (tasks.some(t => t.id === query.task)) { navigate(`/viec/${id}/${query.task}`, { replace: true }); return; }
    if (!tasks.length) return; // việc chưa tải xong – chờ
    openModal("taskDetail", { projectId: id, taskId: query.task });
    navigate(`/projects/${id}?tab=${query.tab || "overview"}`, { replace: true });
  }, [project, query.task, tasks]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dự án đề tài: vừa tạo nhóm và đã chọn "Tôi làm" → mở đúng phần vừa nhận (việc có order = vị trí phần trong bản nháp)
  useEffect(() => {
    if (!project || query.phan === undefined || !tasks.length) return;
    const t = tasks.find(x => x.order === Number(query.phan) && x.assigneeId === user.id);
    navigate(t ? `/viec/${id}/${t.id}?moi=1` : `/projects/${id}?invite=1`, { replace: true });
  }, [project, query.phan, tasks]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!project) {
    return <Card><Empty action={<button className="btn btn-soft btn-small" onClick={() => navigate("/projects")}>← Về danh sách nhóm</button>}>
      {projectsLoaded ? "Không tìm thấy nhóm, hoặc bạn không còn là thành viên." : "Đang tải..."}
    </Empty></Card>;
  }

  const a = analysis[id];
  const fc = forecasts[id];
  // 6 tab gọn; tên tab cũ vẫn dẫn tới đúng chỗ (link trong thông báo, nút "Xem Gantt"...)
  const tabs = [
    { id: "overview", label: "Tổng quan", icon: "home" },
    { id: "workspace", label: "Tài liệu", count: (project.materials || []).length, icon: "folder" },
    { id: "members", label: "Thành viên", icon: "users", count: role === "leader" ? (joinRequests[id] || []).length : 0 },
    { id: "activity", label: "Lịch sử hoạt động", icon: "clock" },
    { id: "tasks", label: "Bảng việc", count: tasks.filter(t => !isDone(t)).length, icon: "list" },
    { id: "meetings", label: "Cuộc họp", count: (project.meetings || []).filter(m => !m.at || m.at >= todayStr()).length },
    role !== "teacher" && { id: "market", label: "Đấu thầu" },
    role !== "teacher" && { id: "fund", label: "Quỹ nhóm" },
    role !== "teacher" && { id: "rescue", label: "Cứu tiến độ", count: role === "leader" ? tasks.filter(t => rescueState(t, todayStr()) && rescueState(t, todayStr()) !== "fixing").length : 0, tone: "red" },
    { id: "handoffs", label: "Bàn giao", count: a.reviewQueue.length, tone: "blue" },
    role !== "teacher" && { id: "studio", label: "Hoàn thiện bài", tag: "Pro" },
    role !== "teacher" && { id: "tools", label: "Công cụ" },
    { id: "contribution", label: "Đóng góp" }
  ].filter(Boolean);
  // Nhóm có Pro: đưa "Hoàn thiện bài" ra thanh tab chính (không giấu trong nút Khác)
  if (plan?.tier === "pro" && !plan.personal) { const i = tabs.findIndex(t => t.id === "studio"); if (i > 4) { const [st] = tabs.splice(i, 1); tabs.splice(4, 0, { ...st, label: "👑 Hoàn thiện bài", tag: "" }); } }
  const PILLS = 5; // 5 tab hiện sẵn, còn lại nằm trong nút Khác
  const goTab = t => navigate(`/projects/${id}?tab=${t}`, { replace: true });
  const ALIAS = { gantt: "tasks", settings: "members" };
  const wanted = ALIAS[query.tab] || query.tab;
  // Tab gộp: link cũ như ?tab=library vẫn mở đúng mục con
  const parent = Object.keys(SUBTABS).find(k => k === wanted || SUBTABS[k].some(([sub]) => sub === wanted)) || wanted;
  const tab = tabs.some(t => t.id === parent) ? parent : "overview";
  const view = tab === "tools" && wanted === "tools" ? "study" : wanted;

  const panel = (
      <div className="tab-panel">
        {tab === "overview" && <WorkspaceHome project={project} tasks={tasks} role={role} onTab={goTab} invite={Boolean(query.invite)} />}
        {false && tab === "overview" && (
          <>
            {role !== "teacher" && <Milestone project={project} tasks={tasks} />}
            {role !== "teacher" && <PulseLine project={project} tasks={tasks} />}
            <MissionBoard project={project} tasks={tasks} role={role} fresh={Boolean(query.invite)} />
            {role !== "teacher" && <ProPanel project={project} role={role} plan={plan} />}
            {role === "leader" && <SetupCheck project={project} tasks={tasks} />}
            <GroupOverview project={project} tasks={tasks} role={role} onTab={goTab} />
            <details className="room-more gp-extra"><summary><b>Dự báo về đích và bài nộp cuối</b><span>Tiến trình nhóm, việc sắp đến hạn, link bài nộp</span></summary><Overview project={project} tasks={tasks} role={role} /></details>
          </>
        )}
        {tab === "tasks" && (query.tab === "gantt"
          ? <Card><TaskSheet key={query.tab} project={project} tasks={tasks} role={role} initialView="gantt" /></Card>
          : <TaskTable project={project} tasks={tasks} role={role} />)}
        {tab === "workspace" && <Workspace project={project} tasks={tasks} role={role} />}
        {tab === "handoffs" && <Handoffs project={project} tasks={tasks} role={role} />}
        {RESCUE_TABS.some(([t]) => t === tab) && role !== "teacher" && <div className="ws-subtabs" role="tablist">{RESCUE_TABS.map(([t, l]) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => goTab(t)}>{l}</button>)}</div>}
        {tab === "rescue" && <Rescue project={project} role={role} />}
        {tab === "market" && <MarketBoard project={project} />}
        {tab === "fund" && <FundCard project={project} />}
        {tab === "meetings" && <Meetings project={project} role={role} />}
        {SUBTABS[tab] && (
          <nav className="e-subnav" aria-label="Mục con">
            {SUBTABS[tab].map(([sub, label, tier]) => <button key={sub} className={view === sub ? "on" : ""} onClick={() => navigate(`/projects/${id}?tab=${sub}`, { replace: true })}>{label}<span className={`tab-tag ${tier.toLowerCase()}`}>{tier}</span></button>)}
          </nav>
        )}
        {view === "study" && (canUse("study_engine", plan) ? <StudyEngine project={project} role={role} /> : <LockedFeature featureId="study_engine" role={role} />)}
        {view === "library" && (canUse("library", plan) ? <LibraryRoom project={project} role={role} /> : <LockedFeature featureId="library" role={role} />)}
        {view === "facts" && (canUse("change_control", plan) ? <ChangeControl project={project} tasks={tasks} role={role} /> : <LockedFeature featureId="change_control" role={role} />)}
        {view === "studio" && (canUse("project_studio", plan) ? <ProjectStudio project={project} tasks={tasks} role={role} /> : <LockedFeature featureId="project_studio" role={role} />)}
        {view === "feedback" && (canUse("group_delivery", plan) ? <FeedbackFix project={project} tasks={tasks} role={role} /> : <LockedFeature featureId="group_delivery" role={role} />)}
        {view === "requirements" && (canUse("requirement_checker", plan) ? <RequirementChecker project={project} tasks={tasks} role={role} /> : <LockedFeature featureId="requirement_checker" role={role} />)}
        {tab === "contribution" && (
          <Card title="Ai đóng góp bao nhiêu?" description="Tính trên việc đã được nhóm trưởng duyệt – minh bạch để đánh giá công bằng."
            actions={<button className="btn btn-outline btn-small" onClick={() => { if (!printContribution(project, tasks)) notify("Trình duyệt chặn cửa sổ in.", "error"); }}>🖨 In / lưu PDF</button>}>
            <Contribution project={project} readOnly={role === "teacher"} />
          </Card>
        )}
        {tab === "members" && (role !== "teacher" ? <Settings project={project} role={role} /> : <Empty>Giảng viên xem danh sách thành viên ở phần Tổng quan.</Empty>)}
        {tab === "activity" && <Activity project={project} />}
      </div>
  );

  // Điện thoại: đầu trang có minh hoạ, 3 tab Công việc / Tài liệu / Thành viên, mục khác nằm trong nút ⋯
  if (phone && !query.full) {
    const current = !query.tab || query.tab === "list" ? "list" : tab;
    const menu = [
      role === "leader" && ["Giao việc mới", () => openModal("taskForm", { project })],
      ["Tổng quan & dự báo", () => goTab("overview"), "overview"],
      ["Bảng việc đầy đủ", () => goTab("tasks"), "tasks"],
      role !== "teacher" && ["Cứu tiến độ", () => goTab("rescue"), "rescue"],
      [`Bàn giao${a.reviewQueue.length ? ` (${a.reviewQueue.length} chờ duyệt)` : ""}`, () => goTab("handoffs"), "handoffs"],
      role !== "teacher" && ["Hoàn thiện bài (Pro)", () => goTab("studio"), "studio"],
      role !== "teacher" && ["Công cụ ôn tập", () => goTab("tools"), "tools"],
      ["Đóng góp", () => goTab("contribution"), "contribution"],
      ["Lịch sử hoạt động", () => goTab("activity"), "activity"],
      role !== "teacher" && (project.doc || role === "leader") && [project.doc ? "Mở tài liệu chung" : "Tạo tài liệu chung", () => navigate(`/bai-nhom/${project.id}`)],
      role === "leader" && ["Mời thành viên", () => goTab("members")],
      ["In bảng đóng góp", () => { if (!printContribution(project, tasks)) notify("Trình duyệt chặn cửa sổ in.", "error"); }]
    ];
    return (
      <MProject project={project} tasks={tasks} role={role} current={current} goTab={goTab} menu={menu}>
        {current === "list" ? <>{role !== "teacher" && <Milestone project={project} tasks={tasks} />}{role !== "teacher" && <PulseLine project={project} tasks={tasks} />}<MissionBoard project={project} tasks={tasks} role={role} fresh={Boolean(query.invite)} />{role !== "teacher" && <ProPanel project={project} role={role} plan={plan} />}{role === "leader" && <SetupCheck project={project} tasks={tasks} />}<MProjectTasks project={project} tasks={tasks} role={role} /></> : panel}
      </MProject>
    );
  }

  return (
    <>
      <nav className="gp-crumb" aria-label="Đường dẫn"><button onClick={() => navigate("/projects")}>Nhóm của tôi</button><span>›</span>{tab === "overview" ? <b>Nơi làm việc</b> : <><button onClick={() => goTab("overview")}>Nơi làm việc</button><span>›</span><b>{tabs.find(t => t.id === tab)?.label.replace(/^👑 /, "")}</b></>}</nav>
      <section className="pt gp-head">
        <div className="pt-t">
          <h1>{project.name} <Glyph name="users" size={24} className="gp-ic" /></h1>
          <p>{project.course ? `Nhóm học môn ${project.course}` : "Nhóm học tập"} <TierBadge plan={plan} /></p>
        </div>
        <div className="gp-acts">
          {role !== "teacher" && (project.doc || role === "leader") && <button className="gp-edit gp-doc" onClick={() => navigate(`/bai-nhom/${project.id}`)}><Glyph name="doc" size={15} />{project.doc ? "Tài liệu chung" : "Tạo tài liệu chung"}</button>}
          {role === "leader" && <button className="gp-edit" onClick={() => openModal("project", { project })}><Glyph name="pen" size={15} />Chỉnh sửa nhóm</button>}
          <RowMenu items={[
            role === "leader" && ["Giao việc", () => openModal("taskForm", { project })],
            role === "leader" && ["Mời thành viên", () => goTab("settings")],
            ["Mở Bàn làm bài", () => navigate(`/bai-nhom/${id}`)],
            ["In bảng đóng góp", () => { if (!printContribution(project, tasks)) notify("Trình duyệt chặn cửa sổ in.", "error"); }]
          ]} />
        </div>
      </section>

      <div className="gp-tabs" role="tablist">
        {tabs.slice(0, PILLS).map(t => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => goTab(t.id)}><Glyph name={t.icon} size={15} />{t.label}{t.count > 0 && <em>{t.count}</em>}</button>)}
        <span className={`gp-more ${tabs.slice(PILLS).some(t => t.id === tab) ? "on" : ""}`}>
          <small>{tabs.slice(PILLS).find(t => t.id === tab)?.label || "Khác"}</small>
          <RowMenu items={tabs.slice(PILLS).map(t => [`${t.label}${t.count > 0 ? ` (${t.count})` : ""}`, () => goTab(t.id)])} />
        </span>
      </div>

      {panel}
    </>
  );
}
