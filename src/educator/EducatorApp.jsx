// ONTA Educator – không gian giảng viên: Tổng quan · Lớp học · Góp ý.
// Giảng viên xem tiến độ và bài đã nghiệm thu, giao đề, góp ý. Không sửa bài, không đổi người phụ trách, không thấy quỹ nhóm.
import { useApp } from "../context/AppContext.jsx";
import { useRoute, navigate, match } from "../lib/router.js";
import { AccountMenu } from "../components/Layout.jsx";
import { Logo } from "../components/Brand.jsx";
import { digest, needsCare, waitingFor } from "../lib/edu.js";
import { useEducatorData } from "./data.js";
import { Empty, GroupTable, Head, Ic, R, to, when } from "./bits.jsx";
import { Classes, ClassPage } from "./ClassPages.jsx";
import { Feedback, GroupPage } from "./WorkPages.jsx";
import "../pages/v4shell.css";
import "./educator.css";

function Kpi({ n, t, sub, on, click, tone = "" }) {
  return <button className={`gv-kpi ${tone} ${on ? "on" : ""}`} aria-pressed={on} onClick={click}><span>{t}</span><strong>{n}</strong><small>{sub}</small></button>;
}

function Overview({ data, query }) {
  const live = data.list.filter(x => !x.cls.archived), pick = live.find(x => x.cls.id === query.lop), xs = pick ? [pick] : live;
  if (!live.length) return <><Head title="Tổng quan" /><Empty title="Bắt đầu bằng một lớp học" action={<button className="gv-btn pri" onClick={() => to(`${R}/lop`, { tao: 1 })}><Ic n="plus" s={16} />Tạo lớp học</button>}>Tạo lớp, gửi mã 6 ký tự cho sinh viên. Nhóm trưởng nhập mã là tiến độ của nhóm tự hiện ở đây.</Empty></>;
  const groups = xs.flatMap(x => x.groups), review = xs.flatMap(x => x.review), notes = xs.flatMap(x => x.notes), filter = query.loc || "all";
  const setFilter = loc => to(R, { lop: query.lop, loc: loc === "all" ? "" : loc }), flip = id => () => setFilter(filter === id ? "all" : id);
  const need = review.filter(r => r.status === "received"), asks = notes.filter(n => waitingFor(n) === "teacher"), joins = xs.flatMap(x => x.pending.map(l => ({ x, l })));
  const lines = digest(groups, review, notes), names = Object.fromEntries(live.map(x => [x.cls.id, x.cls.name]));
  const todo = [
    ...joins.map(({ x, l }) => ({ k: `j${x.cls.id}${l.pid}`, ic: "group", t: `${l.groupName} xin vào lớp`, d: `${x.cls.name} · ${l.leaderName}`, go: () => to(`${R}/lop/${x.cls.id}`, { muc: "ma" }) })),
    ...need.map(r => ({ k: r.key, ic: "file", t: `${r.g.name} xin góp ý bài`, d: `${r.last.title} · ${when(r.last.at)}`, go: () => to(`${R}/gop-y`, { bai: r.key }) })),
    ...asks.map(n => ({ k: n.id, ic: "chat", t: `${n.g.name} chờ bạn trả lời`, d: (n.replies || []).at(-1)?.text || n.text, go: () => to(`${R}/gop-y`, { muc: "trao-doi" }) }))
  ];
  return (
    <>
      <Head title="Tổng quan" sub={new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long" })}>
        <select value={query.lop || ""} onChange={e => to(R, { lop: e.target.value, loc: query.loc })} aria-label="Chọn lớp"><option value="">Tất cả lớp đang dạy</option>{live.map(x => <option key={x.cls.id} value={x.cls.id}>{x.cls.name}</option>)}</select>
      </Head>
      <div className="gv-kpis">
        <Kpi n={xs.length} t="Lớp đang dạy" sub="Xem danh sách lớp" on={false} click={() => navigate(`${R}/lop`)} />
        <Kpi n={groups.filter(g => g.linked).length} t="Nhóm đã liên kết" sub={`Trên ${groups.length} nhóm`} on={filter === "linked"} click={flip("linked")} />
        <Kpi n={groups.filter(needsCare).length} t="Nhóm cần quan tâm" sub="Có việc trễ hoặc sắp trễ" on={filter === "care"} click={flip("care")} tone="bad" />
        <Kpi n={need.length} t="Bài chờ nhận xét" sub="Mở danh sách bài gửi" on={false} click={() => to(`${R}/gop-y`, { loc: "received", lop: query.lop })} tone="warn" />
      </div>
      <div className="gv-cols">
        <section className="gv-card">
          <div className="gv-card-h"><h2>Tiến độ các nhóm</h2>{data.progressErr ? <button className="gv-link" onClick={data.refresh}>{data.progressErr} Thử lại</button> : <span className="gv-soft">Tính theo việc nhóm trưởng đã duyệt</span>}</div>
          <GroupTable groups={groups} classes={pick ? null : names} filter={filter} setFilter={setFilter} empty={<Empty title="Lớp chưa có nhóm" action={<button className="gv-btn pri" onClick={() => navigate(`${R}/lop/${xs[0].cls.id}`)}>Thêm nhóm vào lớp</button>} />} />
        </section>
        <aside>
          <section className="gv-card"><h2>Tóm tắt {pick ? pick.cls.name : "các lớp"}</h2><ul className="gv-digest">{lines.length ? lines.map((l, i) => <li key={i} className={l.tone}>{l.text}</li>) : <li className="mute">Chưa có dữ liệu để tóm tắt.</li>}</ul></section>
          <section className="gv-card"><h2>Việc chờ bạn {todo.length > 0 && <em>{todo.length}</em>}</h2>
            {todo.length ? <ul className="gv-todo">{todo.slice(0, 6).map(t => <li key={t.k}><button onClick={t.go}><i><Ic n={t.ic} s={16} /></i><span><b>{t.t}</b><small>{t.d}</small></span><Ic n="right" s={16} /></button></li>)}</ul> : <p className="gv-soft">Không có việc nào đang chờ bạn.</p>}
            {todo.length > 6 && <button className="gv-link" onClick={() => navigate(`${R}/gop-y`)}>Xem tất cả</button>}
          </section>
        </aside>
      </div>
    </>
  );
}

const ICONS = { home: "home", lop: "class", "gop-y": "chat" };

export default function EducatorApp() {
  const { educator, setEduMode } = useApp(), { path, query } = useRoute(), data = useEducatorData();
  const need = data.list.filter(x => !x.cls.archived).reduce((n, x) => n + x.review.filter(r => r.status === "received").length, 0) + data.askCount, joins = data.list.reduce((n, x) => n + x.pending.length, 0);
  const at = path.startsWith(`${R}/gop-y`) ? "gop-y" : path.startsWith(`${R}/lop`) || path.startsWith(`${R}/nhom`) ? "lop" : "home";
  const c = match(`${R}/lop/:cid`, path), g = match(`${R}/nhom/:cid/:key`, path), x = data.list.find(y => y.cls.id === (c || g)?.cid), grp = g && x?.groups.find(y => y.key === g.key);
  let page;
  if (data.loading || (g && x && !grp && !x.links.length)) page = <div className="gv-skel" role="status" aria-label="Đang tải"><i /><i /><i /></div>;
  else if (c) page = x ? <ClassPage key={x.cls.id} x={x} data={data} query={query} /> : <Empty title="Không tìm thấy lớp" action={<button className="gv-btn" onClick={() => navigate(`${R}/lop`)}>Về danh sách lớp</button>} />;
  else if (g) page = grp ? <GroupPage key={grp.key} x={x} g={grp} data={data} /> : <Empty title="Không tìm thấy nhóm" action={<button className="gv-btn" onClick={() => navigate(R)}>Về Tổng quan</button>} />;
  else if (at === "lop") page = <Classes data={data} query={query} />;
  else if (at === "gop-y") page = <Feedback data={data} query={query} />;
  else page = <Overview data={data} query={query} />;
  return (
    <div className="gv">
      <aside className="gv-side">
        <button className="gv-brand" onClick={() => navigate(R)} aria-label="ONTA Educator, về Tổng quan"><Logo height={26} light /><small>Educator</small></button>
        <nav>{[["home", "Tổng quan", R, 0], ["lop", "Lớp học", `${R}/lop`, joins], ["gop-y", "Góp ý", `${R}/gop-y`, need]].map(([id, t, p, n]) => <button key={id} className={at === id ? "on" : ""} aria-current={at === id ? "page" : undefined} onClick={() => navigate(p)}><Ic n={ICONS[id]} s={19} /><span>{t}</span>{n > 0 && <em>{n}</em>}</button>)}</nav>
        <div className="gv-me"><b>{educator.name}</b><small>{educator.school}</small><button onClick={() => { setEduMode("student"); navigate("/"); }}><Ic n="swap" s={15} />Sang trang sinh viên</button></div>
      </aside>
      <div className="gv-acc v4-me"><AccountMenu v4={{ view: "gv" }} /></div>
      <main className="gv-main" key={path}>{page}</main>
    </div>
  );
}
