// F08 – AI Planning & Cổng chốt Bộ khung chung (Pro).
// PlanRoom (nhóm trưởng): dán đề bài / rubric → AI (hoặc quy tắc khi chưa có AI) đề xuất các phần, đầu mục, mốc nháp →
//   ONTA kiểm tra bằng logic → nhóm trưởng sửa ngay trên danh sách → tạo việc thật (có sẵn đầu mục F07) + bộ khung chung.
// FrameStatus: ai đã xác nhận / đề nghị điều chỉnh; nhóm trưởng điều chỉnh xong thì gửi lại đúng phần đó.
// FrameGate (trang làm bài): người làm thấy mục tiêu chung, phần của mình, phải chờ ai, ai chờ mình → đồng ý mới bắt đầu.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card } from "./ui.jsx";
import { rulePlan, validatePlan, planToTasks, frameOf, myFrame, ackStatus, parseRubric, itemsFor, chapterV, bumpChapter, dayToDate, dateToDay } from "../lib/planF08.js";
import { memberName, workers } from "../lib/task.js";
import { addDays, formatDate, todayStr } from "../lib/date.js";
import { STATUS } from "../lib/constants.js";
import { navigate } from "../lib/router.js";
import "./planframe.css";

const dm = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");

/** Lịch các phần theo ngày: thanh = thời gian làm, chấm = mốc nháp. */
export function PlanGantt({ plan, today }) {
  const days = plan.days || 14;
  const step = days <= 10 ? 1 : days <= 21 ? 2 : 4;
  const ticks = Array.from({ length: days }, (_, i) => i + 1).filter(d => (d - 1) % step === 0);
  const pct = d => `${((d - 1) / days) * 100}%`;
  return (
    <div className="pf-gantt" role="img" aria-label={`Lịch ${days} ngày tới hạn nộp`}>
      <div className="pf-g-row pf-g-axis"><span /><div className="pf-g-track bare">{ticks.map(d => <i key={d} style={{ left: pct(d) }}>{dm(dayToDate(today, d))}</i>)}</div></div>
      {plan.chapters.map(c => (
        <div key={c.key} className="pf-g-row">
          <span className="pf-g-name" title={c.title}>{c.title}</span>
          <div className="pf-g-track">
            <b className={`pf-g-bar ${(c.dependsOn || []).length ? "fol" : "res"}`} style={{ left: pct(c.startDay || 1), width: `${((c.deadlineDay - (c.startDay || 1) + 1) / days) * 100}%` }} title={`${formatDate(dayToDate(today, c.startDay || 1))} → ${formatDate(dayToDate(today, c.deadlineDay))}`} />
            <em className="pf-g-dot" style={{ left: `calc(${pct(c.draftDay)} + ${50 / days}%)` }} title={`Mốc nháp ${formatDate(dayToDate(today, c.draftDay))}`} />
          </div>
        </div>
      ))}
      <div className="pf-g-legend"><span className="res">Làm ngay</span><span className="fol">Cần kết quả phần trước</span><span className="dot">Mốc nháp</span></div>
    </div>
  );
}

export function PlanRoom({ project, tasks }) {
  const { backend, actions, notify, user } = useApp();
  const [brief, setBrief] = useState(project.brief || project.description || "");
  const [rubric, setRubric] = useState(project.rubric || "");
  const [deadline, setDeadline] = useState(project.deadline || "");
  const [plan, setPlan] = useState(null); // kế hoạch đang sửa (chưa tạo việc)
  const [meta, setMeta] = useState(null); // { source, note }
  const [assign, setAssign] = useState({});
  const [open, setOpen] = useState(""); // phần đang mở đầu mục
  const [busy, setBusy] = useState("");
  const people = workers(project);
  const today = todayStr();
  const checked = useMemo(() => (plan ? validatePlan(plan) : null), [plan]);
  const rub = useMemo(() => parseRubric(rubric), [rubric]);

  const analyze = async () => {
    if (brief.trim().length < 20) { notify("Dán đề bài (ít nhất vài câu) trước khi phân tích.", "error"); return; }
    setBusy("analyze");
    let res = null, demo = false;
    try { const r = await backend.aiRun({ pid: project.id, mode: "plan", brief, rubric, deadline }); res = r.result; demo = Boolean(r.demo); }
    catch (e) { notify(`ONTA AI chưa dùng được (${e.message}) – dựng kế hoạch theo quy tắc từ đề bài.`, "error"); }
    if (!res?.chapters?.length) { res = rulePlan({ brief, rubricText: rubric, deadline, today }); demo = true; }
    const { issues, ok, note, source, ...p } = res; // eslint-disable-line no-unused-vars
    // Đầu mục hiện sẵn để nhóm trưởng sửa (AI đưa items, quy tắc suy từ yêu cầu)
    const v = validatePlan(p).plan;
    v.chapters = v.chapters.map((c, i) => ({ ...c, items: itemsFor(c, v, i).map(x => ({ title: x.title, output: x.output })) }));
    setPlan(v);
    setMeta({ source: demo ? "rules" : source || "ai", note: note || "" });
    setAssign({}); setOpen("");
    setBusy("");
  };

  const edit = (key, patch) => setPlan(p => ({ ...p, chapters: p.chapters.map(c => (c.key === key ? { ...c, ...patch } : c)) }));
  const editItem = (key, i, patch) => setPlan(p => ({ ...p, chapters: p.chapters.map(c => (c.key === key ? { ...c, items: c.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) } : c)) }));
  const addItem = key => setPlan(p => ({ ...p, chapters: p.chapters.map(c => (c.key === key ? { ...c, items: [...(c.items || []), { title: "", output: "" }] } : c)) }));
  const dropItem = (key, i) => setPlan(p => ({ ...p, chapters: p.chapters.map(c => (c.key === key ? { ...c, items: c.items.filter((_, j) => j !== i) } : c)) }));
  const removeCh = key => setPlan(p => ({ ...p, chapters: p.chapters.filter(c => c.key !== key).map(c => ({ ...c, dependsOn: (c.dependsOn || []).filter(k => k !== key) })) }));
  const coverReq = (reqId, key) => key && edit(key, { requirementIds: [...new Set([...(plan.chapters.find(c => c.key === key)?.requirementIds || []), reqId])] });
  const setDay = (key, field, date) => { if (date) edit(key, { [field]: dateToDay(today, date) }); };

  const create = async () => {
    if (!checked?.ok) return;
    if (project.frame && !window.confirm("Nhóm đã có bộ khung. Tạo kế hoạch mới sẽ thêm các việc mới (việc cũ giữ nguyên) và cả nhóm xác nhận lại. Tiếp tục?")) return;
    setBusy("create");
    try {
      const p = checked.plan;
      const drafts = planToTasks(p, { today, assign });
      const ids = {};
      const pending = [...drafts];
      let guard = 0;
      while (pending.length && guard++ < 50) { // tạo theo thứ tự phụ thuộc để có mã việc thật cho dependsOn
        const i = pending.findIndex(d => d.dependsOnKeys.every(k => ids[k]));
        const d = pending.splice(i < 0 ? 0 : i, 1)[0];
        const { key, dependsOnKeys, ...task } = d;
        ids[key] = await actions.createTask(project, { ...task, status: "todo", outlineBy: user.id, outlineAt: new Date().toISOString(), dependsOn: dependsOnKeys.map(k => ids[k]).filter(Boolean) });
      }
      const frame = frameOf(p, ids, { by: user.id });
      // Phần nhóm trưởng tự nhận: người lập kế hoạch coi như đã đồng ý
      await Promise.all(drafts.filter(d => assign[d.key] === user.id).map(d => backend.saveDraft(project.id, ids[d.key], { frameAck: { v: frame.v, state: "ok", at: frame.at }, updatedBy: user.id }).catch(() => {})));
      await actions.updateProject(project, { frame, brief: brief.slice(0, 6000), rubric: rubric.slice(0, 2000), ...(deadline && !project.deadline ? { deadline } : {}) }, "đã chốt bộ khung chung từ đề bài – chờ cả nhóm xác nhận", `Đã tạo ${drafts.length} việc – chờ cả nhóm xác nhận bộ khung`);
      setPlan(null); setMeta(null);
    } catch (e) { notify(`Chưa tạo xong: ${e.message}`, "error"); }
    setBusy("");
  };

  const p = checked?.plan;
  const titleOf = k => p?.chapters.find(x => x.key === k)?.title || "";
  const problems = checked ? checked.issues.filter(i => i.level !== "fixed") : [];
  const fixed = checked ? checked.issues.filter(i => i.level === "fixed").length : 0;
  return (
    <div className="pf">
      {project.frame && !plan && <FrameStatus project={project} tasks={tasks} leader />}

      <Card title={project.frame ? "Lập lại kế hoạch từ đề bài" : "Lập kế hoạch từ đề bài"}>
        <div className="pf-in">
          <label className="pf-f"><span>Đề bài</span>
            <textarea rows={5} value={brief} onChange={e => setBrief(e.target.value)} placeholder="Dán nguyên văn đề bài của giảng viên" /></label>
          <div className="pf-in2">
            <label className="pf-f"><span>Rubric <em>(nếu có)</em></span>
              <textarea rows={3} value={rubric} onChange={e => setRubric(e.target.value)} placeholder="Mỗi dòng một tiêu chí kèm %" />
              {rub.items.length > 0 && !rub.ok && <small className="pf-warn">Tổng đang là {rub.total}%, chưa đủ 100%.</small>}</label>
            <label className="pf-f"><span>Hạn nộp</span><input type="date" value={deadline} min={addDays(today, 3)} onChange={e => setDeadline(e.target.value)} />
              {!deadline && <small>Chưa chọn – tạm tính 14 ngày</small>}</label>
          </div>
          <button className="btn btn-primary" disabled={busy === "analyze"} onClick={analyze}>{busy === "analyze" ? "Đang đọc đề bài…" : plan ? "Phân tích lại" : "Phân tích đề bài"}</button>
        </div>
      </Card>

      {p && (
        <Card title="Kế hoạch đề xuất" description={meta?.source === "rules" ? "Dựng theo quy tắc từ chính đề bài (chưa có AI) – xem lại trước khi tạo việc." : "AI đề xuất, ONTA đã kiểm tra lịch và phụ thuộc – sửa trực tiếp trước khi tạo việc."}>
          <label className="pf-goalin"><span>Mục tiêu chung</span><input value={p.goal || ""} onChange={e => setPlan(x => ({ ...x, goal: e.target.value }))} aria-label="Mục tiêu chung" /></label>
          {(p.unclear || []).length > 0 && <div className="pf-chips" role="note"><b>Đề bài chưa nói rõ</b>{p.unclear.map(u => <span key={u}>{u}</span>)}</div>}
          {meta?.note && <p className="pf-hint">{meta.note}</p>}

          <ol className="pf-parts">{p.chapters.map(c => (
            <li key={c.key} className={(c.dependsOn || []).length ? "fol" : "res"}>
              <div className="pf-prow">
                <input className="pf-ptitle" value={c.title} onChange={e => edit(c.key, { title: e.target.value })} aria-label="Tên phần" />
                <select value={assign[c.key] || ""} onChange={e => setAssign(a => ({ ...a, [c.key]: e.target.value }))} aria-label={`Người làm ${c.title}`}><option value="">Thành viên tự nhận</option>{people.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
                <label className="pf-d"><span>Nháp</span><input type="date" value={dayToDate(today, c.draftDay)} min={addDays(today, 1)} max={dayToDate(today, p.days)} onChange={e => setDay(c.key, "draftDay", e.target.value)} /></label>
                <label className="pf-d"><span>Hạn</span><input type="date" value={dayToDate(today, c.deadlineDay)} min={addDays(today, 1)} max={dayToDate(today, p.days)} onChange={e => setDay(c.key, "deadlineDay", e.target.value)} /></label>
                <button className="tw-x" aria-label={`Bỏ phần ${c.title}`} onClick={() => removeCh(c.key)}>×</button>
              </div>
              <div className="pf-pmeta">
                {c.priority === "high" && <span className="pf-pri">Ưu tiên</span>}
                {(c.dependsOn || []).length > 0 && <span>Cần: {c.dependsOn.map(titleOf).join(", ")}</span>}
                {(c.feedsInto || []).length > 0 && <span>Chuyển cho: {c.feedsInto.map(titleOf).join(", ")}</span>}
                <button className="tw-link" aria-expanded={open === c.key} onClick={() => setOpen(o => (o === c.key ? "" : c.key))}>{(c.items || []).length} đầu mục {open === c.key ? "▴" : "▾"}</button>
              </div>
              {open === c.key && (
                <div className="pf-items">
                  {(c.items || []).map((x, i) => (
                    <div key={i} className="pf-irow">
                      <input value={x.title} onChange={e => editItem(c.key, i, { title: e.target.value })} placeholder="Cần làm" aria-label={`Đầu mục ${i + 1}`} />
                      <input value={x.output} onChange={e => editItem(c.key, i, { output: e.target.value })} placeholder="Đầu ra" aria-label={`Đầu ra đầu mục ${i + 1}`} />
                      <button className="tw-x" aria-label="Bỏ đầu mục" onClick={() => dropItem(c.key, i)}>×</button>
                    </div>
                  ))}
                  <button className="tw-link" onClick={() => addItem(c.key)}>+ Thêm đầu mục</button>
                </div>
              )}
            </li>
          ))}</ol>

          <PlanGantt plan={p} today={today} />

          {problems.length > 0 && <ul className="pf-issues">{problems.map((i, n) => (
            <li key={n} className={i.level}>{i.text}
              {i.code === "uncovered" && <select defaultValue="" onChange={e => coverReq(i.reqId, e.target.value)} aria-label="Giao cho phần"><option value="">Giao cho phần…</option>{p.chapters.map(c => <option key={c.key} value={c.key}>{c.title}</option>)}</select>}</li>
          ))}</ul>}
          <div className="pf-act">
            <button className="btn btn-primary" disabled={!checked.ok || busy === "create"} onClick={create}>{busy === "create" ? "Đang tạo việc…" : `Tạo ${p.chapters.length} việc & gửi nhóm xác nhận`}</button>
            {!checked.ok ? <small className="pf-bad">Xử lý các dòng màu đỏ trước.</small> : fixed > 0 && <small className="pf-mute">ONTA đã tự chỉnh {fixed} chỗ về lịch / phụ thuộc.</small>}
          </div>
        </Card>
      )}
    </div>
  );
}

/** Bộ khung chung + tình trạng xác nhận của cả nhóm. */
export function FrameStatus({ project, tasks, leader = false }) {
  const { backend, actions } = useApp();
  const [drafts, setDrafts] = useState({});
  useEffect(() => backend.watchDrafts(project.id, setDrafts, () => setDrafts({})), [backend, project.id]);
  const f = project.frame;
  const st = useMemo(() => ackStatus(f, drafts, tasks), [f, drafts, tasks]);
  if (!f) return null;
  const resend = r => actions.updateProject(project, { frame: bumpChapter(f, r.taskId) }, `đã điều chỉnh "${r.title}" theo đề nghị – gửi lại để xác nhận`, `Đã gửi lại “${r.title}” cho ${memberName(project, r.assigneeId)}`);
  return (
    <Card title="Bộ khung chung" description={f.goal || ""} actions={<span className={`pf-ack ${st.total && st.done === st.total ? "ok" : ""}`}>{st.done}/{st.total} đã xác nhận</span>}>
      <ul className="pf-rows">{st.rows.map(r => (
        <li key={r.key} className={r.state}>
          <span className="pf-st" aria-hidden="true">{r.state === "ok" ? "✓" : r.state === "change" ? "!" : ""}</span>
          <span className="pf-rt">
            <button className="tw-link" onClick={() => navigate(`/viec/${project.id}/${r.taskId}`)}>{r.title}</button>
            <small>{r.assigneeId ? memberName(project, r.assigneeId) : "Chưa có người nhận"} · {r.state === "ok" ? "Đã xác nhận" : r.state === "change" ? `Đề nghị: ${r.note}` : "Chưa xác nhận"}</small>
          </span>
          {leader && r.state === "change" && <button className="btn btn-outline btn-small" onClick={() => resend(r)} title="Sửa việc theo đề nghị rồi bấm để người làm xác nhận lại">Đã điều chỉnh – gửi lại</button>}
        </li>
      ))}</ul>
    </Card>
  );
}

/** Cổng xác nhận ở trang làm bài (đặt trước Bàn làm bài khi phần chưa được xác nhận đúng phiên bản). */
export function FrameGate({ project, task, tasks, draft, saveDraftPatch }) {
  const { actions, notify } = useApp();
  const f = project.frame;
  const mine = useMemo(() => myFrame(f, task.id, tasks), [f, task.id, tasks]);
  const [ask, setAsk] = useState(null);
  if (!mine) return null;
  const v = chapterV(f, task.id);
  const ack = draft?.frameAck?.v === v ? draft.frameAck : null;
  const resent = draft?.frameAck && !ack; // nhóm trưởng đã điều chỉnh sau lần xác nhận / đề nghị trước
  const who = id => (id ? memberName(project, id) : "chưa có người nhận");
  const agree = () => saveDraftPatch({ frameAck: { v, state: "ok", at: new Date().toISOString() } }, "Đã xác nhận – bắt đầu làm bài.");
  const request = async e => {
    e.preventDefault();
    const note = String(ask || "").trim();
    if (note.length < 5) { notify("Ghi rõ điểm chưa hợp lý để nhóm trưởng điều chỉnh.", "error"); return; }
    await actions.addTaskComment(project, task, `Đề nghị điều chỉnh bộ khung: ${note}`).catch(() => {});
    if (await saveDraftPatch({ frameAck: { v, state: "change", note: note.slice(0, 300), at: new Date().toISOString() } }, `Đã gửi cho ${memberName(project, project.leaderId)}.`)) setAsk(null);
  };
  return (
    <section className="pf-gate" aria-label="Xác nhận bộ khung chung">
      <div className="pf-gate-h"><b>{resent ? "Nhóm trưởng đã điều chỉnh – xác nhận lại để tiếp tục" : "Xác nhận bộ khung chung trước khi làm"}</b>{f.goal && <span>{f.goal}</span>}</div>
      <div className="pf-g3">
        <div><small>Phần của bạn</small><b>{mine.me.title}</b>{(mine.me.outputs || task.expectedOutput) && <span>Đầu ra: {mine.me.outputs || task.expectedOutput}</span>}{task.dueDate && <span>Hạn {formatDate(task.dueDate)}{task.checkpointDate ? ` · nháp ${formatDate(task.checkpointDate)}` : ""}</span>}</div>
        <div><small>Cần nhận trước</small>{mine.waitFor.length ? mine.waitFor.map(w => <span key={w.key}>{w.title} · {who(w.assigneeId)}{w.status ? ` · ${STATUS[w.status]?.label || ""}` : ""}</span>) : <span className="pf-mute">Không phải chờ ai</span>}</div>
        <div><small>Đang chờ bạn</small>{mine.waitingOnMe.length ? mine.waitingOnMe.map(w => <span key={w.key}>{w.title} · {who(w.assigneeId)}</span>) : <span className="pf-mute">Không có</span>}</div>
      </div>
      {ack?.state === "change" && <p className="pf-warn">Đã đề nghị: “{ack.note}” – chờ nhóm trưởng điều chỉnh.</p>}
      {ask === null ? (
        <div className="pf-act"><button className="btn btn-primary" onClick={agree}>Đồng ý & bắt đầu</button><button className="btn btn-outline" onClick={() => setAsk("")}>Đề nghị điều chỉnh</button></div>
      ) : (
        <form className="pf-ask" onSubmit={request}>
          <textarea rows={2} value={ask} onChange={e => setAsk(e.target.value)} placeholder="Điểm nào chưa hợp lý? VD: cần thêm 2 ngày vì phải chờ số liệu khảo sát" aria-label="Đề nghị điều chỉnh" autoFocus maxLength={300} />
          <div className="pf-act"><button className="btn btn-primary btn-small">Gửi nhóm trưởng</button><button type="button" className="btn btn-outline btn-small" onClick={() => setAsk(null)}>Huỷ</button></div>
        </form>
      )}
    </section>
  );
}
