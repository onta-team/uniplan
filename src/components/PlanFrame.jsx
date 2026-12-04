// F08 – AI Planning & Cổng chốt Bộ khung chung (Pro).
// PlanRoom: nhóm trưởng dán đề bài / rubric → AI (hoặc quy tắc) đề xuất → kiểm tra bằng logic → sửa → tạo việc thật + bộ khung.
// FrameStatus: cả nhóm xem bộ khung, ai đã xác nhận / đề nghị điều chỉnh. FrameGate: thành viên xác nhận trước khi làm bài.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card } from "./ui.jsx";
import { REQ_TYPES, rulePlan, validatePlan, planToTasks, frameOf, myFrame, ackStatus, parseRubric } from "../lib/planF08.js";
import { memberName, workers } from "../lib/task.js";
import { addDays, formatDate, todayStr } from "../lib/date.js";
import { STATUS } from "../lib/constants.js";
import "./planframe.css";

const LEVEL = { error: "Cần sửa", warn: "Nên xem lại", fixed: "ONTA đã tự sửa" };
const PRI = { high: "Cao", medium: "Vừa", low: "Thấp" };

/** Biểu đồ kế hoạch theo ngày: việc nghiên cứu / việc tiếp nối / mốc nháp. */
export function PlanGantt({ plan }) {
  const days = plan.days || 14;
  const ticks = Array.from({ length: days }, (_, i) => i + 1).filter(d => days <= 16 || d % 2 === 1);
  const pct = d => `${((d - 1) / days) * 100}%`;
  return (
    <div className="pf-gantt" role="img" aria-label={`Kế hoạch ${days} ngày`}>
      <div className="pf-g-head"><span />{ticks.map(d => <i key={d} style={{ left: pct(d) }}>N{d}</i>)}</div>
      {plan.chapters.map(c => (
        <div key={c.key} className="pf-g-row">
          <span className="pf-g-name" title={c.title}>{c.title}</span>
          <div className="pf-g-track">
            <b className={`pf-g-bar ${c.lane === "research" || !(c.dependsOn || []).length ? "res" : "fol"}`} style={{ left: pct(c.startDay || 1), width: `${((c.deadlineDay - (c.startDay || 1) + 1) / days) * 100}%` }} title={`N${c.startDay}–N${c.deadlineDay}`} />
            <em className="pf-g-dot" style={{ left: `calc(${pct(c.draftDay)} + ${50 / days}%)` }} title={`Mốc nháp N${c.draftDay}`} />
          </div>
        </div>
      ))}
      <div className="pf-g-legend"><span className="res">Việc nghiên cứu</span><span className="fol">Việc tiếp nối</span><span className="dot">Mốc nháp</span></div>
    </div>
  );
}

export function PlanRoom({ project, tasks }) {
  const { backend, actions, notify, user } = useApp();
  const [brief, setBrief] = useState(project.brief || project.description || "");
  const [rubric, setRubric] = useState(project.rubric || "");
  const [deadline, setDeadline] = useState(project.deadline || "");
  const [plan, setPlan] = useState(null); // kế hoạch đang sửa (chưa tạo việc)
  const [meta, setMeta] = useState(null); // { source, note, warning }
  const [assign, setAssign] = useState({});
  const [busy, setBusy] = useState("");
  const people = workers(project);
  const checked = useMemo(() => (plan ? validatePlan(plan) : null), [plan]);
  const rub = useMemo(() => parseRubric(rubric), [rubric]);
  const today = todayStr();

  const analyze = async () => {
    if (brief.trim().length < 20) { notify("Dán đề bài (ít nhất vài câu) trước khi phân tích.", "error"); return; }
    setBusy("analyze");
    let res = null, warning = "";
    try {
      const r = await backend.aiRun({ pid: project.id, mode: "plan", brief, rubric, deadline });
      res = r.result;
      if (r.demo) warning = "Bản dùng thử không có AI thật: kế hoạch dưới đây do ONTA dựng bằng quy tắc từ chính đề bài, vẫn qua bước kiểm tra như kế hoạch AI.";
    } catch (e) {
      warning = `ONTA AI chưa dùng được (${e.message}). Kế hoạch dưới đây dựng bằng quy tắc từ đề bài – bạn sửa lại trước khi tạo việc.`;
    }
    if (!res?.chapters?.length) res = rulePlan({ brief, rubricText: rubric, deadline, today });
    const { issues, ok, note, source, ...p } = res; // eslint-disable-line no-unused-vars
    setPlan(validatePlan(p).plan);
    setMeta({ source: source || "rules", note: note || "", warning });
    setAssign({});
    setBusy("");
  };

  const edit = (key, patch) => setPlan(p => ({ ...p, chapters: p.chapters.map(c => (c.key === key ? { ...c, ...patch } : c)) }));
  const removeCh = key => setPlan(p => ({ ...p, chapters: p.chapters.filter(c => c.key !== key).map(c => ({ ...c, dependsOn: (c.dependsOn || []).filter(k => k !== key) })) }));
  const coverReq = (reqId, key) => key && edit(key, { requirementIds: [...new Set([...(plan.chapters.find(c => c.key === key)?.requirementIds || []), reqId])] });

  const create = async () => {
    if (!checked?.ok) return;
    if (project.frame && !window.confirm("Nhóm đã có bộ khung. Tạo kế hoạch mới sẽ THÊM các việc mới (việc cũ giữ nguyên) và cả nhóm phải xác nhận lại. Tiếp tục?")) return;
    setBusy("create");
    try {
      const p = checked.plan;
      const drafts = planToTasks(p, { today, assign });
      // Tạo theo thứ tự phụ thuộc để có mã việc thật cho dependsOn
      const ids = {};
      const pending = [...drafts];
      let guard = 0;
      while (pending.length && guard++ < 50) {
        const i = pending.findIndex(d => d.dependsOnKeys.every(k => ids[k]));
        const d = pending.splice(i < 0 ? 0 : i, 1)[0];
        const { key, dependsOnKeys, ...task } = d;
        ids[key] = await actions.createTask(project, { ...task, status: "todo", dependsOn: dependsOnKeys.map(k => ids[k]).filter(Boolean) });
      }
      const frame = frameOf(p, ids, { by: user.id });
      // Phần nhóm trưởng tự nhận: người lập kế hoạch đã đồng ý bộ khung
      await Promise.all(drafts.filter(d => assign[d.key] === user.id).map(d => backend.saveDraft(project.id, ids[d.key], { frameAck: { v: frame.v, state: "ok", at: frame.at }, updatedBy: user.id }).catch(() => {})));
      await actions.updateProject(project, { frame, brief: brief.slice(0, 6000), rubric: rubric.slice(0, 2000), ...(deadline && !project.deadline ? { deadline } : {}) }, "đã chốt bộ khung chung từ đề bài – chờ cả nhóm xác nhận", `Đã tạo ${drafts.length} việc và gửi bộ khung cho nhóm xác nhận`);
      setPlan(null); setMeta(null);
    } catch (e) { notify(`Chưa tạo xong: ${e.message}`, "error"); }
    setBusy("");
  };

  const p = checked?.plan;
  const reqs = p?.requirements || [];
  return (
    <div className="pf">
      {project.frame && !plan && <FrameStatus project={project} tasks={tasks} leader />}
      <Card title={project.frame ? "Lập lại kế hoạch từ đề bài" : "Lập kế hoạch từ đề bài"} description="Dán đề bài và rubric → ONTA tách yêu cầu, dựng dàn ý tổng có liên kết giữa các phần, tạo việc và mốc nháp. Bạn sửa rồi mới tạo việc thật.">
        <div className="pf-in">
          <label className="pf-f"><span>Đề bài của giảng viên</span>
            <textarea rows={6} value={brief} onChange={e => setBrief(e.target.value)} placeholder="VD: Xây dựng kế hoạch kinh doanh thương mại điện tử cho một doanh nghiệp. Báo cáo gồm phân tích thị trường, khách hàng, đối thủ, chiến lược marketing, kế hoạch tài chính và đánh giá hiệu quả. Yêu cầu có dữ liệu khảo sát, nguồn tham khảo và báo cáo không quá 30 trang." /></label>
          <div className="pf-in2">
            <label className="pf-f"><span>Rubric / tiêu chí chấm (không bắt buộc)</span>
              <textarea rows={4} value={rubric} onChange={e => setRubric(e.target.value)} placeholder={"Mỗi dòng một tiêu chí, VD:\nPhân tích thị trường và khách hàng 25%\nChiến lược marketing 30%"} />
              {rub.items.length > 0 && !rub.ok && <small className="pf-warn">Tổng trọng số đang là {rub.total}% (không phải 100%).</small>}</label>
            <label className="pf-f"><span>Hạn nộp</span><input type="date" value={deadline} min={addDays(today, 3)} onChange={e => setDeadline(e.target.value)} />
              <small>{deadline ? `Kế hoạch trong ${Math.max(3, Math.round((Date.parse(deadline) - Date.parse(today)) / 86400000))} ngày` : "Chưa có hạn – ONTA giả định 14 ngày"}</small></label>
          </div>
          <button className="btn btn-primary" disabled={busy === "analyze"} onClick={analyze}>{busy === "analyze" ? "Đang phân tích đề bài…" : plan ? "Phân tích lại" : "Phân tích đề bài"}</button>
        </div>
      </Card>

      {p && (
        <>
          {meta?.warning && <p className="pf-note">{meta.warning}</p>}
          {meta?.note && <p className="pf-note ai">Lưu ý từ ONTA AI: {meta.note}</p>}

          <Card title="1. Yêu cầu trích xuất từ đề bài" description="Chỉ ghi điều đề bài có. Điều đề bài không nói được liệt kê ở “Thông tin chưa rõ” – không tự bổ sung.">
            <table className="pf-t"><thead><tr><th>Mã</th><th>Loại</th><th>Nội dung</th><th>Việc phụ trách</th></tr></thead>
              <tbody>{reqs.map(r => { const by = p.chapters.filter(c => c.requirementIds.includes(r.id)); return (
                <tr key={r.id}><td>{r.id}</td><td>{REQ_TYPES[r.type]}</td><td>{r.text}</td><td>{r.type === "goal" ? <small>Cả nhóm</small> : by.length ? by.map(c => c.title).join("; ") : <span className="pf-bad">Chưa có việc</span>}</td></tr>); })}</tbody></table>
            {(p.unclear || []).length > 0 && <div className="pf-unclear"><b>Thông tin chưa rõ – nên hỏi giảng viên trước khi làm</b><ul>{p.unclear.map(u => <li key={u}>{u}</li>)}</ul></div>}
          </Card>

          {(p.rubric || []).length > 0 && (
            <Card title="2. Rubric" description="Trọng số dùng để xếp ưu tiên, không có nghĩa phần nhiều điểm phải nhiều việc hơn.">
              <div className="pf-rub">{p.rubric.map(r => <div key={r.name}><span>{r.name}</span><b>{r.weight}%</b><i style={{ width: `${Math.min(100, r.weight * 2)}%` }} /></div>)}</div>
            </Card>
          )}

          <Card title="3. Dàn ý tổng & phân công" description="Mỗi phần ghi đầu vào cần và đầu ra chuyển cho phần sau. Sửa tên, ngày, người làm ngay trong bảng – ONTA kiểm tra lại sau mỗi lần sửa.">
            <div className="pf-scroll"><table className="pf-t pf-edit"><thead><tr><th>Phần</th><th>Đầu vào cần</th><th>Đầu ra chuyển tiếp</th><th>Người làm</th><th>Bắt đầu</th><th>Mốc nháp</th><th>Hạn</th><th>Ưu tiên</th><th /></tr></thead>
              <tbody>{p.chapters.map(c => (
                <tr key={c.key}>
                  <td><input value={c.title} onChange={e => edit(c.key, { title: e.target.value })} aria-label="Tên phần" />{c.dependsOn.length > 0 && <small>Cần: {c.dependsOn.map(k => p.chapters.find(x => x.key === k)?.title).join(", ")}</small>}</td>
                  <td><small>{c.inputs}</small></td>
                  <td><small>{c.outputs}</small>{c.feedsInto?.length > 0 && <small className="pf-mute">→ {c.feedsInto.map(k => p.chapters.find(x => x.key === k)?.title).join(", ")}</small>}</td>
                  <td><select value={assign[c.key] || ""} onChange={e => setAssign(a => ({ ...a, [c.key]: e.target.value }))} aria-label={`Người làm ${c.title}`}><option value="">Để thành viên tự nhận</option>{people.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></td>
                  {["startDay", "draftDay", "deadlineDay"].map(f => <td key={f}><input type="number" min={1} max={p.days} value={c[f]} onChange={e => edit(c.key, { [f]: Number(e.target.value) })} aria-label={f} /><small className="pf-mute">{formatDate(addDays(today, c[f]))}</small></td>)}
                  <td><select value={c.priority} onChange={e => edit(c.key, { priority: e.target.value })} aria-label="Ưu tiên">{Object.entries(PRI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
                  <td><button className="tw-x" aria-label={`Bỏ ${c.title}`} onClick={() => removeCh(c.key)}>×</button></td>
                </tr>
              ))}</tbody></table></div>
          </Card>

          <Card title="4. Kế hoạch theo ngày" description={`Kế hoạch ${p.days} ngày – đề xuất cho đề bài này, không phải lịch cố định cho mọi bài.`}><PlanGantt plan={p} /></Card>

          <Card title="Kiểm tra kế hoạch" description="Kiểm tra bằng logic lập trình: không quá hạn, mốc nháp trước hạn, không phụ thuộc vòng tròn, không trùng việc, yêu cầu bắt buộc đều có người làm.">
            {checked.issues.length ? <ul className="pf-issues">{checked.issues.map((i, n) => (
              <li key={n} className={i.level}><b>{LEVEL[i.level]}</b> {i.text}
                {i.code === "uncovered" && <select defaultValue="" onChange={e => coverReq(i.reqId, e.target.value)} aria-label="Giao yêu cầu cho việc"><option value="">Giao cho việc…</option>{p.chapters.map(c => <option key={c.key} value={c.key}>{c.title}</option>)}</select>}</li>
            ))}</ul> : <p className="pf-ok">Kế hoạch hợp lệ.</p>}
            <div className="pf-act">
              <button className="btn btn-primary" disabled={!checked.ok || busy === "create"} onClick={create}>{busy === "create" ? "Đang tạo việc…" : `Tạo ${p.chapters.length} việc & gửi bộ khung cho nhóm xác nhận`}</button>
              {!checked.ok && <small className="pf-bad">Sửa các mục “Cần sửa” trước khi tạo việc.</small>}
            </div>
          </Card>
        </>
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
  const resend = () => actions.updateProject(project, { frame: { ...f, v: new Date().toISOString() } }, "đã gửi lại bộ khung để cả nhóm xác nhận", "Đã gửi lại – cả nhóm xác nhận lại bộ khung");
  return (
    <Card title="Bộ khung chung của nhóm" description={`Mục tiêu: ${f.goal || "—"}`}
      actions={<span className={`pf-ack ${st.total && st.done === st.total ? "ok" : ""}`}>{st.done}/{st.total} người nhận việc đã xác nhận</span>}>
      <ul className="pf-rows">{st.rows.map(r => (
        <li key={r.key} className={r.state}>
          <span className="pf-st">{r.state === "ok" ? "✓" : r.state === "change" ? "✋" : "…"}</span>
          <span><b>{r.title}</b><small>{memberName(project, r.assigneeId)} · {r.state === "ok" ? "Đã xác nhận" : r.state === "change" ? `Đề nghị điều chỉnh: ${r.note}` : r.assigneeId ? "Chưa xác nhận" : "Chưa có người nhận"}</small></span>
        </li>
      ))}</ul>
      {(f.unclear || []).length > 0 && <p className="pf-mute">Thông tin chưa rõ: {f.unclear.join("; ")}.</p>}
      {leader && st.changes > 0 && <div className="pf-act"><small>Sửa việc theo đề nghị (Bảng việc → mở việc → Sửa), rồi gửi lại để mọi người xác nhận.</small><button className="btn btn-outline btn-small" onClick={resend}>Gửi lại bộ khung</button></div>}
    </Card>
  );
}

/**
 * Cổng xác nhận ở trang làm bài: thành viên thấy mục tiêu chung, phần của mình, dữ liệu phải chờ và ai đang chờ mình;
 * đồng ý thì mới viết bài, chưa hợp lý thì đề nghị điều chỉnh ngay (gửi nhóm trưởng ở phần Trao đổi của việc).
 */
export function FrameGate({ project, task, tasks, draft, saveDraftPatch }) {
  const { actions, notify } = useApp();
  const f = project.frame;
  const mine = useMemo(() => myFrame(f, task.id, tasks), [f, task.id, tasks]);
  const [ask, setAsk] = useState(null);
  if (!mine) return null;
  const ack = draft?.frameAck?.v === f.v ? draft.frameAck : null;
  const who = id => (id ? memberName(project, id) : "chưa có người nhận");
  const agree = () => saveDraftPatch({ frameAck: { v: f.v, state: "ok", at: new Date().toISOString() } }, "Đã xác nhận bộ khung – bắt đầu làm bài.");
  const request = async e => {
    e.preventDefault();
    const note = String(ask || "").trim();
    if (note.length < 5) { notify("Ghi rõ điểm chưa hợp lý để nhóm trưởng điều chỉnh.", "error"); return; }
    await actions.addTaskComment(project, task, `Đề nghị điều chỉnh bộ khung: ${note}`).catch(() => {});
    await saveDraftPatch({ frameAck: { v: f.v, state: "change", note: note.slice(0, 300), at: new Date().toISOString() } }, "Đã gửi đề nghị điều chỉnh cho nhóm trưởng.");
    setAsk(null);
  };
  return (
    <section className="pf-gate" aria-label="Xác nhận bộ khung chung">
      <h3>Xác nhận bộ khung chung trước khi làm bài</h3>
      <p className="pf-goal"><b>Mục tiêu chung:</b> {f.goal || "—"}</p>
      <div className="pf-g3">
        <div><b>Phần của bạn</b><p>{mine.me.title}</p><small>Đầu ra: {mine.me.outputs || task.expectedOutput || "—"}</small></div>
        <div><b>Bạn cần nhận trước</b>{mine.waitFor.length ? <ul>{mine.waitFor.map(w => <li key={w.key}>{w.outputs || w.title} <small>· {w.assigneeId ? `từ ${who(w.assigneeId)}` : who("")} ({w.title}{w.status ? `, ${STATUS[w.status]?.label?.toLowerCase() || w.status}` : ""})</small></li>)}</ul> : <p className="pf-mute">Không phải chờ ai – bắt đầu được ngay.</p>}</div>
        <div><b>Đang chờ kết quả của bạn</b>{mine.waitingOnMe.length ? <ul>{mine.waitingOnMe.map(w => <li key={w.key}>{w.title} <small>· {who(w.assigneeId)}</small></li>)}</ul> : <p className="pf-mute">Không có phần nào phụ thuộc phần này.</p>}</div>
      </div>
      {ack?.state === "change" && <p className="pf-warn">Bạn đã đề nghị: “{ack.note}”. Chờ nhóm trưởng điều chỉnh – nếu đã thống nhất, bấm Đồng ý để bắt đầu.</p>}
      {ask === null ? (
        <div className="pf-act"><button className="btn btn-primary" onClick={agree}>Tôi đồng ý bộ khung</button><button className="btn btn-outline" onClick={() => setAsk("")}>Đề nghị điều chỉnh</button></div>
      ) : (
        <form className="pf-ask" onSubmit={request}>
          <textarea rows={3} value={ask} onChange={e => setAsk(e.target.value)} placeholder="VD: Phần chiến lược cần kết quả khảo sát, nhưng khảo sát xong ngày 5 mà hạn nháp của mình là ngày 6 – xin lùi 2 ngày." aria-label="Đề nghị điều chỉnh" autoFocus />
          <div className="pf-act"><button className="btn btn-primary btn-small">Gửi nhóm trưởng</button><button type="button" className="btn btn-outline btn-small" onClick={() => setAsk(null)}>Huỷ</button></div>
        </form>
      )}
      <small className="pf-mute">Bài viết bị khoá tới khi bạn đồng ý, để cả nhóm thống nhất mục tiêu, dữ liệu và kết quả bàn giao trước khi bắt đầu.</small>
    </section>
  );
}
