// Bắt đầu bài nhóm trong 1 phút (góp ý "ONTA Social Activation"): thay vì bắt người mới tự thiết lập rồi mới thấy giá trị,
// ONTA đưa họ vào 1 trong 3 mục đích thật: có đề bài → kế hoạch nháp · tạo nhanh · được mời → link nhận phần.
// Kế hoạch đọc từ đề bằng quy tắc cố định (lib/briefPlan.js) – người tạo xem, sửa rồi mới tạo nhóm.
// Dự án đề tài (lib/topicPlan.js): đề → các phần nhỏ, mỗi phần trả lời Vì sao cần làm? · Bắt đầu từ đâu? · Bạn cần nộp gì?
// ONTA chỉ ra quyết định nhóm phải tự đưa ra và một cách bắt đầu – không làm hộ. Mỗi dòng chỉ có tên phần và nút Tôi làm; mở Chi tiết mới thấy 3 câu, sửa được.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Glyph } from "./Glyph.jsx";
import { navigate } from "../lib/router.js";
import { track as jt } from "../lib/tracker.js";
import { addDays, formatDate, todayStr } from "../lib/date.js";
import { KINDS, framePlan, planToDrafts, finalOf } from "../lib/briefPlan.js";
import { planFromBrief } from "../lib/topicPlan.js";

const SAMPLE = "Tác động của chuyển đổi số và AI đến năng suất làm việc";
const FIELDS = [["why", "Vì sao cần làm?", "Lý do nhóm cần phần này"], ["firstStep", "Bắt đầu từ đâu?", "Thao tác đầu tiên người nhận làm"], ["expectedOutput", "Bạn cần nộp gì?", "Kết quả cụ thể để cả nhóm dùng tiếp"]];

// Giữ bản nháp trong phiên: xoay điện thoại, đổi cỡ cửa sổ, lỡ bấm sang trang khác vẫn không mất đề đã dán / phần đã sửa
const KEY = uid => `onta_qs_${uid}`;
const loadDraft = uid => { try { return JSON.parse(sessionStorage.getItem(KEY(uid)) || "null"); } catch { return null; } };
const saveDraft = (uid, d) => { try { if (d) sessionStorage.setItem(KEY(uid), JSON.stringify(d)); else sessionStorage.removeItem(KEY(uid)); } catch { /* trình duyệt chặn lưu trữ */ } };

const codeFrom = s => { const t = String(s || "").trim(); const m = t.match(/\/m\/([A-Za-z0-9]{4,12})/) || t.match(/^([A-Za-z0-9]{4,12})$/); return m ? m[1].toUpperCase() : ""; };

export default function QuickStart({ onClose, kind: kind0 = "", inline = false }) {
  const { actions, user } = useApp();
  const [saved] = useState(() => (kind0 ? null : loadDraft(user.id)));
  const [step, setStep] = useState(saved?.step || (kind0 ? "quick" : "pick"));
  const [brief, setBrief] = useState(saved?.brief || "");
  const [code, setCode] = useState("");
  const [plan, setPlan] = useState(saved?.plan || null); // { name, kind, deadline, parts:[{title, expectedOutput}], requirements, source, mine, open }
  const [quick, setQuick] = useState(saved?.quick || { name: "", kind: KINDS.find(k => String(kind0).includes(k)) || "Tiểu luận", deadline: addDays(todayStr(), 14) });
  useEffect(() => { if (!kind0) saveDraft(user.id, step === "pick" && !brief ? null : { step: step === "join" ? "pick" : step, brief, plan, quick }); }, [step, brief, plan, quick, kind0, user.id]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [detail, setDetail] = useState(-1); // phần đang mở Chi tiết
  useEffect(() => { if (kind0) jt("start_pick", { meta: "quick" }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = s => { setStep(s); setErr(""); jt("start_pick", { meta: s }); };
  const fromBrief = () => {
    const p = planFromBrief(brief);
    setPlan({ name: p.name, kind: p.kind, deadline: p.deadline || addDays(todayStr(), 14), parts: p.parts, requirements: p.requirements, source: p.source, read: p.read, rule: p.rule, final: p.final, size: p.size, mine: -1, open: false, guessedDeadline: !p.deadline });
    setDetail(-1);
    setStep("preview");
    jt("plan_preview", { meta: p.source });
  };
  const fromQuick = e => {
    e.preventDefault();
    const p = framePlan(quick.kind);
    setPlan({ ...p, name: quick.name.trim(), deadline: quick.deadline, mine: -1, open: false });
    setDetail(-1);
    setStep("preview");
    jt("plan_preview", { meta: "quick" });
  };
  const goJoin = e => {
    e.preventDefault();
    const c = codeFrom(code);
    if (!c) { setErr("Dán link mời (…/m/MÃ) hoặc nhập mã 6 ký tự nhóm trưởng gửi."); return; }
    onClose?.();
    navigate(`/m/${c}`);
  };

  const setPart = (i, field, value) => setPlan(p => ({ ...p, parts: p.parts.map((x, k) => (k === i ? { ...x, [field]: value } : x)) }));
  const delPart = i => { setPlan(p => ({ ...p, parts: p.parts.filter((_, k) => k !== i), mine: p.mine === i ? -1 : p.mine > i ? p.mine - 1 : p.mine })); setDetail(d => (d === i ? -1 : d > i ? d - 1 : d)); };
  const addPart = () => { setDetail(plan.parts.length); setPlan(p => ({ ...p, parts: [...p.parts, { title: "", why: "", firstStep: "", expectedOutput: "" }] })); };
  const valid = plan && plan.name.trim() && plan.deadline > todayStr() && plan.parts.filter(x => x.title.trim()).length >= 1;
  const drafts = useMemo(() => (plan ? planToDrafts({ ...plan, leaderId: user.id, bufferDays: 2, final: plan.final || null }) : []), [plan, user.id]);

  const create = async () => {
    if (!valid) return;
    setBusy(true);
    try {
      const desc = [brief.trim(), plan.requirements?.length ? `Yêu cầu ONTA nhận ra:\n- ${plan.requirements.join("\n- ")}` : ""].filter(Boolean).join("\n\n").slice(0, 3000);
      const id = await actions.createProject({ name: plan.name.trim().slice(0, 80), course: "", description: desc, deadline: plan.deadline, bufferDays: 2, kind: plan.kind, joinMode: plan.open ? "open" : "approve" }, drafts);
      saveDraft(user.id, null);
      onClose?.();
      // Đã chọn Tôi làm → mở đúng phần vừa nhận (trang nhóm chuyển tiếp khi việc tải xong); chưa chọn → bước gửi link mời
      const mine = drafts.find(d => d.selfClaim);
      navigate(mine ? `/projects/${id}?invite=1&phan=${mine.key}` : `/projects/${id}?invite=1`);
    } catch { /* đã báo lỗi */ } finally { setBusy(false); }
  };

  const head = (t, sub) => (
    <div className="qs-head">
      {step !== "pick" && !kind0 && <button className="qs-back" onClick={() => setStep(step === "preview" ? (brief ? "brief" : "quick") : "pick")} aria-label="Quay lại"><Glyph name="back" size={18} /></button>}
      <div><span className="qs-eyebrow">ONTA EDUCATION</span><h2>{t}</h2>{sub && <p>{sub}</p>}</div>
    </div>
  );

  return (
    <div className={`qs ${inline ? "inline" : ""}`}>
      {step === "pick" && (
        <>
          {head("Bắt đầu bài nhóm", "Chọn đúng tình huống của bạn. Cách nào cũng dẫn tới cùng một nhóm và cùng một Bàn làm bài.")}
          <div className="qs-opts">
            <button className="qs-featured" onClick={() => pick("brief")}><i><Glyph name="target" size={20} /></i><span><em className="qs-tag">Nên bắt đầu ở đây</em><b>Dự án đề tài</b><small>Có đề rồi nhưng chưa biết chia bài? Dán đề – ONTA đề xuất các phần nhỏ, mỗi phần nói rõ vì sao cần làm và bắt đầu từ đâu.</small></span><Glyph name="arrow" size={16} /></button>
            <button onClick={() => pick("quick")}><i><Glyph name="layers" size={20} /></i><span><b>Tạo nhóm nhanh</b><small>Đã biết sẽ làm gì – tạo nhóm bằng tên và hạn nộp, rồi tự thêm các phần.</small></span><Glyph name="arrow" size={16} /></button>
            <button onClick={() => pick("join")}><i><Glyph name="users" size={20} /></i><span><b>Tham gia nhóm</b><small>Bạn đã gửi mã mời – mở nhóm có sẵn và chọn phần mình phụ trách.</small></span><Glyph name="arrow" size={16} /></button>
          </div>
        </>
      )}

      {step === "brief" && (
        <>
          {head("Dự án đề tài", "Dán tên đề tài hoặc nguyên văn đề của giảng viên. ONTA chỉ ra những việc nhóm phải tự quyết và gợi ý cách bắt đầu từng việc – nhóm xem, sửa rồi mới tạo nhóm.")}
          <textarea className="qs-brief" autoFocus value={brief} onChange={e => setBrief(e.target.value)} maxLength={6000} aria-label="Đề bài"
            placeholder={"Ví dụ: Tác động của chuyển đổi số và AI đến năng suất làm việc\n\nCó thể dán thêm yêu cầu của đề: hạn nộp, số người, phương pháp…"} />
          <div className="qs-act">
            <span className="qs-act-l"><small>{brief.trim().length < 10 ? "Dán ít nhất tên đề tài" : "Bạn sẽ xem và sửa trước khi tạo nhóm"}</small>{!brief.trim() && <button type="button" className="qs-sample" onClick={() => setBrief(SAMPLE)}>Thử với đề mẫu</button>}</span>
            <button className="btn btn-primary" disabled={brief.trim().length < 10} onClick={fromBrief}>Xem các phần đề xuất →</button>
          </div>
        </>
      )}

      {step === "quick" && (
        <form onSubmit={fromQuick}>
          {head("Tạo nhóm nhanh", "Chỉ cần tên bài và hạn nộp – các phần việc có sẵn theo loại bài, sửa được.")}
          <label className="qs-f"><span>Tên bài / nhóm</span><input autoFocus required maxLength={80} value={quick.name} onChange={e => setQuick(q => ({ ...q, name: e.target.value }))} placeholder="Ví dụ: Tiểu luận Marketing căn bản" /></label>
          <div className="qs-row">
            <label className="qs-f"><span>Loại bài</span><select value={quick.kind} onChange={e => setQuick(q => ({ ...q, kind: e.target.value }))}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
            <label className="qs-f"><span>Hạn nộp</span><input type="date" required min={addDays(todayStr(), 1)} value={quick.deadline} onChange={e => setQuick(q => ({ ...q, deadline: e.target.value }))} /></label>
          </div>
          <div className="qs-act"><span />{kind0 && <button type="button" className="btn btn-outline" onClick={onClose}>Huỷ</button>}<button className="btn btn-primary" disabled={!quick.name.trim()}>Xem kế hoạch nhóm →</button></div>
        </form>
      )}

      {step === "join" && (
        <form onSubmit={goJoin}>
          {head("Mở lời mời", "Dán link nhóm trưởng gửi trong Zalo, hoặc nhập mã 6 ký tự.")}
          <label className="qs-f"><span>Link hoặc mã mời</span><input autoFocus value={code} onChange={e => { setCode(e.target.value); setErr(""); }} placeholder="https://…/m/ABC123 hoặc ABC123" /></label>
          {err && <p className="qs-err" role="alert">{err}</p>}
          <div className="qs-act"><span /><button className="btn btn-primary" disabled={!code.trim()}>Xem các phần việc →</button></div>
        </form>
      )}

      {step === "preview" && plan && (
        <>
          {head("Bản nháp kế hoạch nhóm", plan.source === "topic" ? "Mỗi phần là một việc nhóm cần tự làm rõ trước khi viết. Sửa cho sát đề rồi chọn phần bạn làm." : plan.source === "teacher" || plan.source === "brief" ? `Đề đã chia sẵn ${plan.parts.length} mục – ONTA giữ đúng các mục đó. Sửa, thêm, bớt tuỳ ý.` : "Khung phần theo loại bài – sửa cho đúng đề của bạn.")}
          <div className="qs-row">
            <label className="qs-f grow"><span>Tên bài / nhóm</span><input value={plan.name} maxLength={80} onChange={e => setPlan(p => ({ ...p, name: e.target.value }))} placeholder="Đặt tên để bạn bè nhận ra" /></label>
            <label className="qs-f"><span>Hạn nộp{plan.guessedDeadline ? " (chưa thấy trong đề)" : ""}</span><input type="date" min={addDays(todayStr(), 1)} value={plan.deadline} onChange={e => setPlan(p => ({ ...p, deadline: e.target.value, guessedDeadline: false }))} /></label>
          </div>
          {plan.source === "topic" && plan.read && (
            <div className="qs-read">
              <b>ONTA hiểu đề: {plan.read.label}</b>
              {plan.read.facts?.length > 0 && <dl>{plan.read.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
              {plan.rule && <p className="qs-rule">Đề yêu cầu: “{plan.rule.quote}”</p>}
              <small>Hiểu chưa đúng? Mở Chi tiết từng phần để sửa cho sát đề.</small>
            </div>
          )}
          <div className="qs-parts">
            <div className="qs-parts-h"><b>Các phần để thành viên tự chọn</b><small>Bấm Chi tiết: vì sao cần làm, bắt đầu từ đâu, cần nộp gì</small></div>
            <ol>
              {plan.parts.map((x, i) => (
                <li key={i} className={detail === i ? "open" : ""}>
                  <div className="qs-line">
                    <span className="qs-n">{i + 1}</span>
                    <button type="button" className="qs-title" onClick={() => setDetail(d => (d === i ? -1 : i))} aria-expanded={detail === i}>{x.title.trim() || <em>Phần chưa đặt tên</em>}</button>
                    <button type="button" className="qs-more" onClick={() => setDetail(d => (d === i ? -1 : i))} aria-expanded={detail === i} aria-label={`Chi tiết phần ${i + 1}`}>{detail === i ? "Thu gọn ▴" : "Chi tiết ▾"}</button>
                    <button type="button" className={`qs-mine ${plan.mine === i ? "on" : ""}`} onClick={() => setPlan(p => ({ ...p, mine: p.mine === i ? -1 : i }))} aria-pressed={plan.mine === i} title="Phần tôi làm">{plan.mine === i ? "● Tôi làm" : "○ Tôi làm"}</button>
                    <button type="button" className="qs-x" onClick={() => delPart(i)} aria-label={`Xoá phần ${i + 1}`} disabled={plan.parts.length <= 1}>×</button>
                  </div>
                  {detail === i && (
                    <div className="qs-detail">
                      <label className="qs-d"><span>Tên phần</span><input autoFocus={!x.title} value={x.title} maxLength={90} onChange={e => setPart(i, "title", e.target.value)} placeholder="Tên phần" /></label>
                      {FIELDS.map(([f, label, ph]) => (
                        <label key={f} className="qs-d"><span>{label}</span><textarea rows={2} value={x[f] || ""} maxLength={400} onChange={e => setPart(i, f, e.target.value)} placeholder={ph} /></label>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
            {plan.parts.length < 12 && <button type="button" className="qs-add" onClick={addPart}>＋ Thêm phần</button>}
            <p className="qs-final"><Glyph name="check" size={15} />Cuối cùng: <b>{(plan.final || finalOf(plan.kind))[0]}</b> – bạn (nhóm trưởng), sau khi các phần xong · trước {formatDate(drafts[drafts.length - 1]?.dueDate || plan.deadline)}</p>
            {drafts[0] && <p className="qs-due">Các phần nên xong trước <b>{formatDate(drafts[0].dueDate)}</b> để còn thời gian {plan.final ? "chốt hướng cả nhóm" : "ghép bài"}.</p>}
          </div>
          {plan.requirements?.length > 0 && (
            <div className="qs-reqs"><b>Yêu cầu ONTA nhận ra trong đề</b><ul>{plan.requirements.map(r => <li key={r}>{r}</li>)}</ul><small>Lưu vào mô tả nhóm để cả nhóm cùng xem.</small></div>
          )}
          <label className="qs-open"><input type="checkbox" checked={plan.open} onChange={e => setPlan(p => ({ ...p, open: e.target.checked }))} />
            <span><b>Ai có link mời là vào nhóm ngay, không cần duyệt</b><small>{plan.open ? "Hợp khi chỉ gửi vào nhóm Zalo kín của nhóm. Bật lại duyệt bất cứ lúc nào trong Thành viên." : "Đang để duyệt từng người (an toàn hơn): người mở link chọn sẵn phần, bạn được báo ngay và bấm Đồng ý là họ có phần luôn."}</small></span></label>
          <div className="qs-act">
            <small>{plan.mine >= 0 ? "Tạo xong ONTA mở luôn phần bạn nhận; link mời ở ngay đầu trang." : "Tạo xong bạn có link mời để gửi vào nhóm Zalo."}</small>
            <button className="btn btn-primary" disabled={!valid || busy} onClick={create}>{busy ? "Đang tạo…" : "Tạo nhóm & lấy link mời"}</button>
          </div>
        </>
      )}
    </div>
  );
}
