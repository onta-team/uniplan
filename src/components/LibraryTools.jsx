// PLUS – Thư viện học tập + Sửa tài liệu · PRO – Kiểm soát thay đổi (xem docs/GOI_DICH_VU.md).
// Bản thử nghiệm chưa dùng AI: tìm đoạn và rà lỗi bằng thuật toán, không tự viết nội dung, không đoán.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { memberName, isDone, workers } from "../lib/task.js";
import { addDays, todayStr, formatShort } from "../lib/date.js";
import { copyText } from "../lib/utils.js";
import { useDraft } from "../lib/draft.js";
import { purgeTrash, trashDaysLeft, TRASH_DAYS } from "../lib/trash.js";
import { MAX_DOC_CHARS, searchLibrary, highlightParts, reviewDocument, applyFixes, ISSUE_KIND, findImpacted, factStatus } from "../lib/docTools.js";

const dateOf = iso => formatShort(String(iso || "").slice(0, 10));
const canManage = (d, user, role) => d.by === user.id || role === "leader";

// ---------- Thư viện ----------
function Ask({ docs }) {
  const [q, setQ] = useState("");
  const [topic, setTopic] = useState("");
  const [result, setResult] = useState(null);
  const { notify } = useApp();
  const topics = [...new Set(docs.map(d => d.topic).filter(Boolean))];
  const submit = e => { e.preventDefault(); if (q.trim()) setResult({ q: q.trim(), ...searchLibrary(docs, q, { topic }) }); };
  const cite = h => copyText(`“${h.text}” (${h.title}${h.source ? `, ${h.source}` : ""}, đoạn ${h.index})`).then(() => notify("Đã sao chép trích dẫn", "success"));
  return (
    <div className="lb-ask">
      <form className="lb-q" onSubmit={submit}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Ví dụ: định vị thương hiệu là gì?" aria-label="Câu hỏi" />
        {topics.length > 1 && <select value={topic} onChange={e => setTopic(e.target.value)} aria-label="Chủ đề"><option value="">Mọi chủ đề</option>{topics.map(t => <option key={t}>{t}</option>)}</select>}
        <button className="btn btn-primary" disabled={!q.trim()}>Tìm trong tài liệu</button>
      </form>
      {!result && <p className="lb-hint">ONTA chỉ ra đúng đoạn trong tài liệu của nhóm để bạn tự đọc và trích dẫn, không tự viết câu trả lời.</p>}
      {result && !result.found && (
        <div className="lb-none"><b>Không tìm thấy trong {docs.length} tài liệu của nhóm</b><span>{result.terms.length ? `Không có đoạn nào chứa đủ từ khoá của “${result.q}”. Thử từ khoá khác hoặc thêm tài liệu – ONTA không đoán khi không có bằng chứng.` : "Câu hỏi chưa có từ khoá cụ thể – thử gõ rõ khái niệm cần tìm."}</span></div>
      )}
      {result?.found && (
        <div className="lb-hits">
          {result.hits.map(h => (
            <article key={`${h.docId}-${h.index}`} className="lb-hit">
              <header><b>{h.title}</b><span>Đoạn {h.index}{h.source ? ` · ${h.source}` : ""}</span>{h.coverage < 1 && <em>Khớp một phần</em>}</header>
              <p>{highlightParts(h.text, result.terms).map((p, i) => p.on ? <mark key={i}>{p.t}</mark> : p.t)}</p>
              <button className="ac-link" onClick={() => cite(h)}>Sao chép trích dẫn</button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

const EMPTY_DOC = { title: "", topic: "", source: "", text: "" };

function AddDoc({ project, onDone }) {
  const { backend, user, notify } = useApp();
  const [f, setF, clearDraft] = useDraft(`draft:${project.id}:library`, EMPTY_DOC);
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const tooLong = f.text.length > MAX_DOC_CHARS;
  const pick = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(txt|md|csv)$/i.test(file.name)) { notify("Bản này đọc được file .txt, .md, .csv. Với Word / PDF: mở file, chọn tất cả, sao chép rồi dán vào ô bên dưới.", "error"); e.target.value = ""; return; }
    setF(x => ({ ...x, title: x.title || file.name.replace(/\.\w+$/, "") }));
    const text = await file.text();
    setF(x => ({ ...x, text }));
  };
  const save = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      await backend.addLibraryDoc(project.id, { title: f.title.trim(), topic: f.topic.trim(), source: f.source.trim(), text: f.text.trim(), by: user.id, byName: user.name });
      notify("Đã thêm vào Thư viện nhóm", "success");
      clearDraft();
      onDone();
    } catch (err) { notify(err.message, "error"); } finally { setBusy(false); }
  };
  return (
    <form className="lb-form" onSubmit={save}>
      <label>Tên tài liệu<input required value={f.title} onChange={set("title")} placeholder="Tóm tắt Chương 2" /></label>
      <label>Chủ đề<input value={f.topic} onChange={set("topic")} placeholder="Chương 2" /></label>
      <label>Nguồn<input value={f.source} onChange={set("source")} placeholder="Giáo trình tr.30–44" /></label>
      <label className="wide">Nội dung<textarea required rows="8" value={f.text} onChange={set("text")} placeholder="Dán nội dung tài liệu vào đây" /></label>
      <div className="wide lb-form-f">
        <label className="lb-file">Hoặc chọn file .txt, .md<input type="file" accept=".txt,.md,.csv" onChange={pick} /></label>
        <small className={tooLong ? "ac-err" : ""}>{f.text.length.toLocaleString("vi-VN")} / {MAX_DOC_CHARS.toLocaleString("vi-VN")} ký tự</small>
        <button type="button" className="btn btn-outline btn-small" onClick={() => { clearDraft(); onDone(); }}>Huỷ</button>
        <button className="btn btn-primary btn-small" disabled={busy || tooLong || !f.title.trim() || !f.text.trim()}>{busy ? "Đang lưu…" : "Lưu vào Thư viện"}</button>
      </div>
    </form>
  );
}

function Docs({ project, docs, trash, role, onRepair }) {
  const { backend, user, notify } = useApp();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(null);
  const remove = async d => {
    try { await backend.updateLibraryDoc(project.id, d.id, { deletedAt: new Date().toISOString(), deletedBy: user.id }); notify("Đã chuyển vào thùng rác, khôi phục được trong 30 ngày", "success"); } catch (e) { notify(e.message, "error"); }
  };
  const restore = async d => {
    try { await backend.updateLibraryDoc(project.id, d.id, { deletedAt: null, deletedBy: null }); notify("Đã khôi phục tài liệu", "success"); } catch (e) { notify(e.message, "error"); }
  };
  const purge = async d => {
    if (!window.confirm(`Xoá hẳn “${d.title}”? Không khôi phục được nữa.`)) return;
    try { await backend.deleteLibraryDoc(project.id, d.id); } catch (e) { notify(e.message, "error"); }
  };
  return (
    <div className="lb-docs">
      {adding ? <AddDoc project={project} onDone={() => setAdding(false)} /> : <button className="btn btn-outline btn-small lb-add" onClick={() => setAdding(true)}>+ Thêm tài liệu</button>}
      {!docs.length && !adding && <div className="lb-none"><b>Thư viện nhóm còn trống</b><span>Thêm giáo trình tóm tắt, ghi chú, bài đọc – sau đó cả nhóm hỏi được trên chính tài liệu này.</span></div>}
      {docs.map(d => (
        <article key={d.id} className="lb-doc">
          <header>
            <button className="lb-doc-t" onClick={() => setOpen(open === d.id ? null : d.id)}><b>{d.title}</b><small>{[d.topic, d.source, `${d.byName || "Thành viên"} · ${dateOf(d.createdAt)}`, d.original ? "đã sửa, còn giữ bản gốc" : ""].filter(Boolean).join(" · ")}</small></button>
            {d.url && <a className="ac-link" href={d.url} target="_blank" rel="noopener noreferrer">Mở nguồn</a>}
            <button className="ac-link" onClick={() => onRepair(d)}>Rà lỗi</button>
            {canManage(d, user, role) && <button className="ac-link lb-del" onClick={() => remove(d)}>Xoá</button>}
          </header>
          {open === d.id && <pre>{d.text}</pre>}
        </article>
      ))}
      {trash.length > 0 && (
        <details className="room-more file-trash">
          <summary><b>Thùng rác ({trash.length})</b><span>Tự xoá sau {TRASH_DAYS} ngày</span></summary>
          {trash.map(d => (
            <div key={d.id} className="file-trash-row">
              <span><b>{d.title}</b><small>còn {trashDaysLeft(d)} ngày</small></span>
              {canManage(d, user, role) && <button className="btn btn-outline btn-small" onClick={() => restore(d)}>Khôi phục</button>}
              {canManage(d, user, role) && <button className="btn btn-outline btn-small td-del" onClick={() => purge(d)}>Xoá hẳn</button>}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

// ---------- Sửa tài liệu ----------
function Repair({ project, target }) {
  const { backend, user, notify } = useApp();
  const [text, setText] = useDraft(`draft:${project.id}:repair`);
  const [issues, setIssues] = useState(null);
  const [state, setState] = useState({}); // id → "ok" | "skip"
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const run = value => {
    setIssues(reviewDocument(value));
    setState({});
  };
  useEffect(() => {
    if (!target) return;
    setText(target.text);
    setTitle(`${target.title} (đã sửa)`);
    run(target.text);
  }, [target]);

  const accepted = useMemo(() => Object.keys(state).filter(id => state[id] === "ok"), [state]);
  const result = useMemo(() => (issues ? applyFixes(text, issues, accepted) : text), [text, issues, accepted]);
  const fixable = (issues || []).filter(i => i.fix !== null);
  const groups = useMemo(() => {
    const m = {};
    for (const i of issues || []) m[i.kind] = (m[i.kind] || 0) + 1;
    return Object.entries(m);
  }, [issues]);
  const context = i => [text.slice(Math.max(0, i.start - 28), i.start).replace(/^\S*\s/, "…"), text.slice(i.end, i.end + 28)];

  const saveNew = async () => {
    setBusy(true);
    try {
      await backend.addLibraryDoc(project.id, { title: title.trim() || "Tài liệu đã sửa", topic: target?.topic || "", source: target?.source || "", text: result, original: text, by: user.id, byName: user.name });
      notify("Đã lưu bản sửa vào Thư viện, bản gốc vẫn được giữ", "success");
    } catch (e) { notify(e.message, "error"); } finally { setBusy(false); }
  };

  return (
    <div className="lb-repair">
      <div className="lb-editor">
        <label htmlFor="lb-text">Dán bài cần rà (bài của bạn, hoặc bản ghép của cả nhóm)</label>
        <textarea id="lb-text" rows="9" value={text} onChange={e => { setText(e.target.value); setIssues(null); }} placeholder="Dán nội dung báo cáo vào đây…" />
        <div className="lb-form-f">
          <small>Bài được rà ngay trên trình duyệt, không gửi đi đâu cho tới khi bạn bấm lưu.</small>
          <button className="btn btn-primary btn-small" disabled={!text.trim()} onClick={() => run(text)}>Rà soát</button>
        </div>
      </div>
      {issues && !issues.length && <div className="lb-clean"><b>Không thấy lỗi trình bày nào ✓</b><span>ONTA chỉ rà hình thức. Nội dung và lập luận vẫn cần người đọc lại.</span></div>}
      {issues?.length > 0 && (
        <>
          <div className="lb-sum">
            <b>{issues.length} điểm cần xem</b>
            {groups.map(([k, n]) => <span key={k} className={`lb-kind ${ISSUE_KIND[k].tone}`}>{ISSUE_KIND[k].label}: {n}</span>)}
            {fixable.length > 0 && <button className="btn btn-outline btn-small" onClick={() => setState(Object.fromEntries(fixable.map(i => [i.id, "ok"])))}>Chấp nhận {fixable.length} đề xuất sửa</button>}
          </div>
          <ul className="lb-issues">
            {issues.map(i => {
              const [before, after] = context(i);
              const st = state[i.id];
              return (
                <li key={i.id} className={st ? `is-${st}` : ""}>
                  <div className="lb-issue-b">
                    <span className={`lb-kind ${ISSUE_KIND[i.kind].tone}`}>{ISSUE_KIND[i.kind].label}</span>
                    <p className="lb-ctx">{before}<del>{i.original}</del>{i.fix !== null && <ins>{i.fix}</ins>}{after}</p>
                    <small>{i.why}</small>
                  </div>
                  {i.fix !== null
                    ? <div className="lb-issue-a">
                        <button className={`btn btn-small ${st === "ok" ? "btn-primary" : "btn-outline"}`} onClick={() => setState({ ...state, [i.id]: st === "ok" ? undefined : "ok" })}>{st === "ok" ? "Đã nhận ✓" : "Chấp nhận"}</button>
                        <button className="btn btn-small btn-outline" onClick={() => setState({ ...state, [i.id]: st === "skip" ? undefined : "skip" })}>{st === "skip" ? "Đã bỏ qua" : "Bỏ qua"}</button>
                      </div>
                    : <span className="lb-self">Bạn tự quyết</span>}
                </li>
              );
            })}
          </ul>
          <div className="lb-result">
            <label htmlFor="lb-out">Bản sau khi sửa ({accepted.length} đề xuất đã nhận) – bản gốc ở ô trên giữ nguyên</label>
            <textarea id="lb-out" rows="7" readOnly value={result} />
            <div className="lb-form-f">
              <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Tên khi lưu vào Thư viện" aria-label="Tên tài liệu" />
              <button className="btn btn-outline btn-small" onClick={() => copyText(result).then(() => notify("Đã sao chép bản đã sửa", "success"))}>Sao chép</button>
              <button className="btn btn-primary btn-small" disabled={busy} onClick={saveNew}>{busy ? "Đang lưu…" : "Lưu vào Thư viện"}</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function LibraryRoom({ project, role }) {
  const { backend, notify, user } = useApp();
  const [all, setDocs] = useState(null);
  const [view, setView] = useState("ask");
  const [target, setTarget] = useState(null);
  const docs = all && all.filter(d => !d.deletedAt);
  const trash = useMemo(() => purgeTrash((all || []).filter(d => d.deletedAt)), [all]);
  // Hết hạn giữ thì dọn thật, chỉ người có quyền xoá mới dọn được
  useEffect(() => {
    const kept = new Set(trash.map(d => d.id));
    (all || []).filter(d => d.deletedAt && !kept.has(d.id) && canManage(d, user, role)).forEach(d => backend.deleteLibraryDoc(project.id, d.id).catch(() => {}));
  }, [all, trash, user, role, backend, project.id]);
  useEffect(() => backend.watchLibrary(project.id, setDocs, () => { setDocs([]); notify("Không tải được Thư viện nhóm", "error"); }), [backend, project.id, notify]);
  const openRepair = d => { setTarget(d); setView("repair"); };
  return (
    <section className="pt-card">
      <div className="pt-head">
        <div><span className="tier-b plus">Plus</span><h3>Thư viện nhóm</h3><p>Tài liệu chung của cả nhóm: hỏi để tìm đúng đoạn, rà lỗi trước khi nộp. Bản thử nghiệm, chưa dùng AI.</p></div>
      </div>
      <div className="rq-legend">
        {[["ask", "🔎 Hỏi tài liệu"], ["docs", `📄 Tài liệu (${docs?.length ?? 0})`], ["repair", "🛠 Sửa tài liệu"]].map(([id, t]) => <button key={id} className={`rq-f ${view === id ? "on" : ""}`} onClick={() => setView(id)}>{t}</button>)}
      </div>
      {!docs ? <span className="ad-skel wide" /> : <>
        {view === "ask" && (docs.length ? <Ask docs={docs} /> : <div className="lb-none"><b>Chưa có tài liệu để tìm</b><span>Thêm tài liệu trước, rồi đặt câu hỏi.</span><button className="btn btn-primary btn-small" onClick={() => setView("docs")}>Thêm tài liệu</button></div>)}
        {view === "docs" && <Docs project={project} docs={docs} trash={trash} role={role} onRepair={openRepair} />}
        {view === "repair" && <Repair project={project} target={target} />}
      </>}
    </section>
  );
}

// ---------- Kiểm soát thay đổi ----------
function FactForm({ project, tasks, onDone }) {
  const { backend, user, notify } = useApp();
  const [f, setF] = useState({ name: "", value: "", source: "", taskIds: [] });
  const [busy, setBusy] = useState(false);
  const toggle = id => setF({ ...f, taskIds: f.taskIds.includes(id) ? f.taskIds.filter(x => x !== id) : [...f.taskIds, id] });
  const save = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      const value = f.value.trim(), source = f.source.trim();
      await backend.addFact(project.id, { name: f.name.trim(), value, source, taskIds: f.taskIds, by: user.id, history: [{ value, source, note: "Giá trị ban đầu", at: new Date().toISOString(), byName: user.name }] });
      notify("Đã thêm vào sổ số liệu", "success");
      onDone();
    } catch (err) { notify(err.message, "error"); } finally { setBusy(false); }
  };
  return (
    <form className="lb-form" onSubmit={save}>
      <label>Số liệu / dữ kiện<input required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Quy mô thị trường 2026" /></label>
      <label>Giá trị<input required value={f.value} onChange={e => setF({ ...f, value: e.target.value })} placeholder="1.200 tỷ" /></label>
      <label>Nguồn<input value={f.source} onChange={e => setF({ ...f, source: e.target.value })} placeholder="Báo cáo ngành, tr.12" /></label>
      <fieldset className="wide lb-link"><legend>Phần nào đang dùng số này</legend>
        {tasks.map(t => <label key={t.id}><input type="checkbox" checked={f.taskIds.includes(t.id)} onChange={() => toggle(t.id)} />{t.title}</label>)}
      </fieldset>
      <div className="wide lb-form-f">
        <button type="button" className="btn btn-outline btn-small" onClick={onDone}>Huỷ</button>
        <button className="btn btn-primary btn-small" disabled={busy || !f.name.trim() || !f.value.trim()}>{busy ? "Đang lưu…" : "Lưu số liệu"}</button>
      </div>
    </form>
  );
}

function ChangeFlow({ project, fact, tasks, docs, onDone }) {
  const { backend, actions, user, notify } = useApp();
  const [f, setF] = useState({ value: "", source: fact.source || "", note: "" });
  const [impact, setImpact] = useState(null);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState({}); // F10: bài đang viết của từng phần – biết phần nào đã chèn / còn dùng số cũ
  useEffect(() => backend.watchDrafts(project.id, setDrafts, () => setDrafts({})), [backend, project.id]);
  const check = e => {
    e.preventDefault();
    const r = findImpacted({ fact, oldValue: fact.value, tasks, docs, drafts });
    setImpact(r);
    setPicked(r.tasks.map(x => x.task.id));
  };
  const commit = async () => {
    setBusy(true);
    try {
      const value = f.value.trim();
      const people = workers(project);
      // Giữ các việc cập nhật của lần đổi trước còn đang mở, không để mất theo dõi
      const updates = [...factStatus(fact, tasks, isDone).pending];
      let assigned = 0;
      for (const { task } of impact.tasks.filter(x => picked.includes(x.task.id))) {
        const assignee = people.some(m => m.id === task.assigneeId) ? task.assigneeId : user.id;
        const id = await actions.createTask(project, {
          title: `Cập nhật số liệu: ${fact.name} (${fact.value} → ${value})`, assigneeId: assignee, dueDate: addDays(todayStr(), 2), hours: 1, priority: "high",
          expectedOutput: `Phần “${task.title}” dùng giá trị mới ${value}`,
          description: `Tạo từ Kiểm soát thay đổi. Lý do đổi: ${f.note.trim() || "không ghi"}. Nguồn mới: ${f.source.trim() || "không ghi"}.`
        });
        updates.push({ taskId: id, forTaskId: task.id, from: fact.value, to: value });
        assigned++;
      }
      await backend.updateFact(project.id, fact.id, {
        value, source: f.source.trim(), updates,
        history: [...(fact.history || []), { value, source: f.source.trim(), note: f.note.trim(), at: new Date().toISOString(), byName: user.name }]
      });
      notify(assigned ? `Đã đổi số liệu và giao ${assigned} việc cập nhật` : "Đã đổi số liệu", "success");
      onDone();
    } catch (err) { notify(err.message, "error"); } finally { setBusy(false); }
  };
  if (!impact) {
    return (
      <form className="lb-form" onSubmit={check}>
        <label>Giá trị mới (đang là {fact.value})<input required value={f.value} onChange={e => setF({ ...f, value: e.target.value })} /></label>
        <label>Nguồn mới<input value={f.source} onChange={e => setF({ ...f, source: e.target.value })} /></label>
        <label>Lý do đổi<input value={f.note} onChange={e => setF({ ...f, note: e.target.value })} placeholder="Khảo sát thêm 20 phiếu" /></label>
        <div className="wide lb-form-f">
          <button type="button" className="btn btn-outline btn-small" onClick={onDone}>Huỷ</button>
          <button className="btn btn-primary btn-small" disabled={!f.value.trim() || f.value.trim() === fact.value}>Tìm phần bị ảnh hưởng</button>
        </div>
      </form>
    );
  }
  return (
    <div className="lb-impact">
      <b>Đổi {fact.value} → {f.value.trim()}: {impact.tasks.length} việc, {impact.docs.length} tài liệu bị ảnh hưởng</b>
      {impact.tasks.map(({ task, where }) => (
        <label key={task.id}><input type="checkbox" checked={picked.includes(task.id)} onChange={() => setPicked(p => p.includes(task.id) ? p.filter(x => x !== task.id) : [...p, task.id])} />
          <span><b>{task.title}</b><small>{memberName(project, task.assigneeId)} · {where.join(", ")}</small></span></label>
      ))}
      {impact.docs.map(d => <p key={d.docId}>📄 Tài liệu “{d.title}” trong Thư viện còn số cũ – sửa trực tiếp hoặc giao thêm việc.</p>)}
      {!impact.tasks.length && !impact.docs.length && <p>Không thấy phần nào trong ONTA dùng số cũ. File nằm ngoài ONTA (Word, slide) cần tự kiểm tra.</p>}
      <div className="lb-form-f">
        <small>ONTA chỉ đọc được nội dung trong ONTA. Bài ở file ngoài: hãy gắn việc tương ứng với số liệu để luôn được tính.</small>
        <button className="btn btn-outline btn-small" onClick={() => setImpact(null)}>Quay lại</button>
        <button className="btn btn-primary btn-small" disabled={busy} onClick={commit}>{busy ? "Đang lưu…" : picked.length ? `Đổi số liệu, giao ${picked.length} việc` : "Chỉ đổi số liệu"}</button>
      </div>
    </div>
  );
}

function FactCard({ project, fact, tasks, docs, isLeader }) {
  const { backend, notify } = useApp();
  const [changing, setChanging] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const st = factStatus(fact, tasks, isDone);
  const names = (fact.taskIds || []).map(id => tasks.find(t => t.id === id)?.title).filter(Boolean);
  const remove = async () => {
    if (!window.confirm(`Xoá “${fact.name}” khỏi sổ số liệu? Lịch sử của số liệu này cũng mất.`)) return;
    try { await backend.deleteFact(project.id, fact.id); } catch (e) { notify(e.message, "error"); }
  };
  const history = fact.history || [];
  return (
    <article className={`lb-fact ${st.clean ? "" : "dirty"}`}>
      <header>
        <span><b>{fact.name}</b><small>{fact.source || "Chưa ghi nguồn"}</small></span>
        <strong>{fact.value}</strong>
      </header>
      {names.length > 0 && <p className="lb-used">Dùng trong: {names.join(" · ")}</p>}
      {!st.clean && <p className="lb-pending">Còn {st.pending.length} phần chưa cập nhật theo số mới: {st.pending.map(u => { const t = tasks.find(x => x.id === u.forTaskId); return `${t?.title || "việc đã xoá"} (${memberName(project, tasks.find(x => x.id === u.taskId)?.assigneeId)})`; }).join(" · ")}</p>}
      {changing ? <ChangeFlow project={project} fact={fact} tasks={tasks} docs={docs} onDone={() => setChanging(false)} /> : (
        <footer>
          <button className="ac-link" onClick={() => setShowHistory(s => !s)}>Lịch sử ({history.length})</button>
          {isLeader && <button className="ac-link" onClick={() => setChanging(true)}>Đổi giá trị</button>}
          {isLeader && <button className="ac-link lb-del" onClick={remove}>Xoá</button>}
        </footer>
      )}
      {showHistory && <ol className="lb-hist">{[...history].reverse().map((h, i) => <li key={i}><b>{h.value}</b><span>{dateOf(h.at)} · {h.byName}{h.note ? ` · ${h.note}` : ""}{h.source ? ` · ${h.source}` : ""}</span></li>)}</ol>}
    </article>
  );
}

export function ChangeControl({ project, tasks, role }) {
  const { backend, notify } = useApp();
  const isLeader = role === "leader";
  const [facts, setFacts] = useState(null);
  const [docs, setDocs] = useState([]);
  const [adding, setAdding] = useState(false);
  useEffect(() => backend.watchFacts(project.id, setFacts, () => { setFacts([]); notify("Không tải được sổ số liệu", "error"); }), [backend, project.id, notify]);
  useEffect(() => backend.watchLibrary(project.id, list => setDocs(list.filter(d => !d.deletedAt)), () => setDocs([])), [backend, project.id]);
  const dirty = (facts || []).filter(f => !factStatus(f, tasks, isDone).clean).length;
  return (
    <section className="pt-card">
      <div className="pt-head">
        <div><span className="tier-b pro">Pro</span><h3>Sổ số liệu của nhóm</h3><p>Ghi các số dùng trong bài vào một chỗ. Khi một số đổi, ONTA tìm phần còn dùng số cũ và giao việc cập nhật đúng người. Bản thử nghiệm, chưa dùng AI.</p></div>
        {isLeader && !adding && <button className="btn btn-primary btn-small" onClick={() => setAdding(true)}>+ Thêm số liệu</button>}
      </div>
      {dirty > 0 && <div className="lb-warn">{dirty} số liệu vừa đổi nhưng bài chưa cập nhật xong. Chưa nên nộp bài.</div>}
      {adding && <FactForm project={project} tasks={tasks.filter(t => !t.deferred)} onDone={() => setAdding(false)} />}
      {!facts ? <span className="ad-skel wide" /> : !facts.length && !adding
        ? <div className="lb-none"><b>Chưa có số liệu nào</b><span>{isLeader ? "Thêm các số quan trọng như quy mô thị trường, tỷ lệ khảo sát, chi phí – và gắn với phần đang dùng." : "Nhóm trưởng sẽ ghi các số quan trọng của bài vào đây."}</span></div>
        : <div className="lb-facts">{facts.map(f => <FactCard key={f.id} project={project} fact={f} tasks={tasks} docs={docs} isLeader={isLeader} />)}</div>}
    </section>
  );
}
