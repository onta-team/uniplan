// Rescue Market (ONTA Workspace V4): đấu thầu cứu tiến độ + quỹ nhóm + uy tín.
// Đặt trong tab Cứu tiến độ của nhóm; nút "Mở đấu thầu" nằm trong bảng Rescue của nhóm trưởng.
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card, Avatar } from "./ui.jsx";
import { memberName, workers, roleOf } from "../lib/task.js";
import { formatDateTime } from "../lib/date.js";
import { caseCode } from "../lib/rescueFlow.js";
import * as RM from "../lib/rescueMarket.js";

const useRun = () => {
  const [busy, setBusy] = useState(false);
  const run = async fn => { setBusy(true); try { await fn(); } catch { /* toast đã hiện */ } finally { setBusy(false); } };
  return [busy, run];
};

/** Nhóm trưởng: xác minh nguyên nhân rồi mở thầu (gọi trong bảng Rescue). */
export function OpenMarketForm({ project, task, onClose }) {
  const { actions } = useApp();
  const [busy, run] = useRun();
  const [reason, setReason] = useState("");
  const f = RM.fundOf(project);
  const ready = RM.fundActive(f, workers(project).map(m => m.id));
  if (!ready) return <div className="rs-form"><p className="rs-wait">Quỹ nhóm chưa kích hoạt (cần cả nhóm đóng và đồng thuận quy chế). Thiết lập ở mục <b>Quỹ nhóm</b> của nhóm, hoặc dùng bàn giao trực tiếp.</p><div className="rs-actions"><button className="btn btn-outline" onClick={onClose}>Đóng</button></div></div>;
  return (
    <div className="rs-form">
      <small>Xác minh trước khi đấu thầu – {memberName(project, task.assigneeId)} không phản hồi hoặc cần điều phối</small>
      <label>Nguyên nhân<select autoFocus value={reason} onChange={e => setReason(e.target.value)}><option value="">– Chọn nguyên nhân –</option>{RM.REASONS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
      <p className="rs-mute">Chỉ trừ {RM.FAULT_PENALTY} điểm uy tín khi đã xác minh vi phạm. Không trừ công sức đã làm. Quỹ khả dụng: {RM.money(RM.fundAvailable(f))}.</p>
      <div className="rs-actions">
        <button className="btn btn-primary" disabled={busy || !reason} onClick={() => run(async () => { await actions.market(project, task, "open", reason); onClose(); })}>Xác nhận và mở thầu {RM.money(RM.REWARDS[0])}</button>
        <button className="btn btn-outline" onClick={onClose}>Huỷ</button>
      </div>
    </div>
  );
}

/** Một phiên đấu thầu, theo vai trò người xem. */
function Auction({ project, task, me, isLeader }) {
  const { actions } = useApp();
  const [busy, run] = useRun();
  const [ok, setOk] = useState(false);
  const m = RM.marketOf(task);
  const go = (kind, ...a) => run(() => actions.market(project, task, kind, ...a));
  const r = task.rescue || {};
  const open = m.status === "open";
  const tone = { open: "warn", closed: "bad", paid: "ok" }[m.status] || "info";
  return (
    <div className="rs mk">
      <div className="rs-h">
        <span className="rs-logo">◇</span>
        <div><b>{task.title}</b><small>{r.caseNo ? `#${caseCode(r.caseNo)} · ` : ""}Phụ trách ban đầu: {memberName(project, m.owner)}</small></div>
        <em className={`rs-badge ${tone}`}>{RM.marketLabel(task)}</em>
      </div>
      {m.status !== "closed" && (
        <div className="mk-reward">
          <small>{m.status === "paid" ? "Đã thanh toán" : "Tiền thưởng được dành riêng"}</small>
          <b>{RM.money(m.reward)}</b>
          <small>Chỉ chi sau khi kết quả được duyệt đạt · Nhóm tự chuyển tiền ngoài ONTA</small>
        </div>
      )}

      {open && <>
        <p className="rs-mute">Vòng {m.round + 1}/{RM.REWARDS.length} · {m.bids.length} đăng ký · {m.declines.length} báo bận</p>
        {isLeader ? <>
          {m.bids.length ? <div className="rs-people">{m.bids.map(b => (
            <button key={b.uid} type="button" disabled={busy} onClick={() => go("pick", b.uid)}>
              <Avatar name={memberName(project, b.uid)} id={b.uid} size={28} /><span><b>{memberName(project, b.uid)}</b><small>Đã tự xác nhận đủ thời gian · bấm để chọn</small></span>
            </button>))}</div> : <p className="rs-mute">Chưa có người đăng ký.</p>}
          {!m.bids.length && <div className="rs-actions"><button className="btn btn-outline" disabled={busy} onClick={() => go("raise")}>{m.round === RM.REWARDS.length - 1 ? "Đóng vòng cuối" : `Hết vòng – tăng lên ${RM.money(RM.REWARDS[m.round + 1])}`}</button></div>}
        </> : me === m.owner ? <p className="rs-quote">Bạn là người phụ trách ban đầu – không nhận thưởng cứu việc của chính mình.</p>
          : m.bids.some(b => b.uid === me) ? <p className="rs-wait">Đã đăng ký, chờ nhóm trưởng xác nhận.</p>
          : <div className="rs-form">
              <p className="rs-mute">Kiểm tra các việc hiện tại trước khi nhận thêm. Bạn có quyền từ chối.</p>
              <label className="rs-check"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /> Tôi có đủ thời gian và khả năng thực hiện</label>
              <div className="rs-actions">
                <button className="btn btn-primary" disabled={busy || !ok} onClick={() => go("bid")}>Đăng ký nhận việc · {RM.money(m.reward)}</button>
                <button className="btn btn-outline" disabled={busy || m.declines.includes(me)} onClick={() => go("decline")}>{m.declines.includes(me) ? "Đã báo bận" : "Tôi đang bận"}</button>
              </div>
            </div>}
      </>}

      {m.status === "assigned" && <p className="rs-mute">Người cứu: <b>{memberName(project, m.winner)}</b> · làm và nộp ngay trong việc này, nhóm trưởng duyệt như bình thường.</p>}
      {RM.awaitingPay(task) && (isLeader
        ? <div className="rs-actions"><button className="btn btn-primary" disabled={busy} onClick={() => go("pay")}>Đã chuyển {RM.money(m.reward)} cho {memberName(project, m.winner)} – xác nhận</button></div>
        : <p className="rs-wait">Đã duyệt đạt – chờ nhóm trưởng chi thưởng.</p>)}
      {m.status === "paid" && <p className="rs-mute">✓ Đã cứu và ghi nhận chi thưởng cho {memberName(project, m.winner)} · {formatDateTime(m.paidAt)}</p>}

      {m.status === "closed" && <>
        <p className="rs-quote">Không có người nhận sau {RM.REWARDS.length} vòng. Đã giải phóng tiền thưởng – không bắt buộc ai nhận việc.</p>
        {isLeader && <div className="rs-people">{RM.ALTERNATIVES.map(a => <button key={a} type="button" disabled={busy} onClick={() => go("suggest", a)}><span><b>{a}</b><small>Ghi đề xuất vào hồ sơ – cần cả nhóm thống nhất</small></span></button>)}</div>}
      </>}
    </div>
  );
}

/** Danh sách phiên đấu thầu của nhóm (ai cũng xem; thành viên đăng ký nhận ở đây). */
export function MarketBoard({ project }) {
  const { user, tasksByProject } = useApp();
  const isLeader = roleOf(project, user.id) === "leader";
  const list = (tasksByProject[project.id] || []).filter(t => RM.marketOf(t));
  const live = list.filter(t => RM.marketOf(t).status !== "paid" && RM.marketOf(t).status !== "closed" || RM.awaitingPay(t));
  const done = list.filter(t => !live.includes(t));
  return (
    <Card style={{ marginBottom: 18 }} title="Đấu thầu cứu tiến độ"
      description="Việc không ai phản hồi được mở thầu bằng quỹ nhóm: thưởng 50.000đ → 60.000đ → 75.000đ, người cứu được duyệt đạt mới nhận.">
      {!list.length && <p className="rs-mute">Chưa có phiên nào. {isLeader ? "Mở thầu từ bảng Rescue của một việc sau 2 lần nhắc không phản hồi, hoặc khi thành viên báo cần điều phối." : "Khi nhóm mở thầu, bạn có thể đăng ký nhận ở đây."}</p>}
      <div className="mk-list">
        {live.map(t => <Auction key={t.id} project={project} task={t} me={user.id} isLeader={isLeader} />)}
        {done.length > 0 && <details className="rs-log"><summary>Phiên đã kết thúc ({done.length})</summary>{done.map(t => <Auction key={t.id} project={project} task={t} me={user.id} isLeader={isLeader} />)}</details>}
      </div>
    </Card>
  );
}

/** Quỹ cứu tiến độ: nhóm trưởng thiết lập; mọi người xem số dư và lịch sử thu chi. */
export function FundCard({ project }) {
  const { user, actions, tasksByProject } = useApp();
  const [busy, run] = useRun();
  const isLeader = roleOf(project, user.id) === "leader";
  const people = workers(project);
  const ids = people.map(p => p.id);
  const f = RM.fundOf(project);
  const [edit, setEdit] = useState(null);
  const active = RM.fundActive(f, ids);
  const bal = RM.memberBalances(f, ids);
  const tasks = tasksByProject[project.id] || [];
  const showRep = id => isLeader || id === user.id;
  return (
    <Card style={{ marginBottom: 18 }} title="Quỹ cứu tiến độ"
      description="Quỹ nội bộ do nhóm tự đóng và tự chuyển tiền ngoài ONTA – ONTA chỉ ghi nhận, không giữ tiền thật."
      actions={isLeader && !edit && <button className="btn btn-outline btn-small" disabled={RM.fundHeld(f) > 0} title={RM.fundHeld(f) > 0 ? "Đang giữ tiền cho một phiên đấu thầu" : ""} onClick={() => setEdit({ deposit: f.deposit, paidIds: f.paidIds, consent: f.consent })}>Thiết lập quỹ</button>}>
      <div className="mk-stats">
        <div><small>Tổng quỹ</small><b>{RM.money(RM.fundBalance(f))}</b></div>
        <div><small>Đang giữ thưởng</small><b>{RM.money(RM.fundHeld(f))}</b></div>
        <div><small>Khả dụng</small><b>{RM.money(RM.fundAvailable(f))}</b></div>
      </div>
      <p className="rs-mute"><em className={`rs-badge ${active ? "ok" : "warn"}`}>{active ? "Đã kích hoạt" : "Chưa kích hoạt"}</em> Mỗi người đóng {RM.money(f.deposit)} · đã đóng {f.paidIds.filter(id => ids.includes(id)).length}/{ids.length}. Ưu tiên trừ phần đóng của người vi phạm đã xác minh, phần thiếu chia đều theo quy chế.</p>

      {edit && (
        <div className="rs-form">
          <label>Mỗi người đóng<select value={edit.deposit} onChange={e => setEdit(x => ({ ...x, deposit: +e.target.value }))}>{[20000, 30000, 50000].map(v => <option key={v} value={v}>{RM.money(v)}</option>)}</select></label>
          <small>Ai đã đóng?</small>
          <div className="mk-paid">{people.map(p => <label key={p.id} className="rs-check"><input type="checkbox" checked={edit.paidIds.includes(p.id)} onChange={e => setEdit(x => ({ ...x, paidIds: e.target.checked ? [...x.paidIds, p.id] : x.paidIds.filter(i => i !== p.id) }))} /> {p.name}</label>)}</div>
          <label className="rs-check"><input type="checkbox" checked={edit.consent} onChange={e => setEdit(x => ({ ...x, consent: e.target.checked }))} /> Cả nhóm đã đồng thuận quy chế quỹ</label>
          <div className="rs-actions"><button className="btn btn-primary" disabled={busy} onClick={() => run(async () => { await actions.market(project, null, "fund", edit); setEdit(null); })}>Lưu quỹ</button><button className="btn btn-outline" onClick={() => setEdit(null)}>Huỷ</button></div>
        </div>
      )}

      <div className="mk-members">
        {people.map(p => (
          <div key={p.id} className="mk-row">
            <Avatar name={p.name} id={p.id} size={26} /><b>{p.name}</b>
            {showRep(p.id) && <small title="Chỉ nhóm trưởng và chính bạn thấy">Uy tín {RM.reputation(tasks, p.id)}/100</small>}
            <span>{f.paidIds.includes(p.id) ? RM.money(bal[p.id]) : "Chưa đóng"}</span>
          </div>
        ))}
      </div>
      {f.logs.length > 0 && (
        <details className="rs-log"><summary>Lịch sử thu chi ({f.logs.length})</summary>
          <ul>{f.logs.map((l, i) => <li key={i}>{l.text}{l.amount ? <b className="mk-out"> −{RM.money(-l.amount)}</b> : null}<small>{memberName(project, l.by)} · {formatDateTime(l.at)}</small></li>)}</ul>
        </details>
      )}
    </Card>
  );
}
