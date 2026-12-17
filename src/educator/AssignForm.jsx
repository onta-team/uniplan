// Soạn đề bài: thông tin chung → tài liệu, mốc bàn giao → rubric → nhóm nhận đề → xem trước, gửi.
import { useEffect, useMemo, useState } from "react";
import { FORMATS, checkAssign, rubricSum } from "../lib/edu.js";
import { AssignBody, Empty, Field, Ic } from "./bits.jsx";

const BLANK = { title: "", text: "", due: "", format: FORMATS[0], outputs: "", rubricNote: "", criteria: [], milestones: [], resources: [], to: "all" };
const SAMPLE = [{ name: "Nội dung và lập luận", weight: 50, desc: "" }, { name: "Dữ liệu và trích dẫn", weight: 30, desc: "" }, { name: "Trình bày", weight: 20, desc: "" }];

function Rows({ rows, set, cols, add }) {
  const change = (i, k, v) => set(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="gv-rows">
      {rows.map((r, i) => (
        <div className={`gv-rowx n${cols.length}`} key={i}>
          {cols.map(([k, t, type]) => <input key={k} type={type || "text"} min={type === "number" ? 1 : undefined} max={type === "number" ? 100 : undefined} value={r[k] ?? ""} aria-label={`${t}, dòng ${i + 1}`} placeholder={t} onChange={e => change(i, k, e.target.value)} />)}
          <button type="button" aria-label={`Xoá dòng ${i + 1}`} onClick={() => set(rows.filter((_, j) => j !== i))}><Ic n="x" s={16} /></button>
        </div>))}
      <button type="button" className="gv-link" onClick={() => set([...rows, Object.fromEntries(cols.map(([k]) => [k, ""]))])}><Ic n="plus" s={15} />{add}</button>
    </div>
  );
}

function Group({ label, hint, hintClass, error, children }) {
  return <div className={error ? "gv-field bad" : "gv-field"}><label>{label}{hint && <small className={hintClass}>{hint}</small>}</label>{children}{error && <p className="gv-err" role="alert">{error}</p>}</div>;
}

export default function AssignForm({ x, a, onDone, save }) {
  const KEY = `onta_gv_de_${x.cls.id}_${a?.id || "moi"}`;
  const [d, setD] = useState(() => { try { return { ...BLANK, ...a, ...JSON.parse(sessionStorage.getItem(KEY) || "{}") }; } catch { return { ...BLANK, ...a }; } });
  const [err, setErr] = useState({}), [busy, setBusy] = useState(""), [view, setView] = useState(false);
  const set = k => v => { setD(o => ({ ...o, [k]: v?.target ? v.target.value : v })); setErr(e => ({ ...e, [k]: undefined })); };
  // Đang soạn dở mà lỡ chuyển trang thì quay lại vẫn còn
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(d)); } catch { /* bỏ qua */ } }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = rubricSum(d.criteria), pub = a?.state === "published", some = Array.isArray(d.to), preview = useMemo(() => checkAssign(d, false).value, [d]);
  const leave = () => { onDone(); setTimeout(() => { try { sessionStorage.removeItem(KEY); } catch { /* bỏ qua */ } }); };
  const submit = async publish => {
    const { errors, value } = checkAssign(d, publish);
    setErr(errors);
    if (Object.keys(errors).length) { setView(false); setTimeout(() => document.querySelector(".gv-err")?.scrollIntoView({ block: "center", behavior: "smooth" })); return; }
    setBusy(publish ? "p" : "d");
    const ok = await save(x, a?.id || "", value, publish);
    setBusy("");
    if (ok) leave();
  };
  const keyOf = g => g.link?.rid || g.pid || g.rid;

  return (
    <section className="gv-card gv-form">
      <div className="gv-card-h">
        <div><h2>{a ? "Sửa đề bài" : "Soạn đề bài"}</h2><p className="gv-soft">{pub ? "Đề đã gửi. Khi bạn cập nhật, nhóm nhận thông báo đề có thay đổi." : "Chỉ cần tên đề, yêu cầu và hạn nộp. Các phần sau tuỳ bạn."}</p></div>
        <button className="gv-btn" onClick={leave}>Huỷ</button>
      </div>
      {view ? <><h3>{preview.title || "Chưa có tên đề"}</h3><AssignBody a={preview} /></> : (
        <>
          <Field id="f-t" label="Tên đề bài" error={err.title}><input id="f-t" value={d.title} onChange={set("title")} placeholder="Ví dụ: Báo cáo chiến lược Marketing" /></Field>
          <div className="gv-two">
            <Field id="f-d" label="Hạn nộp" error={err.due}><input id="f-d" type="date" value={d.due} onChange={set("due")} /></Field>
            <Field id="f-f" label="Hình thức"><select id="f-f" value={d.format} onChange={set("format")}>{FORMATS.map(f => <option key={f}>{f}</option>)}</select></Field>
          </div>
          <Field id="f-x" label="Yêu cầu" error={err.text}><textarea id="f-x" rows={6} value={d.text} onChange={set("text")} placeholder="Bối cảnh, nhiệm vụ, phạm vi" /></Field>
          <Field id="f-o" label="Sản phẩm cần nộp" hint="Không bắt buộc"><textarea id="f-o" rows={2} value={d.outputs} onChange={set("outputs")} placeholder="Ví dụ: báo cáo Word 15–20 trang, slide 10 phút" /></Field>
          <div className="gv-two top">
            <Group label="Mốc bàn giao" hint="Ví dụ: gửi dàn ý, gửi bản nháp" error={err.milestones}><Rows rows={d.milestones} set={set("milestones")} cols={[["name", "Tên mốc"], ["date", "Ngày", "date"]]} add="Thêm mốc" /></Group>
            <Group label="Tài liệu" hint="Đường dẫn đã mở quyền xem" error={err.resources}><Rows rows={d.resources} set={set("resources")} cols={[["name", "Tên tài liệu"], ["url", "https://…"]]} add="Thêm tài liệu" /></Group>
          </div>
          <Group label="Rubric đánh giá" hint={d.criteria.length ? `Tổng ${sum}% / 100%` : "Không bắt buộc"} hintClass={d.criteria.length ? (sum === 100 ? "ok" : "no") : ""} error={err.criteria}>
            <Rows rows={d.criteria} set={set("criteria")} cols={[["name", "Tiêu chí"], ["weight", "%", "number"], ["desc", "Yêu cầu cần đạt"]]} add="Thêm tiêu chí" />
            {!d.criteria.length && <button type="button" className="gv-link" onClick={() => set("criteria")(SAMPLE)}>Dùng mẫu 3 tiêu chí</button>}
          </Group>
          <Field id="f-n" label="Ghi chú đánh giá" hint="Không bắt buộc"><textarea id="f-n" rows={2} value={d.rubricNote} onChange={set("rubricNote")} placeholder="Quy cách trích dẫn, trình bày" /></Field>
          <fieldset className="gv-to"><legend>Gửi cho</legend>
            <label><input type="radio" name="gv-to" checked={!some} onChange={() => set("to")("all")} />Cả lớp, kể cả nhóm vào sau</label>
            <label><input type="radio" name="gv-to" checked={some} onChange={() => set("to")([])} />Chọn từng nhóm</label>
            {some && (x.groups.length ? <div className="gv-picks">{x.groups.map(g => {
              const k = keyOf(g), on = d.to.includes(k) || d.to.includes(g.pid);
              return <label key={g.key} className={on ? "on" : ""}><input type="checkbox" checked={on} onChange={() => set("to")(on ? d.to.filter(v => v !== k && v !== g.pid) : [...d.to, k])} />{g.name}{!g.linked && <small>nhận khi vào lớp</small>}</label>;
            })}</div> : <Empty title="Lớp chưa có nhóm" />)}
            {err.to && <p className="gv-err" role="alert">{err.to}</p>}
          </fieldset>
        </>
      )}
      <div className="gv-row end gv-foot">
        <button className="gv-btn" onClick={() => setView(v => !v)}>{view ? "Soạn tiếp" : "Xem trước"}</button>
        {!pub && <button className="gv-btn" disabled={Boolean(busy)} onClick={() => submit(false)}>{busy === "d" ? "Đang lưu…" : "Lưu nháp"}</button>}
        <button className="gv-btn pri" disabled={Boolean(busy)} onClick={() => submit(true)}>{busy === "p" ? "Đang gửi…" : pub ? "Cập nhật đề" : "Gửi đề cho nhóm"}</button>
      </div>
    </section>
  );
}
