// Cột phải của trang làm phần việc:
//  Plus – "ONTA Plus hỗ trợ làm bài": Gợi ý bắt đầu · Dàn ý theo đề bài · Nguồn tham khảo · Tự kiểm tra trước khi nộp · ô hỏi.
//  Pro  – "ONTA Pro hỗ trợ theo bài nhóm": Đối chiếu với bài chung · Góp ý từ nhóm · Dữ liệu & tài liệu dùng chung ·
//         Kiểm tra trước khi gửi duyệt · ô hỏi.
// Kết quả quy tắc ghi "không phải AI"; kết quả AI ghi "AI gợi ý"; bản demo ghi "ví dụ minh hoạ". Chỉ chèn vào bài khi người dùng bấm.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar } from "./ui.jsx";
import { memberName } from "../lib/task.js";
import { copyText } from "../lib/utils.js";
import { resultText } from "../lib/aiStudio.js";
import { ISSUE_LABEL } from "../lib/crossF09.js";
import { factCodes, factVersion, factsForTask, factUseState, recordUse, materialsForTask, toggleMaterial } from "../lib/sharedF10.js";
import { esc, textToHtml } from "../lib/richDoc.js";
import { searchLibrary } from "../lib/docTools.js";
import { navigate } from "../lib/router.js";
import { track as jt } from "../lib/tracker.js";
import { useAiStatus, useAiConsent, ConsentCard, ruleResult, FALLBACK_CODES, errCode } from "./AiHelpers.jsx";

export const Ic = ({ d, s = 18 }) => <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
export const ICON = {
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z",
  list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  layers: "M12 3 2 8l10 5 10-5zM2 13l10 5 10-5M2 18l10 5 10-5",
  box: "M4 4h16v16H4zM8 12l3 3 5-6",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M8.5 12l2.5 2.5 4.5-5",
  chat: "M4 5h16v11H8l-4 4zM8 9h8M8 12h5",
  folder: "M3 7h6l2 2h10v10H3z",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  file: "M7 3h7l5 5v13H7zM14 3v5h5",
  ext: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  send: "M4 12l16-8-6 16-2-7-8-1z",
  clip: "M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
  crown: "M3 8l4 4 5-7 5 7 4-4-2 11H5z"
};
const when = iso => (iso ? new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "");
const hm = iso => (iso ? new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "");
const BADGE = { ok: ["ok", "Có bằng chứng"], warn: ["warn", "Cần xác minh"], unknown: ["idle", "Chưa đủ dữ liệu"] };
const KIND = { missing: "Thiếu ý", weak: "Lập luận yếu", offtopic: "Lệch đề", source: "Thiếu nguồn", format: "Trình bày" };

/** Khung thu gọn được của cột phải. */
function Box({ icon, title, badge, open, onToggle, children, id }) {
  return (
    <section className={`ta-box ${open ? "open" : ""}`} id={id}>
      <button className="ta-h" aria-expanded={open} onClick={onToggle}><span className="ta-ic"><Ic d={ICON[icon]} s={19} /></span><b>{title}</b>{badge}<span className="ta-chev" aria-hidden="true">›</span></button>
      {open && <div className="ta-b">{children}</div>}
    </section>
  );
}

/** Gọi ONTA AI cho phần việc: kết quả lưu ở aiNotes (cả nhóm xem lại); AI chưa bật / hết lượt → trả lời bằng quy tắc. */
function useTaskAi({ project, task, draftText, sources, criteria, fallbackFor }) {
  const { backend, user, notify } = useApp();
  const status = useAiStatus();
  const consent = useAiConsent(status);
  const [notes, setNotes] = useState({});
  const [local, setLocal] = useState({});
  const [busy, setBusy] = useState("");
  const [left, setLeft] = useState(null);
  useEffect(() => backend.watchAiNotes?.(project.id, setNotes), [backend, project.id]);
  const note = { ...(notes[task.id] || {}), ...local };
  const fallback = (m, prompt, why) => {
    const res = fallbackFor?.(m) || ruleResult(m, { project, task, draft: { text: draftText, sources }, reqs: criteria.map(text => ({ text })), userId: user.id, prompt });
    if (!res) { notify(`${why} Thử lại sau ít phút.`, "error"); return false; }
    setLocal(l => ({ ...l, [m]: { result: res, at: new Date().toISOString(), rule: true, ...(prompt ? { prompt } : {}) } }));
    return true;
  };
  const run = async (m, prompt = "") => {
    if (busy) return false;
    if (!status?.ready) return fallback(m, prompt, "ONTA AI chưa bật.");
    if (consent.need) { notify("Bấm “Tôi đồng ý” ở khung ONTA AI trước khi dùng.", "info"); return false; }
    setBusy(m);
    try {
      const r = await backend.aiRun({ pid: project.id, taskId: task.id, mode: m, prompt });
      setLeft(r.remaining ?? null);
      setLocal(l => { const x = { ...l }; delete x[m]; return x; });
      jt("ai_use", { meta: m });
      if (r.truncated) notify("Kết quả dài nên bị cắt bớt – hỏi cụ thể hơn.", "info");
      return true;
    } catch (e) {
      if (FALLBACK_CODES.includes(errCode(e))) { notify(`${e.message} ONTA trả lời tạm bằng quy tắc.`, "info"); return fallback(m, prompt, e.message); }
      notify(e?.message || "ONTA AI gặp lỗi – thử lại sau.", "error");
      return false;
    } finally { setBusy(""); }
  };
  return { status, consent, note, busy, run, left };
}

const Origin = ({ cur }) => <small className="ta-src">{cur.rule ? "Theo quy tắc – không phải AI" : cur.demo ? "Ví dụ minh hoạ – không phải AI thật" : cur.provider === "gemini" ? "AI gợi ý (Gemini)" : "AI gợi ý"} · {when(cur.at)}{cur.rule || cur.demo ? "" : " – kiểm tra lại trước khi dùng"}</small>;

/** F09: một cảnh báo đối chiếu – bằng chứng hai phía, căn cứ, và 3 thao tác (xem vị trí / gửi yêu cầu sửa / không phải lỗi). */
function IssueItem({ x, onIssue }) {
  const [why, setWhy] = useState(null);
  return (
    <li className={`ta-iss ${x.type}`}>
      <p className="ta-iss-h"><em>{ISSUE_LABEL[x.type]}</em><b>{x.title}</b></p>
      <ul className="ta-ev">{x.evidence.map((e, i) => (
        <li key={i}><span>{e.mine ? "Phần này" : e.part}{e.who ? ` · ${e.who}` : ""}</span>{e.shown ? <b>{e.shown}</b> : <q>{e.snippet.slice(0, 110)}{e.snippet.length > 110 ? "…" : ""}</q>}</li>
      ))}</ul>
      {x.basis && <small>{x.basis}</small>}
      {x.sent ? <small className="ta-sent">Đã gửi yêu cầu – cảnh báo tự đóng khi kiểm tra lại không còn lệch.</small> : why === null ? (
        <div className="ta-iss-a">
          {x.evidence.some(e => e.mine) && <button className="ta-link" onClick={() => onIssue(x, "locate")}>Xem vị trí</button>}
          {x.otherTaskId && ["conflict", "duplicate"].includes(x.type) && <button className="ta-link" onClick={() => onIssue(x, "send")}>Gửi yêu cầu sửa</button>}
          <button className="ta-link mute" onClick={() => setWhy("")}>Không phải lỗi</button>
        </div>
      ) : (
        <form className="ta-iss-a" onSubmit={e => { e.preventDefault(); onIssue(x, "dismiss", why); setWhy(null); }}>
          <input value={why} onChange={e => setWhy(e.target.value)} placeholder="Vì sao? (không bắt buộc)" aria-label="Lý do không phải lỗi" autoFocus />
          <button className="btn btn-soft btn-small">Lưu</button><button type="button" className="ta-link mute" onClick={() => setWhy(null)}>Huỷ</button>
        </form>
      )}
    </li>
  );
}

export default function TaskAssist({ tier, project, task, draft, text, outline, official, criteria, ready, cross, issues = { open: [], dismissed: [], fixed: [] }, onIssue = () => {}, facts, docs, comments, tip, canEdit, editorRef, selText, onUseOutline, onSaveSource, crossFallback, useLabel = "Dùng làm dàn ý của tôi", canSetOutline = false }) {
  const { backend, user, notify } = useApp();
  const pro = tier === "pro";
  const sources = draft?.sources || [];
  // F10 – dữ liệu & tài liệu của phần này
  const { actions } = useApp();
  const isLead = project.leaderId === user.id;
  const uses = draft?.factUses || {};
  const codes = factCodes(facts);
  const { linked: dataLinked, others: dataOthers } = factsForTask(facts, task.id, uses);
  const { mine: matsMine, others: matsOther } = materialsForTask(project.materials || [], task.id);
  const canMat = canEdit || isLead;
  const insertFact = async f => {
    if (!editorRef.current?.insertHtml(esc(String(f.value)))) return;
    await backend.saveDraft(project.id, task.id, { factUses: recordUse(uses, f), updatedBy: user.id }).catch(() => {});
    notify(`Đã chèn ${codes[f.id]} · ${f.name} (phiên bản ${factVersion(f)}).`, "success");
  };
  const linkFact = id => { const f = facts.find(x => x.id === id); if (f) backend.updateFact(project.id, id, { taskIds: [...new Set([...(f.taskIds || []), task.id])] }).then(() => notify(`Đã gắn ${codes[id]} vào phần này.`, "success")).catch(e => notify(e.message, "error")); };
  const toggleMat = id => actions.updateProject(project, { materials: toggleMaterial(project.materials || [], id, task.id) }, "", "Đã cập nhật tài liệu của phần này");
  const factRow = f => {
    const st = factUseState(f, uses);
    return (
      <li key={f.id} className={st.state === "outdated" ? "old" : ""}>
        <span><em className="ta-code">{codes[f.id]}</em> <b>{f.name}</b>: {f.value}
          <small>{f.source ? `${f.source} · ` : ""}phiên bản {factVersion(f)}{st.state === "current" ? " · đang dùng" : ""}</small>
          {st.state === "outdated" && <small className="ta-old">Nhóm đã đổi từ {st.old} – bài bạn còn dùng phiên bản {st.used}</small>}</span>
        {canEdit && <button className="ta-link" onClick={() => insertFact(f)}>{st.state === "outdated" ? "Chèn số mới" : "Chèn"}</button>}
      </li>
    );
  };
  const ai = useTaskAi({ project, task, draftText: text, sources, criteria, fallbackFor: m => (m === "crosscheck" ? crossFallback() : null) });
  const [open, setOpen] = useState({ tip: true, outline: true, src: true, check: true, cross: true, fb: true, data: tier === "pro" && (facts || []).some(f => (f.taskIds || []).includes(task.id)) });
  const tog = k => setOpen(o => ({ ...o, [k]: !o[k] }));
  const hasData = dataLinked.length > 0;
  const [dataSeen, setDataSeen] = useState(false);
  useEffect(() => { if (hasData && !dataSeen) { setDataSeen(true); setOpen(o => ({ ...o, data: true })); } }, [hasData, dataSeen]);
  const [shown, setShown] = useState(""); // chat | write | sources (khung trả lời dưới cùng)
  const [ask, setAsk] = useState("");
  const [attach, setAttach] = useState(false);
  const [q, setQ] = useState("");
  const [fb, setFb] = useState("");
  const [fbAll, setFbAll] = useState(false);
  const [sending, setSending] = useState(false);
  useEffect(() => { setShown(""); setAttach(false); }, [task.id]);

  const run = async (m, prompt) => { if (["chat", "write", "sources"].includes(m)) setShown(m); return ai.run(m, prompt); };
  const send = e => {
    e.preventDefault();
    const v = ask.trim();
    if (!v) return;
    const withSel = attach && selText ? `ĐOẠN ĐANG CHỌN TRONG BÀI: «${selText}»\n` : "";
    run(/^(viết|diễn đạt|rút gọn|sửa|mở rộng|viết lại)/i.test(v) ? "write" : "chat", `${withSel}${v}`).then(ok => { if (ok) { setAsk(""); setAttach(false); } });
  };
  const insert = (t, replace = false) => {
    const ok = editorRef.current?.insertHtml(textToHtml(t), { replace, block: !replace });
    notify(ok ? "Đã chèn vào bài – kiểm tra lại trước khi nộp." : "Bạn chưa sửa được bài này.", ok ? "success" : "error");
  };
  const copy = async t => { const ok = await copyText(t); notify(ok ? "Đã sao chép" : "Không sao chép được", ok ? "success" : "error"); };

  // Nguồn gợi ý từ Thư viện nhóm theo tên phần việc (hoặc từ khoá người dùng gõ)
  const query = q.trim() || task.title;
  const hits = docs.length ? searchLibrary(docs, query, { limit: 4 }).hits.filter((h, i, a) => a.findIndex(x => x.docId === h.docId) === i).slice(0, 3) : [];
  const savedKey = s => sources.some(x => (s.libraryDocId && x.libraryDocId === s.libraryDocId) || (s.url && x.url === s.url));

  // Góp ý từ nhóm (Pro): bình luận gắn với phần này trong Bản làm bài chung
  const mine = comments.filter(c => c.taskId === task.id);
  const openFb = mine.filter(c => !c.resolved);
  const fbList = (fbAll ? mine : openFb).slice().reverse();
  const addFb = async e => {
    e.preventDefault();
    if (!fb.trim()) return;
    setSending(true);
    try { await backend.addDocComment(project.id, { taskId: task.id, text: fb.trim().slice(0, 2000), quote: (attach && selText ? selText : "").slice(0, 300), by: user.id, resolved: false }); setFb(""); notify("Đã gửi góp ý – cả nhóm thấy ở phần này.", "success"); }
    catch (err) { notify(err?.message || "Không gửi được", "error"); } finally { setSending(false); }
  };
  const resolve = c => backend.updateDocComment(project.id, c.id, { resolved: !c.resolved, resolvedBy: c.resolved ? "" : user.id, resolvedAt: c.resolved ? "" : new Date().toISOString() }).catch(err => notify(err?.message || "Không cập nhật được", "error"));

  const nOut = ai.note.outline, nCheck = ai.note.check, nCross = ai.note.crosscheck;
  const cur = shown ? ai.note[shown] : null;
  const checkBox = (
    <Box id="ta-check" icon="box" title={pro ? "Kiểm tra trước khi gửi duyệt" : "Tự kiểm tra trước khi nộp"} badge={<em className={`ta-n ${ready.every(x => x.ok) ? "ok" : ""}`}>{ready.filter(x => x.ok).length}/{ready.length}</em>} open={open.check} onToggle={() => tog("check")}>
      <ul className="ta-checks">{ready.map((x, i) => <li key={i} className={x.ok ? "ok" : ""}><i aria-hidden="true">{x.ok ? "✓" : ""}</i><span><b>{x.label}</b>{!x.ok && x.detail && <small>{x.detail}</small>}</span></li>)}</ul>
      <small className="ta-src">Tự đánh dấu theo bài đang viết – kiểm tra bằng quy tắc, không phải AI.</small>
      <div className="ta-row"><button className="btn btn-soft btn-small" disabled={!!ai.busy || !text.trim()} onClick={() => run("check")}>{ai.busy === "check" ? "Đang đọc bài…" : "Nhờ ONTA AI đọc bài"}</button></div>
      {nCheck && ai.busy !== "check" && (
        <div className="ta-res">
          <p><b>{nCheck.result.completeness}%</b> {nCheck.result.summary}</p>
          <ul className="ta-issues">{nCheck.result.issues.map((x, i) => <li key={i}><em>{KIND[x.kind]}</em><b>{x.title}</b>{x.fix && <small>→ {x.fix}</small>}</li>)}</ul>
          <Origin cur={nCheck} />
        </div>
      )}
    </Box>
  );

  return (
    <aside className={`ta ${pro ? "pro" : ""}`} aria-label={pro ? "ONTA Pro hỗ trợ theo bài nhóm" : "ONTA Plus hỗ trợ làm bài"}>
      <div className="ta-top"><span className="ta-logo"><Ic d={pro ? ICON.crown : ICON.spark} s={22} /></span><h2>{pro ? "ONTA Pro hỗ trợ theo bài nhóm" : "ONTA Plus hỗ trợ làm bài"}</h2></div>
      {ai.consent.need && <ConsentCard onAccept={ai.consent.accept} />}
      {ai.status?.demo && <p className="ta-note">Bản demo: kết quả AI là ví dụ minh hoạ, không phải AI thật.</p>}

      {!pro && <>
        <Box icon="bulb" title="Gợi ý bắt đầu" open={open.tip} onToggle={() => tog("tip")}>
          <p className="ta-tip">{tip}</p>
          <small className="ta-src">Theo dữ liệu phần việc – không phải AI.</small>
          <div className="ta-row"><button className="ta-link" disabled={!!ai.busy} onClick={() => run("chat", "Dựa trên đầu ra cần nộp, dàn ý và nội dung đã viết, tôi nên làm gì tiếp theo cho phần này? Gợi ý 3 bước cụ thể.")}>{ai.busy === "chat" ? "Đang hỏi…" : "Hỏi ONTA AI cách làm tiếp →"}</button></div>
        </Box>
        <Box icon="list" title="Dàn ý theo đề bài" open={open.outline} onToggle={() => tog("outline")}>
          {outline.length ? <>
            <ol className="ta-ol">{outline.map(x => <li key={x.id}><b>{x.title}</b>{x.hint && <ul>{x.hint.split(/\n|;\s*|(?<=\?)\s+/).filter(Boolean).map((h, i) => <li key={i}>{h}</li>)}</ul>}</li>)}</ol>
            <small className="ta-src">{official ? "Do nhóm trưởng giao cho phần này." : "Dàn ý của bạn – sửa ở cột Dàn ý bên trái bàn làm bài."}</small>
          </> : <p className="ta-mute">Chưa có dàn ý cho phần này. {official ? "" : "Để ONTA gợi ý, hoặc tự thêm mục ở cột Dàn ý bên trái bàn làm bài."}</p>}
          {!official && <div className="ta-row"><button className="btn btn-soft btn-small" disabled={!!ai.busy} onClick={() => run("outline")}>{ai.busy === "outline" ? "Đang lập dàn ý…" : outline.length ? "Gợi ý dàn ý khác" : "Gợi ý dàn ý"}</button></div>}
          {nOut && !official && ai.busy !== "outline" && (
            <div className="ta-res">
              <ol className="ta-ol">{nOut.result.items.map((x, i) => <li key={i}><b>{x.heading}</b>{x.points.length > 0 && <ul>{x.points.map((p, j) => <li key={j}>{p}</li>)}</ul>}</li>)}</ol>
              <Origin cur={nOut} />
              {canSetOutline && <div className="ta-row"><button className="btn btn-primary btn-small" onClick={() => onUseOutline(nOut.result.items.map(x => ({ title: x.heading, hint: x.points.join("; ") })))}>{useLabel}</button></div>}
            </div>
          )}
        </Box>
        <Box icon="layers" title="Nguồn tham khảo" open={open.src} onToggle={() => tog("src")}>
          <label className="ta-find"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm trong Thư viện nhóm…" aria-label="Tìm nguồn trong Thư viện nhóm" /></label>
          {hits.length ? <ul className="ta-srcs">{hits.map(h => { const d = docs.find(x => x.id === h.docId); const item = { title: h.title, origin: h.source || "", url: d?.url || "", libraryDocId: h.docId, excerpt: h.text?.slice(0, 300) || "" }; return (
            <li key={h.docId}><Ic d={d?.url ? ICON.link : ICON.file} s={16} /><span><b>{h.title}</b><small>{h.source || "Thư viện nhóm"}</small></span>
              {d?.url && <a href={d.url} target="_blank" rel="noreferrer" aria-label={`Mở ${h.title}`}><Ic d={ICON.ext} s={15} /></a>}
              {canEdit && <button className="ta-link" disabled={savedKey(item)} onClick={() => onSaveSource(item)}>{savedKey(item) ? "✓ Đã lưu" : "+ Lưu"}</button>}</li>); })}</ul>
            : <p className="ta-mute">{docs.length ? `Không thấy tài liệu khớp “${query}” trong Thư viện nhóm.` : "Thư viện nhóm chưa có tài liệu."}</p>}
          <a className="ta-link" href={`https://scholar.google.com/scholar?hl=vi&q=${encodeURIComponent(query)}`} target="_blank" rel="noreferrer">Tìm thêm trên Google Scholar ↗</a>
          <small className="ta-src">Lưu nguồn xong, bấm vào nguồn ở dưới bàn làm bài để chèn trích dẫn [n].</small>
        </Box>
        {checkBox}
      </>}

      {pro && <>
        <Box icon="shield" title="Đối chiếu với bài chung" badge={issues.open.length ? <em className="ta-n">{issues.open.length}</em> : null} open={open.cross} onToggle={() => tog("cross")}>
          {issues.open.length > 0 && <ul className="ta-issues">{issues.open.map(x => <IssueItem key={x.key} x={x} onIssue={onIssue} />)}</ul>}
          {cross.filter(x => x.tone !== "ok").length > 0 && <ul className="ta-cross">{cross.filter(x => x.tone !== "ok").map((x, i) => <li key={i} className={x.tone}><i aria-hidden="true">{x.tone === "warn" ? "!" : "i"}</i><span><b>{x.title}</b><small>{x.detail}</small></span></li>)}</ul>}
          {!issues.open.length && !cross.some(x => x.tone !== "ok") && <p className="ta-ok">✓ Chưa thấy lệch số liệu, trùng nội dung hay thiếu liên kết với các phần khác.</p>}
          {(issues.fixed.length > 0 || issues.dismissed.length > 0) && <small className="ta-src">{issues.fixed.length > 0 && `${issues.fixed.length} cảnh báo đã hết sau khi sửa`}{issues.fixed.length > 0 && issues.dismissed.length > 0 && " · "}{issues.dismissed.length > 0 && `${issues.dismissed.length} đánh dấu không phải lỗi`}</small>}
          <div className="ta-row"><button className="btn btn-soft btn-small" disabled={!!ai.busy || !text.trim()} onClick={() => run("crosscheck")}>{ai.busy === "crosscheck" ? "Đang đối chiếu…" : "Nhờ ONTA AI đối chiếu các phần"}</button></div>
          {nCross && ai.busy !== "crosscheck" && (
            <div className="ta-res">
              {nCross.result.summary && <p>{nCross.result.summary}</p>}
              <ul className="ta-cross">{nCross.result.items.map((x, i) => <li key={i} className={x.status === "unknown" ? "info" : x.status}><em className={`ta-badge ${BADGE[x.status][0]}`}>{BADGE[x.status][1]}</em><span><b>{x.title}</b><small>{x.detail}{x.where ? ` · ${x.where}` : ""}</small></span></li>)}</ul>
              <Origin cur={nCross} />
            </div>
          )}
        </Box>
        <Box icon="chat" title="Góp ý từ nhóm" badge={openFb.length ? <em className="ta-n">{openFb.length}</em> : null} open={open.fb} onToggle={() => tog("fb")}>
          {fbList.length ? <ul className="ta-fb">{fbList.slice(0, fbAll ? 30 : 4).map(c => (
            <li key={c.id} className={c.resolved ? "done" : ""}>
              <Avatar name={memberName(project, c.by)} id={c.by} size={28} />
              <div>
                <p className="ta-fb-h"><b>{c.by === project.leaderId ? "Nhóm trưởng" : memberName(project, c.by)}</b><small>{hm(c.at)} · {new Date(c.at).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })}</small></p>
                {c.quote && <button className="ta-q" title="Tìm đoạn này trong bài" onClick={() => { if (!editorRef.current?.findText(c.quote)) notify("Đoạn này đã được sửa hoặc xoá khỏi bài.", "info"); }}>«{c.quote}»</button>}
                <p>{c.text}</p>
                <button className="ta-link" onClick={() => resolve(c)}>{c.resolved ? "Mở lại" : "✓ Đã xử lý"}</button>
              </div>
            </li>
          ))}</ul> : <p className="ta-mute">Chưa có góp ý cho phần này. Góp ý trong Bản làm bài chung cũng hiện ở đây.</p>}
          {mine.length > openFb.length && <button className="ta-link" onClick={() => setFbAll(v => !v)}>{fbAll ? "Ẩn góp ý đã xử lý" : `Xem cả ${mine.length - openFb.length} góp ý đã xử lý`}</button>}
          <form className="ta-fb-new" onSubmit={addFb}>
            {selText && <label className="ta-att"><input type="checkbox" checked={attach} onChange={e => setAttach(e.target.checked)} /> Gắn với đoạn đang chọn</label>}
            <textarea rows={2} value={fb} onChange={e => setFb(e.target.value)} maxLength={2000} placeholder="Hỏi hoặc góp ý cho phần này…" aria-label="Góp ý cho phần này" />
            <button className="btn btn-outline btn-small" disabled={sending || !fb.trim()}>{sending ? "Đang gửi…" : "Gửi góp ý"}</button>
          </form>
        </Box>
        <Box icon="folder" title="Dữ liệu & tài liệu của phần này" badge={dataLinked.some(f => factUseState(f, uses).state === "outdated") ? <em className="ta-n">!</em> : null} open={open.data} onToggle={() => tog("data")}>
          {/* F10: chỉ hiện số liệu / tài liệu của phần này; phần còn lại của nhóm thu gọn */}
          {dataLinked.length > 0 ? <ul className="ta-facts">{dataLinked.map(f => factRow(f))}</ul>
            : <p className="ta-mute">{facts.length ? "Phần này chưa được gắn số liệu chung." : "Nhóm chưa có số liệu chung."}</p>}
          {isLead && facts.some(f => !(f.taskIds || []).includes(task.id)) && (
            <select className="ta-pick" value="" onChange={e => e.target.value && linkFact(e.target.value)} aria-label="Gắn số liệu vào phần này">
              <option value="">+ Gắn số liệu vào phần này</option>{facts.filter(f => !(f.taskIds || []).includes(task.id)).map(f => <option key={f.id} value={f.id}>{codes[f.id]} · {f.name}</option>)}
            </select>
          )}
          {matsMine.length > 0 && <ul className="ta-srcs">{matsMine.map(m => <li key={m.id}><Ic d={ICON.link} s={16} /><span><b>{m.name}</b></span><a href={m.url} target="_blank" rel="noreferrer" aria-label={`Mở ${m.name}`}><Ic d={ICON.ext} s={15} /></a>{canMat && <button className="ta-link mute" onClick={() => toggleMat(m.id)} aria-label={`Bỏ gắn ${m.name}`}>Bỏ</button>}</li>)}</ul>}
          {canMat && matsOther.length > 0 && (
            <select className="ta-pick" value="" onChange={e => e.target.value && toggleMat(e.target.value)} aria-label="Gắn tài liệu vào phần này">
              <option value="">+ Gắn tài liệu nhóm vào phần này</option>{matsOther.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
          {dataOthers.length > 0 && <details className="ta-more"><summary>Số liệu khác của nhóm ({dataOthers.length})</summary><ul className="ta-facts">{dataOthers.map(f => factRow(f))}</ul></details>}
          <small className="ta-cap">Thư viện nhóm</small>
          <label className="ta-find"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm trong Thư viện nhóm…" aria-label="Tìm trong Thư viện nhóm" /></label>
          {hits.length ? <ul className="ta-srcs">{hits.map(h => { const d = docs.find(x => x.id === h.docId); const item = { title: h.title, origin: h.source || "", url: d?.url || "", libraryDocId: h.docId, excerpt: h.text?.slice(0, 300) || "" }; return (
            <li key={h.docId}><Ic d={d?.url ? ICON.link : ICON.file} s={16} /><span><b>{h.title}</b><small>{h.source || "Thư viện nhóm"}</small></span>
              {canEdit && <button className="ta-link" disabled={savedKey(item)} onClick={() => onSaveSource(item)}>{savedKey(item) ? "✓ Đã lưu" : "+ Lưu"}</button>}</li>); })}</ul>
            : <p className="ta-mute">{docs.length ? "Không thấy tài liệu khớp." : "Thư viện nhóm chưa có tài liệu."}</p>}
          <div className="ta-row"><button className="btn btn-soft btn-small" disabled={!!ai.busy} onClick={() => run("sources", q.trim())}>{ai.busy === "sources" ? "Đang tìm…" : "Tìm nguồn trên web (AI)"}</button></div>
        </Box>
        {checkBox}
      </>}

      {ai.busy && ["chat", "write", "sources"].includes(ai.busy) && <div className="ta-wait"><span className="ck-spin" /> ONTA AI đang {ai.busy === "sources" ? "tìm nguồn" : ai.busy === "write" ? "viết" : "trả lời"}… (10–40 giây)</div>}
      {!ai.busy && cur && (
        <div className="ta-res ta-answer" aria-live="polite">
          <div className="ta-res-h"><b>{shown === "sources" ? "Nguồn gợi ý" : shown === "write" ? "Bản nháp gợi ý" : "Trả lời"}</b><button aria-label="Sao chép" title="Sao chép" onClick={() => copy(resultText(shown, cur.result))}>⧉</button><button aria-label="Đóng" onClick={() => setShown("")}>×</button></div>
          {shown === "sources" ? (cur.result.items.length ? <ul className="ta-srcs">{cur.result.items.map(s => <li key={s.url}><Ic d={ICON.link} s={16} /><span><a href={s.url} target="_blank" rel="noreferrer"><b>{s.title}</b></a><small>{s.origin} · {s.why}</small></span>{canEdit && <button className="ta-link" disabled={savedKey(s)} onClick={() => onSaveSource({ title: s.title, origin: s.origin, url: s.url, excerpt: s.why, ai: true })}>{savedKey(s) ? "✓ Đã lưu" : "+ Lưu"}</button>}</li>)}</ul> : <p className="ta-mute">Không tìm được nguồn phù hợp – gõ chủ đề cụ thể hơn ở ô tìm.</p>)
            : <div className="ta-text">{(shown === "write" ? cur.result.text : cur.result.answer).split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div>}
          {cur.result.note && <p className="ta-mute">{cur.result.note}</p>}
          <Origin cur={cur} />
          {canEdit && shown !== "sources" && <div className="ta-row"><button className="btn btn-primary btn-small" onClick={() => insert(resultText(shown, cur.result))}>Chèn vào bài</button>{selText && shown === "write" && <button className="btn btn-outline btn-small" onClick={() => insert(cur.result.text, true)}>Thay đoạn đang chọn</button>}</div>}
        </div>
      )}

      <form className="ta-ask" onSubmit={send}>
        {attach && selText && <span className="ta-chip">Kèm đoạn: «{selText.slice(0, 60)}{selText.length > 60 ? "…" : ""}»<button type="button" aria-label="Bỏ đoạn kèm" onClick={() => setAttach(false)}>×</button></span>}
        <div className="ta-ask-row">
          <button type="button" className={`ta-tool ${attach ? "on" : ""}`} title={selText ? "Kèm đoạn đang chọn" : "Bôi đen một đoạn trong bài để hỏi về đoạn đó"} aria-label="Kèm đoạn đang chọn" aria-pressed={attach} onClick={() => { if (!selText) { notify("Bôi đen một đoạn trong bài trước, rồi bấm 📎.", "info"); return; } setAttach(a => !a); }}><Ic d={ICON.clip} s={17} /></button>
          <input value={ask} onChange={e => setAsk(e.target.value)} maxLength={1500} placeholder={pro ? "Hỏi ONTA Pro về phần việc này…" : "Hỏi ONTA Plus về phần việc này…"} aria-label="Hỏi ONTA về phần việc này" />
          <button className="ta-send" disabled={!!ai.busy || !ask.trim()} aria-label="Gửi câu hỏi"><Ic d={ICON.send} s={18} /></button>
        </div>
        <small>{ai.left !== null ? `Còn ${ai.left} lượt AI hôm nay` : ai.status?.ready ? (pro ? `${ai.status.limit} lượt AI / ngày cho cả nhóm` : `${ai.status.plusLimit || 5} lượt AI / ngày`) : "AI chưa bật – ONTA trả lời theo quy tắc"}{ai.status?.provider === "gemini" ? " · Gemini miễn phí" : ""}</small>
      </form>
    </aside>
  );
}
