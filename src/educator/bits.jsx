import { useEffect, useMemo, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { KIND, SUB, isLate, needsCare, rubricSum, safeUrl, statusText, waitingFor } from "../lib/edu.js";
import { navigate } from "../lib/router.js";
import { formatDate } from "../lib/date.js";

const PATH = {
  home: "m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10Z", class: "M4 5h16v12H4V5Zm5 16h6M12 17v4", chat: "M4 5h16v12H9l-5 4V5Zm4 4h8M8 13h5", plus: "M12 5v14M5 12h14", search: "M10 16a6 6 0 1 0 0-12 6 6 0 0 0 0 12Zm5-1 5 5",
  back: "m15 6-6 6 6 6", right: "m9 6 6 6-6 6", alert: "M12 3 2.5 20h19L12 3Zm0 6v5m0 3v.1", check: "m5 12 4 4L19 6", copy: "M9 9h11v11H9V9Zm-4 6H4V4h11v1", link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1m2 4a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1",
  download: "M12 4v11m-5-5 5 5 5-5M5 20h14", file: "M6 3h8l4 4v14H6V3Zm8 0v5h4M9 13h6m-6 4h6", group: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6m2 9c0-2-1-4-3-5", x: "M6 6l12 12M18 6 6 18", down: "M12 4v11m-5-5 5 5 5-5M4 20h16", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2", refresh: "M20 11a8 8 0 1 0-2 6m2 3v-4h-4", swap: "M7 4 3 8l4 4M3 8h14m0 4 4 4-4 4m4-4H7", out: "M15 4h4v16h-4M10 8l-4 4 4 4m-4-4h11"
};
export const Ic = ({ n, s = 18 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATH[n]} /></svg>;
export const Tag = ({ tone = "mute", children }) => <span className={`gv-tag ${tone}`}>{children}</span>;
export const Bar = ({ v, tone = "" }) => <span className={`gv-bar ${tone}`} aria-hidden="true"><i style={{ width: `${v || 0}%` }} /></span>;
export const GroupTag = ({ g }) => (!g.linked ? <Tag>Chờ nhập mã lớp</Tag> : !g.p ? <Tag>Đang tải</Tag> : <Tag tone={KIND[g.kind].tone}>{statusText(g.p)}</Tag>);
export const SubTag = ({ status }) => <Tag tone={SUB[status]?.tone}>{SUB[status]?.label}</Tag>;
export const Empty = ({ title, children, action }) => <div className="gv-empty"><b>{title}</b>{children && <p>{children}</p>}{action}</div>;
export const when = iso => (iso ? new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
export const Late = ({ sub }) => { const l = isLate(sub.at, sub.due); return l === null ? null : <span className={l ? "gv-late" : "gv-soft"}>{l ? "Sau hạn" : "Trong hạn"}</span>; };

export function Field({ label, hint, error, children, id }) {
  return <div className={`gv-field ${error ? "bad" : ""}`}><label htmlFor={id}>{label}{hint && <small>{hint}</small>}</label>{children}{error && <p className="gv-err" role="alert">{error}</p>}</div>;
}
export function Pager({ n, page, size, set }) {
  if (n <= size) return null;
  const last = Math.ceil(n / size) - 1;
  return <div className="gv-pager"><span>{page * size + 1}–{Math.min(n, (page + 1) * size)} trong {n}</span><button disabled={!page} onClick={() => set(page - 1)} aria-label="Trang trước"><Ic n="back" s={16} /></button><button disabled={page >= last} onClick={() => set(page + 1)} aria-label="Trang sau"><Ic n="right" s={16} /></button></div>;
}
export function Copy({ text, label }) {
  const [ok, setOk] = useState(false), t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  return <button className="gv-btn" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); clearTimeout(t.current); t.current = setTimeout(() => setOk(false), 1800); } catch { window.prompt("Sao chép:", text); } }}><Ic n={ok ? "check" : "copy"} s={16} />{ok ? "Đã chép" : label}</button>;
}
export function QR({ text, size = 168 }) {
  const { n, d } = useMemo(() => { const q = qrcode(0, "M"); q.addData(text); q.make(); const n = q.getModuleCount(); let d = ""; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`; return { n: n + 8, d }; }, [text]);
  return <svg className="gv-qr" width={size} height={size} viewBox={`0 0 ${n} ${n}`} role="img" aria-label="Mã QR vào lớp" shapeRendering="crispEdges"><rect width={n} height={n} fill="#fff" /><path d={d} fill="#0f2b4d" /></svg>;
}

/** Đề bài như sinh viên nhìn thấy. */
export function AssignBody({ a }) {
  return (
    <div className="gv-doc">
      <div className="gv-doc-meta"><span>Hạn nộp <b>{a.due ? formatDate(a.due) : "chưa đặt"}</b></span><span>Hình thức <b>{a.format}</b></span></div>
      <h4>Yêu cầu</h4><p className="gv-pre">{a.text || "Chưa có yêu cầu."}</p>
      {a.outputs && <><h4>Sản phẩm cần nộp</h4><p className="gv-pre">{a.outputs}</p></>}
      {a.milestones?.length > 0 && <><h4>Mốc bàn giao</h4><ul className="gv-miles">{a.milestones.map((m, i) => <li key={i}><b>{formatDate(m.date)}</b>{m.name}</li>)}</ul></>}
      {a.resources?.length > 0 && <><h4>Tài liệu</h4><div className="gv-res">{a.resources.filter(r => safeUrl(r.url)).map((r, i) => <a key={i} href={safeUrl(r.url)} target="_blank" rel="noopener noreferrer"><Ic n="link" s={15} />{r.name}</a>)}</div></>}
      {a.criteria?.length > 0 && <><h4>Rubric đánh giá</h4><table className="gv-rub"><tbody>{a.criteria.map((c, i) => <tr key={i}><td><b>{c.name}</b>{c.desc && <small>{c.desc}</small>}</td><td>{c.weight}%</td></tr>)}</tbody><tfoot><tr><td>Tổng</td><td>{rubricSum(a.criteria)}%</td></tr></tfoot></table></>}
      {a.rubricNote && <p className="gv-pre gv-soft">{a.rubricNote}</p>}
    </div>
  );
}

/** Một cuộc trao đổi: góp ý đầu tiên + các câu trả lời. */
export function Thread({ n, showGroup, onReply, onClose, readOnly }) {
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), wait = waitingFor(n);
  const line = (m, i) => <div key={i} className={`gv-msg ${m.from}`}><div><b>{m.byName || (m.from === "teacher" ? "Giảng viên" : "Nhóm")}</b><small>{when(m.at)}</small></div><p className="gv-pre">{m.text}</p></div>;
  return (
    <article className="gv-thread">
      <header><div>{showGroup && <b>{n.g.name}</b>}<span>{n.target || "Cả bài"}</span></div>{wait === "teacher" ? <Tag tone="warn">Chờ bạn trả lời</Tag> : wait === "group" ? <Tag>Chờ nhóm trả lời</Tag> : <Tag tone="ok">Đã xong</Tag>}</header>
      {[n, ...(n.replies || [])].map(line)}
      {!readOnly && <div className="gv-reply">
        {!n.closed && <textarea rows={2} value={text} onChange={e => setText(e.target.value)} placeholder="Trả lời nhóm" aria-label={`Trả lời ${n.g?.name || "nhóm"}`} />}
        <div className="gv-row end"><button className="gv-btn" onClick={() => onClose(n)}>{n.closed ? "Mở lại" : "Đánh dấu đã xong"}</button>{!n.closed && <button className="gv-btn pri" disabled={busy || !text.trim()} onClick={async () => { setBusy(true); if (await onReply(n, text.trim())) setText(""); setBusy(false); }}>Gửi trả lời</button>}</div>
      </div>}
    </article>
  );
}

// ---------- Đường dẫn, đầu trang, bảng nhóm ----------
export const R = "/giang-vien";
export const to = (path, q = {}) => { const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString(); navigate(path + (s ? `?${s}` : "")); };
export const groupPath = g => `${R}/nhom/${g.cid}/${g.key}`;
export const fold = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");

export function Head({ title, sub, children, back, backText }) {
  return <header className="gv-head"><div>{back && <button className="gv-back" onClick={back}><Ic n="back" s={16} />{backText}</button>}<h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="gv-row">{children}</div>}</header>;
}

const FILTERS = [["all", "Tất cả", () => true], ["care", "Cần quan tâm", needsCare], ["linked", "Đã liên kết", g => g.linked], ["done", "Đã duyệt hết", g => g.kind === "done"], ["wait", "Chờ nhập mã", g => !g.linked]];
/** Danh sách nhóm: lọc, tìm, 8 nhóm mỗi trang; dùng ở Tổng quan và trong từng lớp. */
export function GroupTable({ groups, classes, filter, setFilter, empty }) {
  const [q, setQ] = useState(""), [page, setPage] = useState(0), size = 8;
  useEffect(() => setPage(0), [filter, q, groups.length]);
  if (!groups.length) return empty;
  const f = FILTERS.find(x => x[0] === filter) || FILTERS[0], list = groups.filter(g => f[2](g) && fold(`${g.name} ${g.sub} ${g.leader}`).includes(fold(q)));
  return (
    <>
      <div className="gv-tools">
        <div className="gv-chips" role="group" aria-label="Lọc nhóm">{FILTERS.map(([id, t, fn]) => <button key={id} className={filter === id ? "on" : ""} aria-pressed={filter === id} onClick={() => setFilter(id)}>{t}<em>{groups.filter(fn).length}</em></button>)}</div>
        <label className="gv-search"><Ic n="search" s={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm nhóm, nhóm trưởng" aria-label="Tìm nhóm" /></label>
      </div>
      {!list.length ? <Empty title="Không có nhóm nào ở mục này" action={<button className="gv-btn" onClick={() => { setQ(""); setFilter("all"); }}>Xem tất cả nhóm</button>} /> : (
        <ul className="gv-groups">{list.slice(page * size, (page + 1) * size).map(g => (
          <li key={`${g.cid}${g.key}`}><button onClick={() => navigate(groupPath(g))}>
            <span className="gv-g-name"><b>{g.name}</b><small>{[g.sub, classes && classes[g.cid], g.leader && `Trưởng: ${g.leader}`].filter(Boolean).join(" · ")}</small></span>
            <span className="gv-g-bar">{g.p && g.p.total ? <><Bar v={g.p.pct} tone={g.kind} /><small>{g.p.done}/{g.p.total} việc đã duyệt</small></> : <small>{g.linked ? "Chưa có việc" : "Chưa có dữ liệu"}</small>}</span>
            <strong>{g.p && g.p.total ? `${g.p.pct}%` : "—"}</strong><span className="gv-g-tag"><GroupTag g={g} /></span><Ic n="right" s={17} />
          </button></li>))}</ul>)}
      <Pager n={list.length} page={page} size={size} set={setPage} />
    </>
  );
}
