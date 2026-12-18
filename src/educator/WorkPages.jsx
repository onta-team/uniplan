// Một nhóm (tiến độ, đóng góp, góp ý) và trang Góp ý (bài nhóm gửi + trao đổi).
import { useEffect, useState } from "react";
import { navigate } from "../lib/router.js";
import { waitingFor } from "../lib/edu.js";
import { formatDate } from "../lib/date.js";
import { AssignBody, Bar, Copy, Empty, Field, GroupTag, Head, Ic, Late, Pager, R, SubTag, Tag, Thread, fold, groupPath, to, when } from "./bits.jsx";

const back = () => (window.history.length > 1 ? window.history.back() : navigate(R));
const TASK = { late: ["bad", "Quá hạn"], risk: ["warn", "Có nguy cơ"], review: ["info", "Chờ nhóm duyệt"], done: ["ok", "Đã duyệt"], normal: ["mute", "Đang thực hiện"] };
const RANK = { late: 0, risk: 1, review: 2, normal: 3, done: 4 };

function Compose({ onSend, assigns, aid = "" }) {
  const [d, setD] = useState({ aid, target: "", text: "" }), [busy, setBusy] = useState(false);
  const send = async e => {
    e.preventDefault();
    if (!d.text.trim()) return;
    setBusy(true);
    if (await onSend({ ...d, target: d.target.trim().slice(0, 160), text: d.text.trim().slice(0, 4000) })) setD(o => ({ ...o, target: "", text: "" }));
    setBusy(false);
  };
  return (
    <form className="gv-compose" onSubmit={send}>
      {assigns?.length > 1 && <Field id="gv-ca" label="Đề bài"><select id="gv-ca" value={d.aid} onChange={e => setD({ ...d, aid: e.target.value })}><option value="">Góp ý chung</option>{assigns.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}</select></Field>}
      <Field id="gv-cp" label="Phần cần góp ý" hint="Bỏ trống nếu cả bài"><input id="gv-cp" value={d.target} onChange={e => setD({ ...d, target: e.target.value })} placeholder="Ví dụ: Chương 2, phần khảo sát" /></Field>
      <Field id="gv-cx" label="Nội dung"><textarea id="gv-cx" rows={4} value={d.text} onChange={e => setD({ ...d, text: e.target.value })} placeholder="Điểm đã tốt, phần cần bổ sung, hướng sửa" /></Field>
      <div className="gv-row end"><button className="gv-btn pri" disabled={busy || !d.text.trim()}>{busy ? "Đang gửi…" : "Gửi góp ý"}</button></div>
    </form>
  );
}

function Unlinked({ x, g, data }) {
  const remove = async () => { if (window.confirm(`Xoá ${g.name} khỏi danh sách lớp?`) && await data.acts.updateClass(x.cls, { roster: x.cls.roster.filter(r => r.id !== g.rid) }, "Đã xoá khỏi danh sách.")) to(`${R}/lop/${x.cls.id}`); };
  return (
    <>
      <Head back={back} backText="Quay lại" title={g.name} sub={x.cls.name} />
      <Empty title="Nhóm chưa nhập mã lớp" action={<div className="gv-row mid"><Copy text={x.cls.code} label={`Chép mã ${x.cls.code}`} />{!x.cls.archived && <button className="gv-btn" onClick={remove}>Xoá khỏi danh sách</button>}</div>}>Khi nhóm trưởng nhập mã và bạn duyệt, tiến độ của nhóm sẽ hiện ở đây.</Empty>
    </>
  );
}

export function GroupPage({ x, g, data }) {
  const [who, setWho] = useState(""), [all, setAll] = useState(false), p = g.p;
  if (!g.linked) return <Unlinked x={x} g={g} data={data} />;
  const notes = x.notes.filter(n => n.g.pid === g.pid), rows = x.review.filter(r => r.g.pid === g.pid);
  const tasks = (p?.tasks || []).filter(t => !who || t.owner === who).sort((a, b) => RANK[a.kind] - RANK[b.kind] || String(a.date).localeCompare(String(b.date))), short = all || who ? tasks : tasks.slice(0, 6);
  const nums = [["Đã duyệt", p ? `${p.done}/${p.total}` : "—"], ["Chờ duyệt", p?.review ?? "—"], ["Có nguy cơ", p?.risk ?? "—"], ["Quá hạn", p?.late ?? "—", p?.late ? "bad" : ""]];
  const memberTag = m => (m.late ? <Tag tone="bad">{m.late} quá hạn</Tag> : m.risk ? <Tag tone="warn">{m.risk} nguy cơ</Tag> : m.total && m.done === m.total ? <Tag tone="ok">Xong</Tag> : <Tag>{m.total ? "Đang làm" : "Chưa có việc"}</Tag>);
  return (
    <>
      <Head back={back} backText="Quay lại" title={g.name} sub={[g.sub, x.cls.name, g.leader && `Nhóm trưởng ${g.leader}`, p && `${p.members.length} thành viên`].filter(Boolean).join(" · ")}><GroupTag g={g} /></Head>
      <div className="gv-cols">
        <div>
          <section className="gv-card gv-sum">
            <div><strong>{p?.total ? `${p.pct}%` : "—"}</strong><span>việc đã được nhóm duyệt</span><Bar v={p?.pct} tone={g.kind} /></div>
            {nums.map(([t, v, c]) => <dl key={t} className={c}><dt>{t}</dt><dd>{v}</dd></dl>)}
          </section>
          <section className="gv-card">
            <div className="gv-card-h"><h2>Đóng góp từng thành viên</h2><span className="gv-soft">Đếm theo số việc, không phải điểm</span></div>
            {p ? <ul className="gv-people">{p.members.map(m => (
              <li key={m.name}><button className={who === m.name ? "on" : ""} aria-pressed={who === m.name} onClick={() => setWho(who === m.name ? "" : m.name)}>
                <i>{m.name.split(" ").at(-1)[0]}</i><span><b>{m.name}</b><small>{m.lead ? "Nhóm trưởng" : "Thành viên"}</small></span>
                <Bar v={m.total ? m.done / m.total * 100 : 0} tone={m.late ? "late" : ""} /><em>{m.total ? `${m.done}/${m.total}` : "0 việc"}</em>{memberTag(m)}
              </button></li>))}</ul> : <p className="gv-soft">{data.progressErr || "Đang tải tiến độ…"}</p>}
          </section>
          <section className="gv-card">
            <div className="gv-card-h"><h2>{who ? `Việc của ${who}` : "Nhiệm vụ của nhóm"}</h2>{who ? <button className="gv-link" onClick={() => setWho("")}>Xem cả nhóm</button> : <span className="gv-soft">Bấm việc đã duyệt để đọc bài</span>}</div>
            {short.length ? <ul className="gv-tasks">{short.map((t, i) => {
              const head = <><span><b>{t.name}</b><small>{t.owner || "Chưa giao"} · {t.date ? `Hạn ${formatDate(t.date)}` : "Chưa đặt hạn"}</small></span><Tag tone={TASK[t.kind][0]}>{TASK[t.kind][1]}</Tag></>;
              return <li key={`${t.name}${i}`}>{t.text ? <details><summary>{head}</summary><div className="gv-pre gv-work">{t.text}</div></details> : <div className="gv-task">{head}</div>}</li>;
            })}</ul> : <p className="gv-soft">{p ? "Chưa có nhiệm vụ." : "Đang tải…"}</p>}
            {!all && !who && tasks.length > 6 && <button className="gv-link" onClick={() => setAll(true)}>Xem đủ {tasks.length} việc</button>}
          </section>
        </div>
        <aside>
          {!x.cls.archived && <section className="gv-card"><h2>Góp ý cho nhóm</h2><Compose assigns={rows.map(r => r.a)} onSend={d => data.acts.note(x.cls.id, g.pid, d)} /></section>}
          <section className="gv-card"><h2>Bài gửi xin góp ý</h2>
            {rows.length ? <ul className="gv-todo">{rows.map(r => <li key={r.key}><button onClick={() => to(`${R}/gop-y`, { bai: r.key })}><span><b>{r.a.title}</b><small>{r.last ? `${r.last.title} · bản ${r.versions.length}` : `Hạn ${formatDate(r.a.due)}`}</small></span><SubTag status={r.status} /></button></li>)}</ul> : <p className="gv-soft">Chưa giao đề cho nhóm này.</p>}</section>
          {notes.length > 0 && <section className="gv-card"><h2>Trao đổi</h2>{notes.map(n => <Thread key={n.id} n={n} onReply={data.acts.reply} onClose={data.acts.close} readOnly={x.cls.archived} />)}</section>}
        </aside>
      </div>
    </>
  );
}

const STATES = [["all", "Tất cả", ""], ["received", "Chờ nhận xét", "warn"], ["revision", "Cần chỉnh sửa", "bad"], ["reviewed", "Đã nhận xét", "ok"], ["missing", "Chưa gửi", ""]];
const ORDER = { received: 0, revision: 1, missing: 2, reviewed: 3 };

export function Feedback({ data, query }) {
  const [page, setPage] = useState(0), [q, setQ] = useState(""), size = 8;
  const live = data.list.filter(x => !x.cls.archived), xs = query.lop ? live.filter(x => x.cls.id === query.lop) : live, all = xs.flatMap(x => x.review), notes = xs.flatMap(x => x.notes);
  const loc = query.loc || "all", talk = query.muc === "trao-doi", qs = p => to(`${R}/gop-y`, { lop: query.lop, loc: query.loc, de: query.de, ...p });
  useEffect(() => setPage(0), [loc, q, query.de, query.lop]);
  const open = query.bai && data.list.flatMap(x => x.review).find(r => r.key === query.bai);
  if (open) return <ReviewPage key={open.key} r={open} x={data.list.find(x => x.cls.id === open.cls.id)} data={data} />;

  const base = all.filter(r => !query.de || r.a.id === query.de), assigns = [...new Map(all.map(r => [r.a.id, r.a])).values()], asks = notes.filter(n => waitingFor(n) === "teacher").length;
  const list = base.filter(r => (loc === "all" || r.status === loc) && fold(`${r.g.name} ${r.a.title}`).includes(fold(q))).sort((a, b) => ORDER[a.status] - ORDER[b.status] || String(b.last?.at || "").localeCompare(String(a.last?.at || "")));
  const talks = [...notes].sort((a, b) => Number(waitingFor(b) === "teacher") - Number(waitingFor(a) === "teacher") || Number(Boolean(a.closed)) - Number(Boolean(b.closed)));
  return (
    <>
      <Head title="Góp ý" sub="Bài nhóm gửi để xin ý kiến trước khi nộp chính thức trên hệ thống của trường.">
        <select value={query.lop || ""} aria-label="Chọn lớp" onChange={e => to(`${R}/gop-y`, { lop: e.target.value, muc: query.muc })}><option value="">Tất cả lớp đang dạy</option>{live.map(x => <option key={x.cls.id} value={x.cls.id}>{x.cls.name}</option>)}</select>
      </Head>
      <nav className="gv-tabs"><button className={!talk ? "on" : ""} aria-current={!talk ? "page" : undefined} onClick={() => qs({ muc: "" })}>Bài gửi</button><button className={talk ? "on" : ""} aria-current={talk ? "page" : undefined} onClick={() => qs({ muc: "trao-doi" })}>Trao đổi{asks > 0 && <em>{asks} chờ bạn</em>}</button></nav>
      {talk ? (
        <section className="gv-talks">{talks.length ? talks.map(n => <Thread key={n.id} n={n} showGroup onReply={data.acts.reply} onClose={data.acts.close} />) : <Empty title="Chưa có trao đổi">Mở một nhóm để gửi góp ý đầu tiên.</Empty>}</section>
      ) : (
        <>
          <div className="gv-kpis five">{STATES.map(([id, t, tone]) => <button key={id} className={`gv-kpi ${tone} ${loc === id ? "on" : ""}`} aria-pressed={loc === id} onClick={() => qs({ loc: id === "all" ? "" : id })}><span>{t}</span><strong>{base.filter(r => id === "all" || r.status === id).length}</strong></button>)}</div>
          <section className="gv-card">
            <div className="gv-tools">
              {assigns.length > 1 ? <select value={query.de || ""} aria-label="Chọn đề bài" onChange={e => qs({ de: e.target.value })}><option value="">Tất cả đề bài</option>{assigns.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}</select> : <span className="gv-soft">{assigns[0]?.title || ""}</span>}
              <label className="gv-search"><Ic n="search" s={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm nhóm, đề bài" aria-label="Tìm bài gửi" /></label>
            </div>
            {list.length ? <ul className="gv-groups subs">{list.slice(page * size, (page + 1) * size).map(r => (
              <li key={r.key}><button onClick={() => qs({ bai: r.key })}>
                <span className="gv-g-name"><b>{r.g.name}</b><small>{r.a.title}{xs.length > 1 ? ` · ${r.cls.name}` : ""}</small></span>
                <span className="gv-g-sub">{r.last ? <><b>{r.last.title}</b><small>Bản {r.versions.length} · {when(r.last.at)} · <Late sub={r.last} /></small></> : <small>{r.g.linked ? `Hạn ${formatDate(r.a.due)}${r.g.p?.total ? ` · nhóm đã duyệt ${r.g.p.pct}% việc` : ""}` : "Nhóm chưa vào lớp"}</small>}</span>
                <span className="gv-g-tag"><SubTag status={r.status} /></span><Ic n="right" s={17} />
              </button></li>))}</ul>
              : <Empty title={all.length ? "Không có bài nào ở mục này" : "Chưa có đề bài nào được gửi"} action={all.length ? <button className="gv-btn" onClick={() => { setQ(""); to(`${R}/gop-y`, { lop: query.lop }); }}>Xem tất cả</button> : <button className="gv-btn pri" onClick={() => navigate(`${R}/lop`)}>Đến lớp học để giao đề</button>} />}
            <Pager n={list.length} page={page} size={size} set={setPage} />
          </section>
        </>)}
    </>
  );
}

function ReviewPage({ r, x, data }) {
  const [d, setD] = useState({ part: "", feedback: "" }), [busy, setBusy] = useState(false), cur = r.last;
  const notes = x.notes.filter(n => n.g.key === r.g.key && (!n.aid || n.aid === r.a.id)), blocked = !d.feedback.trim() || busy;
  const send = async status => {
    setBusy(true);
    if (await data.acts.review(r, status, { part: d.part.trim().slice(0, 160), feedback: d.feedback.trim().slice(0, 4000) })) setD({ part: "", feedback: "" });
    setBusy(false);
  };
  return (
    <>
      <Head back={back} backText="Quay lại" title={r.g.name} sub={`${r.a.title} · ${r.cls.name}`}><SubTag status={r.status} /></Head>
      <div className="gv-cols">
        <div>
          <section className="gv-card"><h2>{cur ? "Bài nhóm gửi" : "Nhóm chưa gửi bài"}</h2>
            {cur ? r.versions.slice().reverse().map((v, i) => (
              <article className={`gv-ver ${i ? "" : "now"}`} key={v.id}>
                <div className="gv-card-h"><div><b>{v.title}</b><small>Bản {v.version} · {v.byName} gửi {when(v.at)} · <Late sub={v} /></small></div>{v.file ? <button className={`gv-btn ${i ? "" : "pri"}`} title={v.file.name} onClick={() => data.acts.download(r.cls.id, r.g.pid, v.file)}><Ic n="download" s={16} />Tải bài</button> : <a className={`gv-btn ${i ? "" : "pri"}`} href={v.url} target="_blank" rel="noopener noreferrer"><Ic n="link" s={16} />Mở bài</a>}</div>
                {v.message && <p className="gv-ask gv-pre"><b>Nhóm hỏi</b>{v.message}</p>}
                {v.feedback && <div className="gv-fb"><b>{v.status === "revision" ? "Bạn yêu cầu sửa" : "Nhận xét của bạn"}{v.part && ` · ${v.part}`}</b><p className="gv-pre">{v.feedback}</p></div>}
              </article>))
              : <p className="gv-soft">{!r.g.linked ? "Nhóm chưa nhập mã lớp." : r.g.p?.total ? `Nhóm đã duyệt ${r.g.p.done}/${r.g.p.total} việc.` : "Nhóm chưa giao việc."} Hạn nộp {formatDate(r.a.due)}. {r.g.linked && <button className="gv-link" onClick={() => navigate(groupPath(r.g))}>Xem tiến độ nhóm</button>}</p>}
          </section>
          <details className="gv-card gv-fold"><summary>Đề bài và rubric</summary><AssignBody a={r.a} /></details>
        </div>
        <aside>
          {r.g.linked && !r.cls.archived && (cur ? (
            <section className="gv-card"><h2>{cur.feedback ? "Nhận xét lại bản này" : "Nhận xét"}</h2>
              <Field id="gv-rp" label="Phần nhận xét" hint="Bỏ trống nếu cả bài"><input id="gv-rp" list="gv-rub" value={d.part} onChange={e => setD({ ...d, part: e.target.value })} placeholder="Chọn tiêu chí hoặc tự ghi" /><datalist id="gv-rub">{(r.a.criteria || []).map(c => <option key={c.name} value={c.name} />)}</datalist></Field>
              <Field id="gv-rf" label="Nội dung"><textarea id="gv-rf" rows={7} value={d.feedback} onChange={e => setD({ ...d, feedback: e.target.value })} placeholder="Điểm đã tốt, phần cần sửa, hướng hoàn thiện" /></Field>
              <div className="gv-row end"><button className="gv-btn" disabled={blocked} onClick={() => send("revision")}>Yêu cầu sửa</button><button className="gv-btn pri" disabled={blocked} onClick={() => send("reviewed")}>Gửi nhận xét</button></div>
            </section>) : <section className="gv-card"><h2>Nhắc hoặc góp ý cho nhóm</h2><Compose aid={r.a.id} onSend={v => data.acts.note(r.cls.id, r.g.pid, v)} /></section>)}
          {notes.length > 0 && <section className="gv-card"><h2>Trao đổi</h2>{notes.map(n => <Thread key={n.id} n={n} onReply={data.acts.reply} onClose={data.acts.close} readOnly={r.cls.archived} />)}</section>}
        </aside>
      </div>
    </>
  );
}
