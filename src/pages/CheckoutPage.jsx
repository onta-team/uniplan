// Thanh toán gói qua chuyển khoản VietQR (SePay).
// Plus (Education) là gói CÁ NHÂN: ai cũng mua được cho chính mình, dùng ở mọi nhóm học tập mình tham gia.
// Pro là gói theo NHÓM: nhóm trưởng (hoặc chủ workspace) mua, mọi thành viên dùng chung. Work Plus vẫn theo workspace.
// Chọn gói, đối tượng, số tháng → tạo đơn có mã ONTAxxxxxxxx → quét QR → SePay báo về máy chủ → gói tự bật.
// Không hiện mã QR giả: trước khi tạo đơn, ô VietQR chỉ là khung chờ.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { getSpace } from "../lib/spaces.js";
import { usePersonalPlan } from "../spaces/shared.jsx";
import { TIERS, formatVnd, billingWorkspaceId, effectivePlan } from "../lib/plans.js";
import { monthOptions, amountOf, newPaymentCode, qrUrl } from "../lib/payment.js";
import { payConfig, isPaymentEnabled } from "../services/config.js";
import { TopBar } from "./Public.jsx";
import "./checkout.css";
import { track as jt } from "../lib/tracker.js";
import { useFlag } from "../lib/useSite.js";

const shortDate = d => (d ? d.split("-").reverse().join("/") : "");
const P = { stroke: "currentColor", fill: "none", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" };
const I = {
  users: <svg viewBox="0 0 24 24" {...P}><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" /><circle cx="17" cy="9" r="2.4" /><path d="M16 14.6c2.8.2 5 2 5 4.9" /></svg>,
  bolt: <svg viewBox="0 0 24 24" {...P}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>,
  crown: <svg viewBox="0 0 24 24" {...P}><path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z" /></svg>,
  cal: <svg viewBox="0 0 24 24" {...P}><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M13 14h2M8 17h2" /></svg>,
  coins: <svg viewBox="0 0 24 24" {...P}><ellipse cx="9" cy="7" rx="5.5" ry="2.5" /><path d="M3.5 7v4c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V7M3.5 11v4c0 1.4 2.5 2.5 5.5 2.5" /><ellipse cx="15" cy="15" rx="5.5" ry="2.5" /><path d="M9.5 15v3.5c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V15" /></svg>,
  qr: <svg viewBox="0 0 24 24" {...P}><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" /><rect x="8" y="8" width="3" height="3" /><rect x="13" y="13" width="3" height="3" /><path d="M13 8h3v2M8 13v3h2" /></svg>,
  receipt: <svg viewBox="0 0 24 24" {...P}><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>,
  lock: <svg viewBox="0 0 24 24" {...P}><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>,
  check: <svg viewBox="0 0 24 24" {...P} strokeWidth="2.6"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>,
  info: <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>,
  flash: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>
};

// Mô tả ngắn, đúng với tính năng thật của từng gói (khác nhau giữa Education và Work)
const TIER_LINE = {
  project: { plus: "Hỗ trợ làm bài: dàn ý, nguồn & trích dẫn, tự kiểm tra", pro: "Mọi thứ của Plus + đối chiếu đề bài, Rescue Mission, xuất bài nộp" },
  work: { plus: "Biểu mẫu khách hàng, quy trình nhiều bước, duyệt nhiều cấp", pro: "Mọi thứ của Plus + điều hành phòng ban, nguồn lực, kiểm soát thay đổi" }
};

/** Gói riêng của nhóm (không tính Plus cá nhân của người đang xem). */
function useOwnPlan(kind, id) {
  const { backend } = useApp();
  const [sub, setSub] = useState(null);
  useEffect(() => (backend?.watchGroupPlan && id && kind !== "user" ? backend.watchGroupPlan(billingWorkspaceId(kind, id), setSub) : undefined), [backend, kind, id]);
  return effectivePlan(sub);
}

function GroupCard({ g, on, onPick }) {
  const own = useOwnPlan(g.kind, g.id);
  const mine = usePersonalPlan();
  const plan = g.kind === "user" ? mine : own;
  return (
    <button className={`ck-opt ck-group ${on ? "on" : ""}`} onClick={onPick} aria-pressed={on}>
      <i className="ck-ic">{g.kind === "user" ? I.bolt : I.users}</i>
      <span><b>{g.name}</b><small>{g.space}</small><em>{plan.tier === "free" ? "Đang dùng Free" : `Đang dùng ${TIERS[plan.tier].name} đến ${shortDate(plan.until)}`}</em></span>
      {on && <i className="ck-tick">{I.check}</i>}
    </button>
  );
}

// Đang chờ tiền vào: tự kiểm tra lại với máy chủ (khớp giao dịch đã nhận mà chưa khớp đơn), có nút kiểm tra lại,
// chờ lâu thì nói rõ phải làm gì – không để vòng quay mãi.
function PayWait({ order, backend, notify, user }) {
  const [checking, setChecking] = useState(false);
  const [reported, setReported] = useState(false);
  const report = async () => {
    try {
      await backend.reportOrder?.(order.id, "Báo từ trang thanh toán").catch(() => {});
      await backend.sendFeedback({ type: "payment", text: `Đã chuyển khoản nhưng gói chưa bật. Mã đơn ${order.code} · ${order.amount}đ · gói ${order.tier} ${order.months} tháng · ${order.groupName} · đơn ${order.id}`, path: "/thanh-toan", uid: user.id, email: user.email || "" });
      setReported(true); notify("Đã báo quản trị ONTA – gói sẽ được bật ngay khi đối soát xong giao dịch.", "success");
    } catch { notify("Chưa gửi được, thử lại sau ít phút.", "error"); }
  };
  const [tries, setTries] = useState(0);
  const [now, setNow] = useState(Date.now());
  const since = Date.parse(order.createdAt || "") || now;
  const mins = Math.floor((now - since) / 60000);
  const check = async manual => {
    if (!backend.reconcileOrder) return;
    if (manual) setChecking(true);
    try {
      const r = await backend.reconcileOrder(order.id);
      if (manual && r?.status === "pending") notify("Chưa thấy tiền vào với nội dung " + order.code + ". Ngân hàng có thể chậm vài phút – ONTA vẫn tự kiểm tra.", "info");
    } catch { if (manual) notify("Chưa kiểm tra được – thử lại sau ít phút.", "error"); }
    finally { setTries(n => n + 1); if (manual) setChecking(false); }
  };
  useEffect(() => {
    const t = setInterval(() => { setNow(Date.now()); check(false); }, 20000);
    return () => clearInterval(t);
  }, [order.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <p className="ck-wait"><span className="ck-spin" /> Đang chờ tiền vào… trang tự cập nhật, thường trong 1 phút.</p>
      <div className="ck-row">
        <button className="ck-btn" disabled={checking} onClick={() => check(true)}>{checking ? "Đang kiểm tra…" : "Tôi đã chuyển khoản – kiểm tra lại"}</button>
      </div>
      {(mins >= 5 || tries >= 2 && mins >= 3) && (
        <div className="ck-help">
          <p>Đã chuyển hơn {Math.max(mins, 3)} phút mà gói chưa bật? Tiền của bạn không mất – bấm nút dưới, ONTA nhận được mã <b>{order.code}</b> và bật gói cho bạn sau khi đối soát.</p>
          {reported || order.reportedAt ? <b>✓ Đã báo quản trị ONTA – theo dõi trong <a href="#/account?focus=tx">Lịch sử giao dịch</a></b> : <button className="ck-btn ghost" onClick={report}>Báo ONTA bật gói giúp tôi</button>}
        </div>
      )}
    </>
  );
}

function Step({ n, title, children }) {
  return <section className="ck-step"><h2><span>{n}</span>{title}</h2>{children}</section>;
}

export default function CheckoutPage({ query = {} }) {
  const { backend, user, projects, notify } = useApp();
  const demo = backend.mode === "demo";
  const checkoutOn = useFlag("checkout"); // Admin → Tính năng, gói & giới hạn → cờ "Thanh toán trực tuyến"
  const ready = (demo || isPaymentEnabled) && checkoutOn;
  const [works, setWorks] = useState([]);
  useEffect(() => backend.watchWorkspaces?.(user.id, "work", setWorks, () => setWorks([])), [backend, user.id]);

  const [tier, setTier] = useState(query.tier === "pro" ? "pro" : "plus");
  // Plus: cho chính mình (mọi nhóm học tập) hoặc workspace Work mình làm chủ. Pro: nhóm mình làm trưởng / workspace mình làm chủ.
  // Máy chủ cũng kiểm tra đúng các điều kiện này.
  const self = useMemo(() => ({ kind: "user", id: user.id, name: "Tài khoản của bạn", space: "Dùng ở mọi nhóm học tập bạn tham gia" }), [user.id]);
  const groups = useMemo(() => [
    ...(tier === "plus" ? [self] : projects.filter(p => p.leaderId === user.id).map(p => ({ kind: "project", id: p.id, name: p.name, space: "Education" }))),
    ...works.filter(w => w.ownerId === user.id).map(w => ({ kind: "work", id: w.id, name: w.name, space: "Work" }))
  ], [tier, self, projects, works, user.id]);

  const [gid, setGid] = useState(query.group || "");
  useEffect(() => { if (query.group && !gid) setGid(query.group); }, [query.group]); // eslint-disable-line react-hooks/exhaustive-deps
  const [months, setMonths] = useState(1);
  useEffect(() => { const ops = monthOptions(tier); if (!ops.includes(months)) setMonths(ops[0]); }, [tier]); // eslint-disable-line react-hooks/exhaustive-deps
  const [orderId, setOrderId] = useState("");
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const group = groups.find(g => g.id === gid) || (tier === "plus" ? self : groups.length === 1 ? groups[0] : null);

  useEffect(() => { if (query.order) setOrderId(query.order); }, [query.order]);
  useEffect(() => {
    if (!orderId) return undefined;
    return backend.watchOrder(orderId, setOrder, () => setOrder(o => o));
  }, [backend, orderId]);

  useEffect(() => { jt("checkout_start", { meta: query.tier || "" }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (order?.status === "paid") jt("pay_ok", { meta: order.tier, onceKey: order.id }); }, [order?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const create = async () => {
    if (!group) return;
    setBusy(true);
    try {
      const o = { code: newPaymentCode(), kind: group.kind, targetId: group.id, groupName: group.kind === "user" ? `Cá nhân – ${user.name || user.email || ""}`.trim() : group.name, tier, months, amount: amountOf(tier, months), status: "pending", by: user.id };
      const id = await backend.createOrder(o);
      setOrder({ ...o, id, createdAt: new Date().toISOString() }); setOrderId(id);
      try { const h = window.location.hash; if (!/[?&]order=/.test(h)) window.history.replaceState(null, "", h + (h.includes("?") ? "&" : "?") + "order=" + id); } catch { /* bỏ qua */ } // tải lại trang vẫn giữ đơn
      jt("checkout_qr", { meta: `${tier}-${months}` });
    } catch (e) { notify(e?.message || "Không tạo được đơn thanh toán.", "error"); }
    finally { setBusy(false); }
  };
  const copy = (text, what) => { navigator.clipboard?.writeText(String(text)).then(() => notify(`Đã sao chép ${what}`, "success"), () => {}); };
  const back = () => navigate(`/app/${getSpace()}`);

  // Tóm tắt: theo đơn đã tạo, hoặc theo lựa chọn hiện tại
  const sum = order ? { name: order.groupName, tier: order.tier, months: order.months, amount: order.amount } : { name: group?.name || "Chưa chọn", tier, months, amount: amountOf(tier, months) };
  const kind = order ? (["project", "user"].includes(order.kind) ? "project" : "work") : group?.kind === "work" ? "work" : "project";
  const forSelf = order ? order.kind === "user" : group?.kind === "user";
  const unit = t => (t === "plus" ? (kind !== "work" ? "/người/tháng" : "/tháng") : "/nhóm/4 tháng");
  const paid = order?.status === "paid";

  let left;
  if (!ready) {
    left = <div className="ck-empty"><b>Thanh toán chưa mở</b><p>ONTA đang hoàn tất kết nối tài khoản nhận tiền. Khi mở, nhóm trưởng thanh toán bằng chuyển khoản quét mã QR ngay tại đây và gói được bật tự động.</p><button className="ck-btn ghost" onClick={() => navigate("/bang-gia")}>Xem bảng giá</button></div>;
  } else if (order && paid) {
    left = (
      <div className="ck-done">
        <span className="ck-ok">{I.check}</span>
        <h2>Đã nhận {formatVnd(order.paidAmount || order.amount)}</h2>
        {order.kind === "user"
          ? <p>Gói <b>ONTA Plus</b> đã bật cho <b>tài khoản của bạn</b> – dùng được ngay ở mọi nhóm học tập bạn tham gia.</p>
          : <p>Gói <b>ONTA {TIERS[order.tier].name}</b> đã bật cho nhóm <b>{order.groupName}</b> – mọi thành viên dùng được ngay.</p>}
        <div className="ck-row"><button className="ck-btn" onClick={back}>Về nhóm</button><button className="ck-btn ghost" onClick={() => { setOrder(null); setOrderId(""); }}>Mua thêm</button></div>
      </div>
    );
  } else if (order) {
    left = (
      <div className="ck-transfer">
        <h2 className="ck-h2">Chuyển khoản để bật gói ONTA {TIERS[order.tier].name}</h2>
        <p className="ck-mute">Quét mã VietQR bên phải bằng app ngân hàng – số tiền và nội dung đã điền sẵn. Hoặc chuyển tay theo thông tin dưới đây.</p>
        <dl className="ck-dl">
          {payConfig.acc && <><dt>Ngân hàng</dt><dd>{payConfig.bank}</dd><dt>Số tài khoản</dt><dd><b>{payConfig.acc}</b><button className="ck-copy" onClick={() => copy(payConfig.acc, "số tài khoản")}>Sao chép</button></dd></>}
          {payConfig.holder && <><dt>Chủ tài khoản</dt><dd>{payConfig.holder}</dd></>}
          <dt>Số tiền</dt><dd><b>{formatVnd(order.amount)}</b><button className="ck-copy" onClick={() => copy(order.amount, "số tiền")}>Sao chép</button></dd>
          <dt>Nội dung</dt><dd><b className="ck-code">{order.code}</b><button className="ck-copy" onClick={() => copy(order.code, "nội dung")}>Sao chép</button></dd>
        </dl>
        <p className="ck-warn">Ghi <b>đúng nội dung {order.code}</b> và chuyển <b>đủ số tiền</b> – ONTA dựa vào hai thông tin này để bật gói tự động.</p>
        {order.status === "underpaid"
          ? <p className="ck-err">Đã nhận tiền nhưng chưa đủ ({order.note}). Liên hệ quản trị ONTA để được hỗ trợ – không chuyển lại toàn bộ.</p>
          : <PayWait order={order} backend={backend} notify={notify} user={user} />}
        <div className="ck-row">
          {demo && <button className="ck-btn ghost" onClick={() => backend.demoSimulatePay(order.id)}>Giả lập đã chuyển khoản (chỉ bản demo)</button>}
          <button className="ck-btn ghost" onClick={() => { setOrder(null); setOrderId(""); }}>Đổi lựa chọn</button>
          <button className="ck-btn ghost" onClick={() => navigate("/account?focus=tx")}>Lịch sử giao dịch</button>
        </div>
      </div>
    );
  } else {
    const tierStep = (
      <Step n="1" title="Chọn gói">
        <div className="ck-grid g2">
          {["plus", "pro"].map(t => (
            <button key={t} className={`ck-opt ck-tier ${t} ${tier === t ? "on" : ""}`} onClick={() => setTier(t)} aria-pressed={tier === t}>
              <div className="ck-tier-h"><i className="ck-ic">{t === "plus" ? I.bolt : I.crown}</i><span><b>ONTA {TIERS[t].name}</b><small><strong>{formatVnd(TIERS[t].price)}</strong> {unit(t)}</small></span>{tier === t && <i className="ck-tick">{I.check}</i>}</div>
              <p className="ck-feat"><i>{I.check}</i>{TIER_LINE[kind][t]}</p>
              <p className="ck-feat"><i>{I.check}</i>{t === "plus" ? "Gói cá nhân: ai cũng mua được, dùng ở mọi nhóm bạn tham gia" : "Gói cho cả nhóm: nhóm trưởng mua, mọi thành viên dùng chung"}</p>
            </button>
          ))}
        </div>
      </Step>
    );
    left = !groups.length ? (
      <>
        {tierStep}
        <div className="ck-empty"><b>Bạn chưa là nhóm trưởng của nhóm nào</b><p>Pro bật cho cả nhóm và do nhóm trưởng thanh toán – nhờ nhóm trưởng của bạn nâng cấp. Bạn vẫn tự mua được <b>Plus</b> cho riêng mình.</p><div className="ck-row"><button className="ck-btn" onClick={() => setTier("plus")}>Mua Plus cho tôi</button><button className="ck-btn ghost" onClick={back}>Về trang chính</button></div></div>
      </>
    ) : (
      <>
        {tierStep}
        <Step n="2" title={tier === "plus" ? "Dùng cho" : "Chọn nhóm"}>
          <div className="ck-grid g2">{groups.map(g => <GroupCard key={g.id} g={g} on={group?.id === g.id} onPick={() => setGid(g.id)} />)}</div>
        </Step>
        <Step n="3" title="Thời gian">
          <div className="ck-grid g3">
            {monthOptions(tier).map(m => (
              <button key={m} className={`ck-opt ck-month ${months === m ? "on" : ""}`} onClick={() => setMonths(m)} aria-pressed={months === m}>
                <i className="ck-ic sm">{I.cal}</i><span><b>{m} tháng</b><small>{formatVnd(amountOf(tier, m))}</small></span>{months === m && <i className="ck-tick">{I.check}</i>}
              </button>
            ))}
          </div>
        </Step>
        <div className="ck-total"><i className="ck-ic plain">{I.coins}</i><span><b>Tổng cộng</b><small>Còn hạn thì cộng nối tiếp, không mất ngày nào.</small></span><strong>{formatVnd(amountOf(tier, months))}</strong></div>
        <button className="ck-btn big" data-track="checkout_create_qr" disabled={!group || busy} onClick={create}><i>{I.qr}</i>{busy ? "Đang tạo…" : group ? "Tạo mã QR thanh toán" : "Chọn nhóm trước"}</button>
      </>
    );
  }

  return (
    <div className="ck">
      <TopBar space="pricing" />
      <main className="ck-wrap">
        <section className="ck-hero">
          <div>
            <h1>Nâng cấp gói ONTA</h1>
            <p>Plus cho riêng bạn – dùng ở mọi nhóm. Pro cho cả nhóm – nhóm trưởng mua, mọi thành viên dùng chung. Thanh toán bằng chuyển khoản VietQR, gói bật ngay khi tiền vào.</p>
            <span className="ck-pill"><i>{I.lock}</i>Thanh toán an toàn · Kích hoạt tự động</span>
          </div>
          <div className="ck-art" aria-hidden="true"><img src="/art/pricing-hero.png" alt="" /></div>
        </section>

        <div className="ck-cols">
          <div className="ck-card ck-main">{left}</div>
          <aside className="ck-card ck-side">
            <h2 className="ck-sum-h"><i className="ck-ic">{I.receipt}</i>Tóm tắt thanh toán</h2>
            <dl className="ck-sum">
              <div><dt><i>{I.users}</i>{forSelf ? "Dùng cho:" : "Nhóm:"}</dt><dd>{forSelf ? "Tài khoản của bạn" : sum.name}</dd></div>
              <div><dt><i>{I.crown}</i>Gói:</dt><dd>ONTA {TIERS[sum.tier].name}</dd></div>
              <div><dt><i>{I.cal}</i>Thời hạn:</dt><dd>{sum.months} tháng</dd></div>
              <div><dt><i>{I.coins}</i>Thành tiền:</dt><dd className="ck-amt">{formatVnd(sum.amount)}</dd></div>
            </dl>
            <p className={`ck-auto ${paid ? "done" : ""}`}><i>{I.flash}</i>{paid ? (forSelf ? "Đã kích hoạt cho bạn" : "Đã kích hoạt cho cả nhóm") : "Kích hoạt tự động"}</p>
            <div className="ck-qrbox">
              <b className="ck-qr-h"><i>{I.qr}</i>VietQR</b>
              {order && !paid ? (
                payConfig.acc
                  ? <img className="ck-qr-img" src={qrUrl({ acc: payConfig.acc, bank: payConfig.bank, amount: order.amount, code: order.code, holder: payConfig.holder })} alt={`Mã QR chuyển ${order.amount} đồng, nội dung ${order.code}`} />
                  : <div className="ck-qr-wait demo">Mã QR<small>bản demo không có tài khoản thật</small></div>
              ) : paid ? <div className="ck-qr-wait ok"><i>{I.check}</i></div>
                : <div className="ck-qr-wait"><i>{I.qr}</i><small>Bấm “Tạo mã QR thanh toán” để nhận mã đúng số tiền và nội dung</small></div>}
              <b>{order && !paid ? "Quét mã để chuyển khoản" : paid ? "Thanh toán thành công" : "Mã QR sẽ hiện ở đây"}</b>
              <small>Thanh toán bằng chuyển khoản ngân hàng qua VietQR.</small>
            </div>
            <p className="ck-note"><i>{I.info}</i>{forSelf ? "Sau khi chuyển khoản thành công, Plus tự bật cho tài khoản của bạn ở mọi nhóm." : "Sau khi chuyển khoản thành công, gói sẽ tự bật cho cả nhóm."}</p>
          </aside>
        </div>
      </main>
    </div>
  );
}
