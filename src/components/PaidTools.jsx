// Tính năng trả phí của nhóm học tập (xem docs/GOI_DICH_VU.md).
// Plus – Study Engine (Ôn tập nhóm) · Pro – Requirement Checker (Kiểm tra yêu cầu đề bài).
// Bản thử nghiệm chưa dùng AI: nhóm tự nhập câu hỏi / tự đánh giá; ONTA lo phần theo dõi, luyện lại, giao việc và kiểm tra lại.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { Avatar, StatusBadge } from "./ui.jsx";
import { memberName, workers, isDone } from "../lib/task.js";
import { addDays, todayStr, formatShort, daysUntil } from "../lib/date.js";
import { copyText } from "../lib/utils.js";
import { planDates } from "../lib/studyPlan.js";
import { FEATURES, STATUS_LABEL, tierOf } from "../lib/plans.js";
import { LETTERS, splitRequirements, parseQuestionLine, topicMastery, clozeFromNotes } from "../lib/paid.js";

// ---------- Màn hình khi nhóm chưa có gói ----------
const PITCH = {
  work_desk: {
    icon: "✍️", problem: "Nhận phần bài khó mà không biết bắt đầu từ đâu, nguồn và bản nháp nằm rải rác.",
    steps: ["Viết phần bài ngay trong nhóm, tự động lưu", "Lưu nguồn và chèn trích dẫn vào đúng câu", "Tự kiểm tra thiếu ý, thiếu nguồn, trùng nguồn trước khi nộp", "Nộp cho nhóm trưởng duyệt từ cùng một chỗ"]
  },
  study_engine: {
    icon: "🧠", problem: "Nhóm học chung nhưng mỗi người yếu một phần, ôn mãi vẫn sai đúng chỗ cũ.",
    steps: ["Cả nhóm góp câu hỏi kèm nguồn vào một ngân hàng chung", "Mỗi người làm bài chẩn đoán – ONTA ghi lại câu sai, chủ đề chưa vững", "Luyện lại đúng câu đã sai, kiểm tra xem đã sửa được lỗi chưa", "Chủ đề yếu tự thành buổi ôn trước ngày thi (Việc của tôi, Lịch, Pomodoro)"]
  },
  ai_planning: {
    icon: "🧭", problem: "Nhóm trưởng mất nhiều thời gian tự đọc đề, chia việc, đặt mốc – và cả nhóm mỗi người hiểu mục tiêu một kiểu.",
    steps: ["Dán đề bài và rubric → ONTA tách yêu cầu, chỉ ra thông tin chưa rõ", "Dàn ý tổng có liên kết giữa các phần, lịch và mốc nháp đã được kiểm tra", "Tạo việc thật, cả nhóm xác nhận bộ khung trước khi bắt đầu viết"]
  },
  project_studio: {
    icon: "📦", problem: "Nhóm trưởng phải tự gom bài từng người, tự soát đủ chưa, rồi ghép thành hồ sơ nộp – sát hạn mới phát hiện thiếu.",
    steps: ["Kiểm tra sẵn sàng nộp: việc đã duyệt, minh chứng, yêu cầu đề bài, đóng góp", "Mỗi mục chưa ổn chỉ thẳng tới việc và người cần xử lý", "Sắp dàn ý báo cáo từ các phần đã duyệt", "Xuất hồ sơ đồ án ra Word: bìa, mục lục, từng phần, bảng yêu cầu, bảng đóng góp"]
  },
  library: {
    icon: "📚", problem: "Tài liệu mỗi người giữ một nơi; cần một ý phải lật cả giáo trình, còn bài nộp thì đầy lỗi trình bày khi ghép lại.",
    steps: ["Cả nhóm góp tài liệu vào Thư viện, sắp theo chủ đề, kèm nguồn", "Hỏi bằng câu thường – ONTA chỉ ra đúng đoạn và nguồn, không thấy thì nói không thấy", "Dán bài cần nộp – ONTA rà lỗi trình bày, viết tắt, câu trùng khi ghép bài", "Chấp nhận hoặc bỏ qua từng đề xuất, bản gốc luôn được giữ"]
  },
  change_control: {
    icon: "🔁", problem: "Sửa một con số ở khảo sát nhưng báo cáo, tài chính, slide vẫn dùng số cũ – tới lúc thuyết trình mới bị hỏi vì sao lệch.",
    steps: ["Ghi các số quan trọng vào sổ số liệu chung, kèm nguồn và phần đang dùng", "Khi số đổi, ONTA tìm việc, bài nộp, tài liệu còn số cũ", "Giao việc cập nhật cho đúng người phụ trách từng phần", "Lưu lịch sử: ai đổi, khi nào, vì sao; báo khi bài chưa cập nhật xong"]
  },
  group_delivery: {
    icon: "🤝", problem: "Có người bỏ dở, giảng viên góp ý chung chung, nhóm trưởng phải tự chia lại việc và tự ghép bài cuối.",
    steps: ["Bàn giao phần bỏ dở, người mới viết tiếp trên bản nháp cũ", "Dán góp ý của giảng viên, ONTA tách từng ý và gợi ý người sửa", "Nhóm trưởng xác nhận, ONTA tạo việc sửa và theo dõi tới khi xong", "Ghép các phần đã duyệt ra Word kèm bảng lỗi cuối"]
  },
  requirement_checker: {
    icon: "✅", problem: "Làm xong hết việc nhưng bài cuối vẫn thiếu ý so với đề bài và rubric.",
    steps: ["Dán đề bài / rubric – ONTA tách thành checklist yêu cầu", "Gắn mỗi yêu cầu với việc và bài nộp làm bằng chứng", "Yêu cầu còn thiếu → tạo việc bổ sung cho đúng người", "Người đó nộp, nhóm trưởng duyệt, ONTA nhắc kiểm tra lại"]
  }
};

export function LockedFeature({ featureId, role }) {
  const f = FEATURES.find(x => x.id === featureId);
  const p = PITCH[featureId];
  const tier = tierOf(f.tier);
  return (
    <div className="pt-locked">
      <div className="pt-locked-h"><span className="pt-ic">{p.icon}</span><div><span className={`tier-b ${f.tier}`}>{tier.name}</span><h3>{f.name}</h3><p>{p.problem}</p></div></div>
      <ol className="pt-steps">{p.steps.map((s, i) => <li key={s}><b>{i + 1}</b>{s}</li>)}</ol>
      <div className="pt-locked-f">
        <span>{f.tier === "plus"
          ? <>Tính năng thuộc gói <b>Plus</b> – gói cá nhân: bạn tự mua là dùng được ở mọi nhóm mình tham gia (hoặc nhóm có Pro). Hiện đang ở giai đoạn <b>{STATUS_LABEL[f.status].toLowerCase()}</b>.</>
          : <>Tính năng thuộc gói <b>Pro</b> của nhóm – nhóm trưởng mua, mọi thành viên dùng chung. Hiện đang ở giai đoạn <b>{STATUS_LABEL[f.status].toLowerCase()}</b>{role === "leader" ? "." : "; nhờ nhóm trưởng nâng cấp."}</>}</span>
        <button className="btn btn-primary" onClick={() => navigate(f.tier === "plus" ? "/thanh-toan?tier=plus" : role === "leader" ? "/thanh-toan?tier=pro" : "/bang-gia")}>{f.tier === "plus" ? "Mua Plus cho tôi" : role === "leader" ? "Nâng cấp nhóm lên Pro" : "Xem bảng giá"}</button>
      </div>
    </div>
  );
}

// =====================================================================
// PRO – Requirement Checker
// =====================================================================
export const REQ_STATUS = {
  todo: { label: "Chưa kiểm", cls: "s-todo" },
  ok: { label: "Đạt", cls: "s-ok" },
  review: { label: "Cần xem lại", cls: "s-review" },
  missing: { label: "Còn thiếu", cls: "s-missing" }
};

function FixTaskForm({ project, req, onDone, onCancel }) {
  const { actions, backend } = useApp();
  const people = workers(project);
  const [f, setF] = useState({ assigneeId: people[0]?.id || "", dueDate: addDays(todayStr(), 2), hours: 2 });
  const [busy, setBusy] = useState(false);
  const save = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      const id = await actions.createTask(project, {
        title: `Bổ sung: ${req.text.slice(0, 80)}`, assigneeId: f.assigneeId, dueDate: f.dueDate, hours: Number(f.hours) || 2, priority: "high",
        expectedOutput: `Phần bài đáp ứng yêu cầu: “${req.text}”`, description: "Tạo từ Kiểm tra yêu cầu đề bài. Nộp kết quả để nhóm trưởng duyệt và kiểm tra lại yêu cầu."
      });
      await backend.updateRequirement(project.id, req.id, { fixTaskId: id, status: "missing" });
      onDone();
    } catch { /* toast */ } finally { setBusy(false); }
  };
  return (
    <form className="rq-fix" onSubmit={save}>
      <label>Giao cho<select value={f.assigneeId} onChange={e => setF({ ...f, assigneeId: e.target.value })}>{people.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label>Hạn<input type="date" min={todayStr()} value={f.dueDate} onChange={e => setF({ ...f, dueDate: e.target.value })} /></label>
      <label>Giờ ước tính<input type="number" min="1" max="40" value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} /></label>
      <button className="btn btn-primary btn-small" disabled={busy || !f.assigneeId}>{busy ? "Đang giao…" : "Giao việc bổ sung"}</button>
      <button type="button" className="btn btn-outline btn-small" onClick={onCancel}>Huỷ</button>
    </form>
  );
}

export function RequirementChecker({ project, tasks, role }) {
  const { backend, notify, user } = useApp();
  const { query } = useRoute();
  const [reqs, setReqs] = useState(null);
  // Mở từ đề tài của giảng viên (Tủ tài liệu): điền sẵn nội dung đề để tách yêu cầu
  const fromAnn = (project.announcements || []).find(a => a.id === query.from);
  const [paste, setPaste] = useState(() => (fromAnn ? `${fromAnn.title}
${fromAnn.body || ""}` : ""));
  const [fixing, setFixing] = useState(null);
  const [filter, setFilter] = useState("all");
  const isLeader = role === "leader";
  useEffect(() => backend.watchRequirements(project.id, setReqs), [backend, project.id]);

  const byId = useMemo(() => Object.fromEntries(tasks.map(t => [t.id, t])), [tasks]);
  const parsed = splitRequirements(paste);
  const list = reqs || [];
  const count = s => list.filter(r => r.status === s).length;
  const pct = list.length ? Math.round((count("ok") / list.length) * 100) : 0;
  const run = async (fn, ok) => { try { await fn(); if (ok) notify(ok, "success"); } catch (e) { notify(e?.message || "Không lưu được.", "error"); } };
  const set = (r, patch, ok) => run(() => backend.updateRequirement(project.id, r.id, { ...patch, checkedBy: user.id }), ok);

  const importReqs = () => run(async () => {
    const start = list.length;
    await backend.addRequirements(project.id, parsed.map((text, i) => ({ text, order: start + i })));
    setPaste("");
  }, `Đã tạo ${parsed.length} yêu cầu`);
  const addOne = () => { const t = window.prompt("Nội dung yêu cầu:"); if (t?.trim()) run(() => backend.addRequirements(project.id, [{ text: t.trim(), order: list.length }]), "Đã thêm yêu cầu"); };
  const copyTable = async () => {
    const lines = [`BẢNG ĐỐI CHIẾU YÊU CẦU – ${project.name} (${formatShort(todayStr())})`, `Đạt ${count("ok")}/${list.length} (${pct}%)`, "",
      ...list.map((r, i) => { const t = byId[r.taskId]; return `${i + 1}. [${REQ_STATUS[r.status]?.label}] ${r.text}${t ? ` – việc: ${t.title} (${memberName(project, t.assigneeId)})` : ""}${r.note ? ` – ghi chú: ${r.note}` : ""}`; })];
    const ok = await copyText(lines.join("\n"));
    notify(ok ? "Đã sao chép bảng đối chiếu." : "Không sao chép được.", ok ? "success" : "error");
  };

  if (!reqs) return <div className="pt-card"><span className="ad-skel wide" /></div>;
  const shown = list.filter(r => filter === "all" || r.status === filter || (filter === "mine" && byId[r.fixTaskId]?.assigneeId === user.id));
  return (
    <div className="pt-card">
      <div className="pt-head">
        <div><span className="tier-b pro">Pro</span><h3>Kiểm tra yêu cầu đề bài</h3><p>Đối chiếu từng yêu cầu của đề bài / rubric với bài làm của nhóm. Thiếu đâu, giao bổ sung đúng người, duyệt xong thì kiểm tra lại.</p></div>
        {list.length > 0 && <button className="btn btn-outline btn-small" onClick={copyTable}>📋 Sao chép bảng đối chiếu</button>}
      </div>

      {list.length > 0 && (
        <div className="rq-sum">
          <div className="rq-bar"><span className="ok" style={{ width: `${pct}%` }} /><span className="review" style={{ width: `${(count("review") / list.length) * 100}%` }} /><span className="missing" style={{ width: `${(count("missing") / list.length) * 100}%` }} /></div>
          <div className="rq-legend">
            <b>{pct}% yêu cầu đã đạt</b>
            {[["all", `Tất cả ${list.length}`], ["missing", `Còn thiếu ${count("missing")}`], ["review", `Cần xem lại ${count("review")}`], ["todo", `Chưa kiểm ${count("todo")}`], ["ok", `Đạt ${count("ok")}`], !isLeader && ["mine", "Việc bổ sung của tôi"]].filter(Boolean).map(([id, t]) => (
              <button key={id} className={`rq-f ${filter === id ? "on" : ""}`} onClick={() => setFilter(id)}>{t}</button>
            ))}
          </div>
        </div>
      )}

      {isLeader && (
        <details className="rq-import" open={!list.length || Boolean(fromAnn)}>
          <summary>{list.length ? "+ Thêm yêu cầu từ đề bài / rubric" : "Bước 1 – Dán đề bài hoặc rubric"}</summary>
          {fromAnn && <p className="lp2-hint">Đã điền sẵn từ đề tài “{fromAnn.title}” của {fromAnn.byName || "giảng viên"} – xoá các dòng không phải yêu cầu trước khi tạo.</p>}
          <textarea value={paste} onChange={e => setPaste(e.target.value)} rows={6} placeholder={"Mỗi dòng một yêu cầu, ví dụ:\n1. Phân tích khách hàng mục tiêu\n2. Có bảng số liệu khảo sát ít nhất 30 người\n3. Có tài liệu tham khảo theo chuẩn APA\n4. Slide thuyết trình 10–12 trang"} />
          <div className="rq-import-f">
            <span>{parsed.length ? `ONTA tách được ${parsed.length} yêu cầu – kiểm tra lại trước khi tạo.` : "ONTA bỏ ký hiệu đầu dòng, số thứ tự và dòng trống."}</span>
            <button className="btn btn-outline btn-small" onClick={addOne}>+ Thêm 1 yêu cầu</button>
            <button className="btn btn-primary btn-small" disabled={!parsed.length} onClick={importReqs}>Tạo {parsed.length || ""} yêu cầu</button>
          </div>
          {parsed.length > 0 && <ol className="rq-preview">{parsed.map((t, i) => <li key={i}>{t}</li>)}</ol>}
        </details>
      )}

      {!list.length && !isLeader && <div className="pt-empty">Nhóm trưởng chưa nhập đề bài. Khi có, bạn sẽ thấy yêu cầu nào đã đạt, yêu cầu nào còn thiếu và phần bổ sung giao cho ai.</div>}

      <div className="rq-list">
        {shown.map(r => {
          const i = list.indexOf(r);
          const t = byId[r.taskId];
          const fix = byId[r.fixTaskId];
          const handoff = t && (t.handoffs || []).slice(-1)[0];
          const fixApproved = fix && isDone(fix);
          return (
            <div key={r.id} className={`rq-row ${REQ_STATUS[r.status]?.cls}`}>
              <span className="rq-n">{i + 1}</span>
              <div className="rq-main">
                <b>{r.text}</b>
                <div className="rq-meta">
                  {isLeader ? (
                    <select value={r.taskId || ""} onChange={e => set(r, { taskId: e.target.value })} title="Việc tạo ra phần này">
                      <option value="">— Gắn với việc nào? —</option>
                      {tasks.filter(x => !x.title.startsWith("Bổ sung:")).map(x => <option key={x.id} value={x.id}>{x.title} · {memberName(project, x.assigneeId)}</option>)}
                    </select>
                  ) : t && <span>Việc: <b>{t.title}</b> · {memberName(project, t.assigneeId)}</span>}
                  {handoff?.url && <a href={handoff.url} target="_blank" rel="noreferrer">📎 Bằng chứng: bài nộp {formatShort(handoff.at)}</a>}
                  {t && !handoff && <span className="rq-warn">Việc này chưa có bài nộp làm bằng chứng</span>}
                </div>
                {isLeader ? (
                  <input className="rq-note" defaultValue={r.note || ""} placeholder="Ghi chú đối chiếu – VD: thiếu bảng số liệu ở mục 3.2" onBlur={e => { if (e.target.value !== (r.note || "")) set(r, { note: e.target.value.trim() }); }} />
                ) : r.note && <p className="rq-notetxt">📝 {r.note}</p>}
                {fix && (
                  <div className={`rq-fixinfo ${fixApproved ? "done" : ""}`}>
                    <Avatar name={memberName(project, fix.assigneeId)} id={fix.assigneeId} size={22} />
                    <span>Bổ sung: <b>{memberName(project, fix.assigneeId)}</b> · hạn {formatShort(fix.dueDate)}{daysUntil(fix.dueDate) < 0 && !fixApproved ? " · đã quá hạn" : ""}</span>
                    <StatusBadge task={fix} />
                    {fixApproved && r.status !== "ok" && <em>Đã duyệt phần bổ sung – kiểm tra lại yêu cầu này</em>}
                  </div>
                )}
                {fixing === r.id && <FixTaskForm project={project} req={r} onCancel={() => setFixing(null)} onDone={() => setFixing(null)} />}
              </div>
              <div className="rq-side">
                {isLeader ? (
                  <div className="rq-status">{Object.entries(REQ_STATUS).map(([id, s]) => <button key={id} className={`${s.cls} ${r.status === id ? "on" : ""}`} onClick={() => set(r, { status: id, checkedAt: new Date().toISOString() })}>{s.label}</button>)}</div>
                ) : <span className={`rq-pill ${REQ_STATUS[r.status]?.cls}`}>{REQ_STATUS[r.status]?.label}</span>}
                {isLeader && (r.status === "missing" || r.status === "review") && !fix && fixing !== r.id && <button className="btn btn-primary btn-small" onClick={() => setFixing(r.id)}>+ Giao việc bổ sung</button>}
                {isLeader && <button className="rq-del" title="Xoá yêu cầu" onClick={() => { if (window.confirm("Xoá yêu cầu này?")) run(() => backend.deleteRequirement(project.id, r.id)); }}>×</button>}
              </div>
            </div>
          );
        })}
        {list.length > 0 && !shown.length && <div className="pt-empty">Không có yêu cầu nào trong mục này.</div>}
      </div>
      <p className="pt-foot">Bản thử nghiệm: nhóm trưởng tự đánh giá Đạt / Còn thiếu dựa trên bài nộp. ONTA không thay giảng viên chấm bài. AI đối chiếu tự động sẽ có ở bản sau.</p>
    </div>
  );
}

// =====================================================================
// PLUS – Study Engine (Ôn tập nhóm)
// =====================================================================
const LEVEL_TXT = { new: "Chưa luyện", weak: "Chưa vững", mid: "Đang tiến bộ", good: "Vững" };

function pickQuestions(questions, stats, mode, n = 10) {
  const shuffle = a => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(x => x[1]);
  if (mode === "weak") {
    const wrongLast = questions.filter(q => stats[q.id]?.last === "wrong");
    const everWrong = questions.filter(q => stats[q.id]?.wrong && stats[q.id]?.last !== "wrong");
    const weakTopics = new Set(topicMastery(questions, stats).filter(t => t.level === "weak" || t.level === "new").map(t => t.topic));
    const unseenWeak = questions.filter(q => !stats[q.id] && weakTopics.has(q.topic));
    return [...new Map([...shuffle(wrongLast), ...shuffle(everWrong), ...shuffle(unseenWeak)].map(q => [q.id, q])).values()].slice(0, n);
  }
  // Chẩn đoán: rải đều các chủ đề
  const groups = Object.values(questions.reduce((m, q) => ((m[q.topic] ||= []).push(q), m), {})).map(shuffle);
  const out = [];
  for (let i = 0; out.length < Math.min(n, questions.length); i++) groups.forEach(g => { if (g[i] && out.length < n) out.push(g[i]); });
  return shuffle(out);
}

function Quiz({ project, questions, stats, mode, onExit }) {
  const { backend, user, notify } = useApp();
  const [list] = useState(() => pickQuestions(questions, stats, mode));
  const [i, setI] = useState(0);
  const [chosen, setChosen] = useState(null);
  const [local, setLocal] = useState(stats);
  const [log, setLog] = useState([]);
  if (!list.length) return <div className="pt-empty">{mode === "weak" ? "Bạn chưa có câu sai nào để luyện lại – làm bài chẩn đoán trước nhé." : "Chưa có câu hỏi."}<button className="btn btn-outline btn-small" onClick={onExit}>Quay lại</button></div>;

  const q = list[i];
  const answer = async idx => {
    if (chosen !== null) return;
    setChosen(idx);
    const ok = idx === q.answer;
    const prev = local[q.id] || { right: 0, wrong: 0 };
    const next = { ...local, [q.id]: { right: prev.right + (ok ? 1 : 0), wrong: prev.wrong + (ok ? 0 : 1), last: ok ? "right" : "wrong", at: new Date().toISOString(), fixed: ok && prev.wrong > 0 } };
    setLocal(next);
    setLog(l => [...l, { q, ok, fixed: ok && prev.last === "wrong" }]);
    try { await backend.saveStudyStats(user.id, project.id, next); } catch (e) { notify(e?.message || "Không lưu được kết quả.", "error"); }
  };
  const flag = async () => {
    try { await backend.updateQuestion(project.id, q.id, { flags: [...new Set([...(q.flags || []), user.id])] }); notify("Đã báo câu hỏi có vấn đề – người viết và nhóm trưởng sẽ thấy.", "success"); } catch (e) { notify(e?.message || "Không gửi được.", "error"); }
  };

  if (i >= list.length) {
    const right = log.filter(x => x.ok).length;
    const fixed = log.filter(x => x.fixed).length;
    const wrongTopics = [...new Set(log.filter(x => !x.ok).map(x => x.q.topic))];
    return (
      <div className="qz-done">
        <b className="qz-score">{right}/{log.length}</b>
        <span>{mode === "weak" ? "Luyện điểm yếu" : "Bài chẩn đoán"} · đúng {Math.round((right / log.length) * 100)}%</span>
        {fixed > 0 && <p className="qz-fixed">🎉 Bạn đã sửa được {fixed} lỗi sai trước đây.</p>}
        {wrongTopics.length ? <p>Cần ôn thêm: <b>{wrongTopics.join(", ")}</b></p> : <p>Không sai câu nào – tuyệt vời!</p>}
        <div className="lp2-actions"><button className="btn btn-primary" onClick={onExit}>Xem hồ sơ ôn tập</button></div>
      </div>
    );
  }

  return (
    <div className="qz">
      <div className="qz-top"><span>{mode === "weak" ? "Luyện điểm yếu" : "Bài chẩn đoán"} · câu {i + 1}/{list.length}</span><span className="qz-topic">{q.topic}</span><button className="ac-link" onClick={onExit}>Thoát</button></div>
      <div className="qz-prog"><span style={{ width: `${(i / list.length) * 100}%` }} /></div>
      <h4>{q.q}</h4>
      <div className="qz-opts">
        {q.options.map((o, k) => {
          const cls = chosen === null ? "" : k === q.answer ? "right" : k === chosen ? "wrong" : "dim";
          return <button key={k} className={`qz-opt ${cls}`} onClick={() => answer(k)}><b>{LETTERS[k]}</b>{o}</button>;
        })}
      </div>
      {chosen !== null && (
        <div className={`qz-explain ${chosen === q.answer ? "ok" : "bad"}`}>
          <b>{chosen === q.answer ? "Chính xác!" : `Chưa đúng – đáp án ${LETTERS[q.answer]}`}</b>
          {q.explain && <p>{q.explain}</p>}
          {q.source && <small>📖 Nguồn: {q.source}</small>}
          <div className="qz-next"><button className="ac-link" onClick={flag}>Câu này sai?</button><button className="btn btn-primary btn-small" onClick={() => { setChosen(null); setI(i + 1); }}>{i + 1 < list.length ? "Câu tiếp →" : "Xem kết quả"}</button></div>
        </div>
      )}
    </div>
  );
}

function QuestionForm({ project, topics, onDone }) {
  const { backend, user, notify } = useApp();
  const empty = { topic: topics[0] || "", q: "", options: ["", "", "", ""], answer: 0, explain: "", source: "" };
  const [f, setF] = useState(empty);
  const [bulk, setBulk] = useState("");
  const [notes, setNotes] = useState({ text: "", topic: topics[0] || "", source: "" });
  const cloze = clozeFromNotes(notes.text, notes.topic.trim(), notes.source.trim());
  const termCount = new Set([...notes.text.matchAll(/\*\*(.+?)\*\*/g)].map(m => m[1].trim())).size;
  const parsed = bulk.split(/\r?\n/).filter(l => l.trim()).map(parseQuestionLine);
  const good = parsed.filter(Boolean);
  const save = async list => {
    try { await backend.addQuestions(project.id, list.map(x => ({ ...x, by: user.id, byName: user.name }))); notify(`Đã thêm ${list.length} câu hỏi`, "success"); onDone?.(); return true; }
    catch (e) { notify(e?.message || "Không lưu được.", "error"); return false; }
  };
  const submit = async e => {
    e.preventDefault();
    const options = f.options.map(o => o.trim()).filter(Boolean);
    if (!f.topic.trim() || !f.q.trim() || options.length < 2 || !f.options[f.answer]?.trim()) { notify("Cần chủ đề, câu hỏi, ít nhất 2 đáp án và chọn đáp án đúng.", "error"); return; }
    const answer = options.indexOf(f.options[f.answer].trim());
    if (await save([{ topic: f.topic.trim(), q: f.q.trim(), options, answer, explain: f.explain.trim(), source: f.source.trim() }])) setF({ ...empty, topic: f.topic });
  };
  return (
    <div className="qf">
      <form onSubmit={submit} className="qf-one">
        <div className="qf-row">
          <input list="qf-topics" value={f.topic} onChange={e => setF({ ...f, topic: e.target.value })} placeholder="Chủ đề – VD: Chương 3 · Cung cầu" />
          <datalist id="qf-topics">{topics.map(t => <option key={t} value={t} />)}</datalist>
          <input value={f.source} onChange={e => setF({ ...f, source: e.target.value })} placeholder="Nguồn – VD: Giáo trình tr.45" />
        </div>
        <textarea rows={2} value={f.q} onChange={e => setF({ ...f, q: e.target.value })} placeholder="Câu hỏi" />
        <div className="qf-opts">
          {f.options.map((o, k) => (
            <label key={k} className={f.answer === k ? "on" : ""}>
              <input type="radio" name="qf-ans" checked={f.answer === k} onChange={() => setF({ ...f, answer: k })} title="Đáp án đúng" />
              <b>{LETTERS[k]}</b><input value={o} onChange={e => setF({ ...f, options: f.options.map((x, j) => (j === k ? e.target.value : x)) })} placeholder={k < 2 ? "Đáp án" : "Đáp án (tuỳ chọn)"} />
            </label>
          ))}
        </div>
        <input value={f.explain} onChange={e => setF({ ...f, explain: e.target.value })} placeholder="Giải thích vì sao đúng (theo tài liệu)" />
        <button className="btn btn-primary btn-small">Thêm câu hỏi</button>
      </form>
      <details className="qf-bulk qf-notes" open>
        <summary>✨ Tạo câu hỏi từ ghi chú / tài liệu</summary>
        <p className="lp2-hint">Dán ghi chú hoặc đoạn tài liệu, bôi <code>**từ khoá**</code> cần nhớ. Mỗi câu có từ khoá thành một câu hỏi điền khuyết; đáp án nhiễu lấy từ các từ khoá khác – luôn đúng theo tài liệu của bạn.</p>
        <div className="qf-row">
          <input list="qf-topics" value={notes.topic} onChange={e => setNotes({ ...notes, topic: e.target.value })} placeholder="Chủ đề – VD: Chương 2 · STP" />
          <input value={notes.source} onChange={e => setNotes({ ...notes, source: e.target.value })} placeholder="Nguồn – VD: Slide buổi 4" />
        </div>
        <textarea rows={5} value={notes.text} onChange={e => setNotes({ ...notes, text: e.target.value })} placeholder={`STP gồm **phân khúc**, chọn thị trường mục tiêu và **định vị**.
Luật cầu: khi giá tăng thì lượng cầu **giảm**.
Gen Z tìm hiểu sản phẩm nhiều nhất qua **TikTok**.`} />
        {cloze.length > 0 && <ol className="rq-preview">{cloze.slice(0, 3).map((c, i) => <li key={i}>{c.q.replace("Điền vào chỗ trống: ", "")} → <b>{c.options[c.answer]}</b></li>)}{cloze.length > 3 && <li>… và {cloze.length - 3} câu nữa</li>}</ol>}
        <div className="rq-import-f"><span>{!notes.text.trim() ? "" : termCount < 2 ? "Cần đánh dấu ít nhất 2 từ khoá khác nhau." : !notes.topic.trim() ? "Nhập chủ đề." : `Tạo được ${cloze.length} câu hỏi từ ${termCount} từ khoá.`}</span><button className="btn btn-primary btn-small" disabled={!cloze.length || !notes.topic.trim()} onClick={async () => { if (await save(cloze)) setNotes({ ...notes, text: "" }); }}>Thêm {cloze.length || ""} câu</button></div>
      </details>
      <details className="qf-bulk">
        <summary>Nhập nhanh nhiều câu</summary>
        <p className="lp2-hint">Mỗi dòng: <code>Chủ đề | Câu hỏi | A | B | C | D | Đáp án (A–D) | Giải thích | Nguồn</code></p>
        <textarea rows={4} value={bulk} onChange={e => setBulk(e.target.value)} placeholder="Chương 3 | Khi giá tăng, lượng cầu thường… | Tăng | Giảm | Không đổi | Không xác định | B | Luật cầu | Giáo trình tr.45" />
        <div className="rq-import-f"><span>{bulk.trim() ? `Đọc được ${good.length}/${parsed.length} dòng${good.length < parsed.length ? " – dòng lỗi sẽ bị bỏ qua" : ""}` : ""}</span><button className="btn btn-primary btn-small" disabled={!good.length} onClick={async () => { if (await save(good)) setBulk(""); }}>Thêm {good.length || ""} câu</button></div>
      </details>
    </div>
  );
}

export function StudyEngine({ project, role }) {
  const { backend, user, notify } = useApp();
  const [questions, setQuestions] = useState(null);
  const [stats, setStats] = useState({});
  const [view, setView] = useState("home");
  const [examDate, setExamDate] = useState(addDays(todayStr(), 7));
  useEffect(() => backend.watchQuestions(project.id, setQuestions), [backend, project.id]);
  useEffect(() => backend.watchStudyStats(user.id, project.id, setStats), [backend, user.id, project.id]);

  if (!questions) return <div className="pt-card"><span className="ad-skel wide" /></div>;
  const topics = [...new Set(questions.map(q => q.topic))];
  const mastery = topicMastery(questions, stats);
  const seen = questions.filter(q => stats[q.id]).length;
  const wrongNow = questions.filter(q => stats[q.id]?.last === "wrong");
  const fixedCount = questions.filter(q => stats[q.id]?.wrong && stats[q.id]?.last === "right").length;
  const weak = mastery.filter(t => t.level === "weak" || (t.level === "mid" && t.lastWrong));

  const planReview = async () => {
    const dates = planDates(examDate, weak.length);
    if (!dates.length) { notify("Chọn ngày thi sau hôm nay.", "error"); return; }
    try {
      for (const [k, d] of dates.entries()) await backend.addPersonal(user.id, { title: `Ôn ${weak[k].topic} (${project.name})`, type: "Ôn thi", level: "Khó", dueDate: d, hours: 1 });
      notify(`Đã thêm ${dates.length} buổi ôn chủ đề yếu vào Việc của tôi và Lịch.`, "success");
    } catch (e) { notify(e?.message || "Không tạo được lịch ôn.", "error"); }
  };

  if (view === "diag" || view === "weak") return <div className="pt-card"><Quiz project={project} questions={questions} stats={stats} mode={view} onExit={() => setView("home")} /></div>;

  return (
    <div className="pt-card">
      <div className="pt-head">
        <div><span className="tier-b plus">Plus</span><h3>Ôn tập nhóm</h3><p>Cả nhóm góp chung câu hỏi có nguồn; mỗi người có sổ lỗi sai riêng và luyện lại đúng chỗ còn yếu.</p></div>
      </div>
      <div className="se-tabs">{[["home", "Hồ sơ ôn tập của tôi"], ["bank", `Ngân hàng câu hỏi (${questions.length})`]].map(([id, t]) => <button key={id} className={view === id ? "on" : ""} onClick={() => setView(id)}>{t}</button>)}</div>

      {view === "home" && (questions.length ? (
        <>
          <div className="se-kpis">
            <div><small>Đã luyện</small><b>{seen}/{questions.length}</b></div>
            <div className={wrongNow.length ? "bad" : ""}><small>Đang sai</small><b>{wrongNow.length}</b></div>
            <div className="good"><small>Lỗi đã sửa</small><b>{fixedCount}</b></div>
            <div><small>Chủ đề vững</small><b>{mastery.filter(t => t.level === "good").length}/{mastery.length}</b></div>
          </div>
          <div className="se-start">
            <button className="se-btn" onClick={() => setView("diag")}><b>🎯 Bài chẩn đoán</b><span>10 câu rải đều các chủ đề – tìm chỗ chưa vững</span></button>
            <button className="se-btn hot" disabled={!wrongNow.length && !questions.some(q => stats[q.id]?.wrong)} onClick={() => setView("weak")}><b>🔁 Luyện điểm yếu</b><span>{wrongNow.length ? `${wrongNow.length} câu đang sai + chủ đề yếu` : "Làm chẩn đoán trước để có câu cần luyện"}</span></button>
          </div>
          <div className="se-topics">
            {mastery.map(t => (
              <div key={t.topic} className={`se-topic lv-${t.level}`}>
                <span><b>{t.topic}</b><small>{t.seen}/{t.total} câu đã luyện{t.lastWrong ? ` · ${t.lastWrong} câu đang sai` : ""}</small></span>
                <div className="se-meter"><i style={{ width: `${Math.round((t.acc ?? 0) * 100)}%` }} /></div>
                <em>{t.acc === null ? "—" : `${Math.round(t.acc * 100)}%`} · {LEVEL_TXT[t.level]}</em>
              </div>
            ))}
          </div>
          {weak.length > 0 && (
            <div className="se-plan">
              <span>📅 Biến <b>{weak.length} chủ đề chưa vững</b> thành buổi ôn trước ngày thi</span>
              <input type="date" min={addDays(todayStr(), 1)} value={examDate} onChange={e => setExamDate(e.target.value)} />
              <button className="btn btn-primary btn-small" onClick={planReview}>Lên lịch ôn</button>
            </div>
          )}
        </>
      ) : (
        <div className="pt-empty">Ngân hàng câu hỏi đang trống. Mỗi thành viên thêm vài câu từ phần mình phụ trách – càng nhiều câu, bài chẩn đoán càng chính xác.<button className="btn btn-primary btn-small" onClick={() => setView("bank")}>Thêm câu hỏi đầu tiên</button></div>
      ))}

      {view === "bank" && (
        <>
          <QuestionForm project={project} topics={topics} />
          <div className="se-bank">
            {topics.map(tp => (
              <div key={tp} className="se-bank-g">
                <small>{tp} · {questions.filter(q => q.topic === tp).length} câu</small>
                {questions.filter(q => q.topic === tp).map(q => (
                  <div key={q.id} className={`se-q ${(q.flags || []).length ? "flagged" : ""}`}>
                    <span><b>{q.q}</b><small>Đáp án {LETTERS[q.answer]}: {q.options[q.answer]} · {q.byName || memberName(project, q.by)}{q.source ? ` · ${q.source}` : ""}{(q.flags || []).length ? ` · ⚠ ${q.flags.length} người báo sai` : ""}</small></span>
                    {(q.by === user.id || role === "leader") && <button className="rq-del" title="Xoá" onClick={async () => { if (window.confirm("Xoá câu hỏi này?")) { try { await backend.deleteQuestion(project.id, q.id); } catch (e) { notify(e?.message, "error"); } } }}>×</button>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
      <p className="pt-foot">Bản thử nghiệm: câu hỏi do nhóm nhập. Bản sau ONTA sẽ dùng AI tạo câu hỏi từ tài liệu nhóm, luôn kèm đoạn trích làm căn cứ.</p>
    </div>
  );
}
