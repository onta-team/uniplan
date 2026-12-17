// Lớp học: danh sách lớp → một lớp (Nhóm · Mã lớp · Đề bài).
import { useState } from "react";
import { navigate } from "../lib/router.js";
import { needsCare, numberedGroups, parseRoster } from "../lib/edu.js";
import { downloadFile } from "../lib/utils.js";
import { formatDate, todayStr } from "../lib/date.js";
import { AssignBody, Bar, Copy, Empty, Field, GroupTable, Head, Ic, QR, R, Tag, to, when } from "./bits.jsx";
import AssignForm from "./AssignForm.jsx";

export function Classes({ data, query }) {
  const [open, setOpen] = useState(query.tao === "1" || !data.list.length), [f, setF] = useState({ name: "", term: "" });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false), [old, setOld] = useState(false);
  const list = data.list.filter(x => Boolean(x.cls.archived) === old), nOld = data.list.filter(x => x.cls.archived).length;
  const create = async e => {
    e.preventDefault();
    if (!f.name.trim()) return setErr("Nhập tên lớp học.");
    setBusy(true);
    const id = await data.acts.createClass({ name: f.name.trim().slice(0, 120), term: f.term.trim().slice(0, 60) });
    setBusy(false);
    if (id) to(`${R}/lop/${id}`, { muc: "ma" });
  };
  return (
    <>
      <Head title="Lớp học" sub="Mỗi lớp có một mã. Nhóm trưởng nhập mã để liên kết nhóm với lớp."><button className="gv-btn pri" onClick={() => setOpen(v => !v)}><Ic n={open ? "x" : "plus"} s={16} />{open ? "Đóng" : "Tạo lớp học"}</button></Head>
      {open && (
        <form className="gv-card gv-new" onSubmit={create}>
          <Field id="gv-cn" label="Tên lớp học" error={err}><input id="gv-cn" autoFocus value={f.name} onChange={e => { setF({ ...f, name: e.target.value }); setErr(""); }} placeholder="Ví dụ: Marketing TMĐT – MAR03" /></Field>
          <Field id="gv-ct" label="Học kỳ"><input id="gv-ct" value={f.term} onChange={e => setF({ ...f, term: e.target.value })} placeholder="Ví dụ: HK1 2026–2027" /></Field>
          <button className="gv-btn pri" disabled={busy}>{busy ? "Đang tạo…" : "Tạo lớp và lấy mã"}</button>
        </form>)}
      {nOld > 0 && <div className="gv-chips solo"><button className={!old ? "on" : ""} aria-pressed={!old} onClick={() => setOld(false)}>Đang dạy<em>{data.list.length - nOld}</em></button><button className={old ? "on" : ""} aria-pressed={old} onClick={() => setOld(true)}>Đã lưu trữ<em>{nOld}</em></button></div>}
      <div className="gv-classes">
        {list.map(x => {
          const on = x.groups.filter(g => g.linked), ps = on.filter(g => g.p?.total), done = ps.reduce((n, g) => n + g.p.done, 0), total = ps.reduce((n, g) => n + g.p.total, 0);
          const pct = total ? Math.round(done / total * 100) : 0, care = on.filter(needsCare).length, need = x.review.filter(r => r.status === "received").length;
          return (
            <button key={x.cls.id} className="gv-class" onClick={() => navigate(`${R}/lop/${x.cls.id}`)}>
              <span className="gv-class-h"><span><b>{x.cls.name}</b><small>{x.cls.term || "Chưa đặt học kỳ"}</small></span><code>{x.cls.code}</code></span>
              <span className="gv-class-p"><Bar v={pct} /><span>{total ? `${pct}% việc đã duyệt` : "Chưa có tiến độ"}</span></span>
              <span className="gv-class-f"><span>{on.length}/{x.groups.length} nhóm đã liên kết</span>{x.pending.length > 0 && <Tag tone="info">{x.pending.length} nhóm chờ duyệt</Tag>}{care > 0 && <Tag tone="bad">{care} cần quan tâm</Tag>}{need > 0 && <Tag tone="warn">{need} bài chờ</Tag>}</span>
            </button>);
        })}
      </div>
      {!list.length && !open && <Empty title={old ? "Chưa có lớp lưu trữ" : "Chưa có lớp nào"} />}
    </>
  );
}

/** Bảng tiến độ để mở bằng Excel. Ô bắt đầu bằng = + - @ được thêm dấu nháy để Excel không chạy như công thức. */
function exportCsv({ cls, groups }) {
  const cell = v => { const s = String(v ?? ""); return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
  const rows = [["Nhóm", "Nhóm trưởng", "Thành viên", "Việc được giao", "Việc đã duyệt", "Việc quá hạn", "Tiến độ nhóm (%)"]];
  for (const g of groups) {
    if (!g.p) rows.push([g.name, g.leader, "", "", "", "", g.linked ? "" : "Chưa liên kết"]);
    else for (const m of g.p.members) rows.push([g.name, g.leader, m.name, m.total, m.done, m.late, g.p.pct ?? ""]);
  }
  downloadFile(`Tien-do-${cls.name.replace(/[^\p{L}\p{N}]+/gu, "-")}-${todayStr()}.csv`, "﻿" + rows.map(r => r.map(cell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
}

export function ClassPage({ x, data, query }) {
  const { cls } = x, muc = query.muc || "nhom", setMuc = m => to(`${R}/lop/${cls.id}`, { muc: m === "nhom" ? "" : m });
  const archive = () => {
    if (!cls.archived && !window.confirm(`Lưu trữ lớp ${cls.name}? Nhóm không gửi bài mới được nữa, dữ liệu cũ vẫn xem được.`)) return;
    data.acts.updateClass(cls, { archived: !cls.archived }, cls.archived ? "Đã mở lại lớp." : "Đã lưu trữ lớp.");
  };
  return (
    <>
      <Head back={() => navigate(`${R}/lop`)} backText="Lớp học" title={cls.name} sub={[cls.term, cls.archived && "Đã lưu trữ"].filter(Boolean).join(" · ")}>
        <button className="gv-btn" onClick={() => exportCsv(x)} disabled={!x.groups.length}><Ic n="down" s={16} />Tải bảng tiến độ</button>
        <button className="gv-btn" onClick={archive}>{cls.archived ? "Mở lại lớp" : "Lưu trữ lớp"}</button>
      </Head>
      <nav className="gv-tabs">{[["nhom", "Nhóm", x.groups.length], ["ma", "Mã lớp", x.pending.length ? `${x.pending.length} chờ duyệt` : 0], ["de", "Đề bài", x.assigns.length]].map(([id, t, n]) => <button key={id} className={muc === id ? "on" : ""} aria-current={muc === id ? "page" : undefined} onClick={() => setMuc(id)}>{t}{n ? <em>{n}</em> : null}</button>)}</nav>
      {muc === "nhom" ? <ClassGroups x={x} data={data} /> : muc === "ma" ? <ClassCode x={x} data={data} /> : <ClassAssigns key={query.de || "ds"} x={x} data={data} query={query} />}
    </>
  );
}

function ClassGroups({ x, data }) {
  const [add, setAdd] = useState(false), [n, setN] = useState(10), [text, setText] = useState(""), [filter, setFilter] = useState("all");
  const fresh = parseRoster(text, x.cls.roster || []);
  const save = async () => { if (await data.acts.updateClass(x.cls, { roster: [...(x.cls.roster || []), ...fresh] }, `Đã thêm ${fresh.length} nhóm.`)) { setAdd(false); setText(""); } };
  return (
    <section className="gv-card">
      <div className="gv-card-h"><div><h2>Danh sách nhóm</h2><p className="gv-soft">Nhập sẵn tên nhóm để biết nhóm nào chưa vào lớp. Tiến độ chỉ có khi nhóm đã nhập mã.</p></div>{!x.cls.archived && <button className="gv-btn pri" onClick={() => setAdd(v => !v)}><Ic n={add ? "x" : "plus"} s={16} />{add ? "Đóng" : "Thêm nhóm"}</button>}</div>
      {add && (
        <div className="gv-add">
          <div className="gv-row"><label htmlFor="gv-n">Tạo nhanh</label><input id="gv-n" type="number" min="1" max="100" value={n} onChange={e => setN(e.target.value)} /><span>nhóm đánh số</span><button className="gv-btn" onClick={() => setText(numberedGroups(n))}>Điền tên nhóm</button></div>
          <Field id="gv-ros" label="Hoặc dán danh sách" hint="Mỗi dòng một nhóm, dán được hai cột tên nhóm và nhóm trưởng từ Excel"><textarea id="gv-ros" rows={5} value={text} onChange={e => setText(e.target.value)} placeholder={"Nhóm 01; Nguyễn Văn A\nNhóm 02; Trần Thị B"} /></Field>
          <div className="gv-row end"><span className="gv-soft">{fresh.length ? `Sẽ thêm ${fresh.length} nhóm, bỏ qua tên đã có` : "Chưa có nhóm mới"}</span><button className="gv-btn pri" disabled={!fresh.length} onClick={save}>Thêm vào lớp</button></div>
        </div>)}
      <GroupTable groups={x.groups} filter={filter} setFilter={setFilter} empty={<Empty title="Lớp chưa có nhóm nào">Gửi mã lớp <b>{x.cls.code}</b> cho sinh viên, hoặc thêm sẵn danh sách nhóm.</Empty>} />
    </section>
  );
}

function ClassCode({ x, data }) {
  const { cls } = x, url = `${window.location.origin}/#/lop/${cls.code}`, ok = x.links.filter(l => l.status === "approved"), used = new Set(ok.map(l => l.rid).filter(Boolean));
  const [slot, setSlot] = useState({});
  const pick = (l, own) => (
    <select value={slot[l.pid] ?? l.rid ?? ""} aria-label={`Tên của ${l.groupName} trong lớp`} onChange={e => (own ? data.acts.setSlot(x, l, e.target.value) : setSlot(s => ({ ...s, [l.pid]: e.target.value })))}>
      <option value="">Giữ tên nhóm tự đặt</option>
      {(cls.roster || []).filter(r => !used.has(r.id) || r.id === l.rid).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
    </select>);
  return (
    <div className="gv-cols even">
      <section className="gv-card gv-code"><h2>Gửi mã này cho lớp</h2>
        <div className="gv-code-in"><QR text={url} /><div><strong>{cls.code}</strong><p>Nhóm trưởng mở nhóm của mình trên ONTA, chọn <b>Giảng viên</b> rồi nhập mã. Quét QR cũng được.</p>
          <div className="gv-row"><Copy text={cls.code} label="Chép mã" /><Copy text={`Nhóm trưởng vào link này để liên kết nhóm với lớp ${cls.name}: ${url} (mã lớp ${cls.code})`} label="Chép lời nhắn Zalo" /></div></div></div>
      </section>
      <section className="gv-card"><h2>Nhóm xin vào lớp {x.pending.length > 0 && <em>{x.pending.length}</em>}</h2>
        {x.pending.length ? x.pending.map(l => {
          const taken = l.rid && used.has(l.rid) && slot[l.pid] === undefined, me = taken ? { ...l, rid: "" } : l;
          return (
            <div className="gv-req" key={l.pid}>
              <div><b>{l.groupName}</b><small>Nhóm trưởng {l.leaderName} · {l.members} thành viên · {when(l.at)}</small>{taken && <small className="gv-late">Tên nhóm bạn này chọn đã có nhóm khác dùng.</small>}</div>
              {pick(me)}
              <div className="gv-row"><button className="gv-btn" onClick={() => window.confirm(`Từ chối ${l.groupName}?`) && data.acts.unlink(cls.id, l.pid, "Đã từ chối.")}>Từ chối</button><button className="gv-btn pri" onClick={() => data.acts.approve(x, l, slot[l.pid] ?? me.rid ?? "")}>Nhận vào lớp</button></div>
            </div>);
        }) : <p className="gv-soft">Chưa có yêu cầu mới.</p>}
        <h3>Đã liên kết</h3>
        {ok.length ? ok.map(l => <div className="gv-req" key={l.pid}><div><b>{l.groupName}</b><small>Nhóm trưởng {l.leaderName}</small></div>{pick(l, true)}<button className="gv-link bad" onClick={() => window.confirm(`Ngừng liên kết ${l.groupName}? Bạn sẽ không xem được tiến độ của nhóm nữa.`) && data.acts.unlink(cls.id, l.pid, "Đã ngừng liên kết.")}>Ngừng liên kết</button></div>) : <p className="gv-soft">Chưa có nhóm nào.</p>}
      </section>
    </div>
  );
}

function ClassAssigns({ x, data, query }) {
  const [open, setOpen] = useState(""), go = de => to(`${R}/lop/${x.cls.id}`, { muc: "de", de });
  if (query.de && !x.cls.archived) return <AssignForm x={x} a={x.assigns.find(a => a.id === query.de) || null} onDone={() => go("")} save={data.acts.saveAssign} />;
  return (
    <section className="gv-card">
      <div className="gv-card-h"><div><h2>Đề bài</h2><p className="gv-soft">Soạn một lần, gửi cho cả lớp hoặc từng nhóm. Nhóm nhận được thông báo trong ONTA.</p></div>{!x.cls.archived && <button className="gv-btn pri" onClick={() => go("moi")}><Ic n="plus" s={16} />Soạn đề bài</button>}</div>
      {!x.assigns.length ? <Empty title="Chưa có đề bài">Đề có thể kèm tài liệu, mốc bàn giao và rubric.</Empty> : x.assigns.map(a => {
        const rows = x.review.filter(r => r.a.id === a.id), sent = rows.filter(r => r.last).length, pub = a.state === "published";
        return (
          <article className="gv-assign" key={a.id}>
            <div className="gv-card-h">
              <div><div className="gv-row"><Tag tone={pub ? "ok" : "mute"}>{pub ? "Đã gửi" : "Bản nháp"}</Tag><span className="gv-soft">Hạn {a.due ? formatDate(a.due) : "chưa đặt"}{pub && ` · ${a.to === "all" ? "Cả lớp" : `${rows.length} nhóm`} · ${sent}/${rows.length} nhóm đã gửi bài xin góp ý`}</span></div><h3>{a.title}</h3></div>
              <div className="gv-row">
                <button className="gv-btn" onClick={() => setOpen(open === a.id ? "" : a.id)}>{open === a.id ? "Thu gọn" : "Xem đề"}</button>
                {pub && <button className="gv-btn" onClick={() => to(`${R}/gop-y`, { de: a.id })}>Xem bài gửi</button>}
                {!x.cls.archived && <button className="gv-btn" onClick={() => go(a.id)}>Sửa</button>}
                {!x.cls.archived && (pub
                  ? <button className="gv-link bad" onClick={() => window.confirm(`Thu hồi đề “${a.title}”? Nhóm sẽ không thấy đề nữa, bài đã gửi vẫn được giữ.`) && data.acts.recall(x, a)}>Thu hồi</button>
                  : <button className="gv-link bad" onClick={() => window.confirm(`Xoá bản nháp “${a.title}”?`) && data.acts.removeAssign(x, a)}>Xoá nháp</button>)}
              </div>
            </div>
            {open === a.id && <AssignBody a={a} />}
          </article>);
      })}
    </section>
  );
}
