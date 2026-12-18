// Admin → Chỉ số: 4 mục – Tổng quan nền tảng · Hành vi (phễu) · Hiệu quả sản phẩm · Kinh doanh.
// Đo theo NHÓM (đơn vị trả phí). Chỉ dùng sự kiện nghiệp vụ đã lưu thành công; không chứa nội dung bài.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { groupMetrics, perGroup, activity, northStar, funnel, productHealth, business } from "../lib/metrics.js";
import { effectivePlan } from "../lib/plans.js";
import { formatDateTime, todayStr } from "../lib/date.js";

const DAY = 86400000;
const vnd = n => `${n.toLocaleString("vi-VN")}đ`;
const pctText = v => (v == null ? "—" : `${v}%`);

function Tile({ label, value, sub, ask }) {
  return <div className="mt-card"><small>{label}</small><b>{value}</b>{sub && <span className="mt-frac">{sub}</span>}{ask && <p className="mt-how">{ask}</p>}</div>;
}

export default function MetricsAdmin({ groups, plans = {}, users = [] }) {
  const { backend } = useApp();
  const [view, setView] = useState("overview");
  const [days, setDays] = useState(30);
  const [events, setEvents] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError(""); setEvents(null);
    try { setEvents(await backend.adminListEvents(new Date(Date.now() - Math.max(days, 45) * DAY).toISOString())); }
    catch (e) { setError(e?.message || "Không tải được nhật ký sự kiện."); setEvents([]); }
  }, [backend, days]);
  useEffect(() => { load(); }, [load]);

  const now = Date.now();
  const ev = events || [];
  const act = useMemo(() => activity(ev, now), [events]); // eslint-disable-line react-hooks/exhaustive-deps
  const star = useMemo(() => northStar(ev, now, days), [events, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const projectGroups = (groups || []).filter(g => g.kind === "project");
  const paidPids = projectGroups.filter(g => effectivePlan(plans[g.bid]).tier !== "free").map(g => g.id);
  const fun = useMemo(() => funnel(ev, { users, paidGroups: paidPids }, now, days), [events, days, users.length, paidPids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const health = useMemo(() => productHealth(ev, now, days), [events, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = useMemo(() => groupMetrics(ev, now, days), [events, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const biz = business(groups || [], plans, effectivePlan, undefined, todayStr());
  const newUsers = d => users.filter(u => u.createdAt && now - new Date(u.createdAt).getTime() <= d * DAY).length;
  const rows = useMemo(() => perGroup(ev, now, days), [events, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = Object.fromEntries(projectGroups.map(g => [g.id, g.name]));
  const max = Math.max(1, ...fun.steps.map(s => s.n));

  return (
    <div className="mt-wrap">
      <div className="ad-tools">
        <div className="ad-seg">{[["overview", "Tổng quan nền tảng"], ["funnel", "Hành vi"], ["health", "Hiệu quả sản phẩm"], ["biz", "Kinh doanh"]].map(([id, t]) => <button key={id} className={view === id ? "on" : ""} onClick={() => setView(id)}>{t}</button>)}</div>
        <div className="ad-seg">{[[7, "7 ngày"], [30, "30 ngày"], [90, "90 ngày"]].map(([d, t]) => <button key={d} className={days === d ? "on" : ""} onClick={() => setDays(d)}>{t}</button>)}</div>
        <button className="ad-btn ghost" onClick={load}>↻ Làm mới</button>
        <small className="mt-src">{events ? `${events.length} sự kiện` : "Đang tải…"}</small>
      </div>
      {error && <div className="ad-error">{error} <button className="ad-btn ghost" onClick={load}>Thử lại</button></div>}

      {view === "overview" && (
        <>
          <section className="mt-star">
            <small>CHỈ SỐ TRỌNG TÂM</small>
            <b>{pctText(star.value)}</b>
            <p>Nhóm bắt đầu hoạt động trong {days} ngày qua có <b>ít nhất một nhiệm vụ được bàn giao và được xử lý (duyệt / yêu cầu sửa) trong 7 ngày đầu</b>: {star.num}/{star.den} nhóm{star.waiting ? ` · ${star.waiting} nhóm chưa đủ 7 ngày` : ""}.</p>
            <p className="mt-how">Trả lời câu hỏi: nhóm có thật sự dùng ONTA để phối hợp làm bài, hay chỉ đăng ký rồi bỏ đó?</p>
          </section>
          <div className="mt-cards">
            <Tile label="DAU – người dùng hôm nay" value={act.dau} sub={`WAU ${act.wau} · MAU ${act.mau}`} ask="Số người có ít nhất một thao tác trong 24 giờ (MAU: 30 ngày)." />
            <Tile label="Độ gắn bó DAU/MAU" value={pctText(act.stickiness)} ask="Trong số người dùng tháng này, bao nhiêu % quay lại mỗi ngày." />
            <Tile label="Nhóm hoạt động" value={act.activeGroups7} sub={`${act.activeGroups30} nhóm trong 30 ngày`} ask="Nhóm có ít nhất một thao tác trong 7 ngày – quan trọng hơn số tài khoản." />
            <Tile label="Người đăng ký mới" value={newUsers(7)} sub={`${newUsers(30)} trong 30 ngày · tổng ${users.length}`} ask="Tài khoản tạo mới." />
            <Tile label="MRR dự kiến" value={vnd(biz.mrr)} sub={`${biz.plus} Plus · ${biz.pro} Pro đang hiệu lực`} ask="Doanh thu định kỳ hằng tháng tính theo gói còn hiệu lực. Tính cả gói admin cấp tay; tiền thật đã nhận xem ở tab Thanh toán." />
          </div>
        </>
      )}

      {view === "funnel" && (
        <>
          <section className="mt-funnel">
            <h3 className="mt-h">Phễu hành vi ONTA Education ({days} ngày)</h3>
            {fun.steps.map((s, i) => (
              <div key={s.label} className={`mt-step ${fun.bottleneck === s.label ? "hot" : ""}`}>
                <span className="mt-step-l"><b>{i + 1}. {s.label}</b><small>{s.n} {s.unit}{s.rate != null ? ` · ${s.rate}% so với bước trước` : ""}</small></span>
                <span className="mt-step-bar"><i style={{ width: `${Math.max(2, (s.n / max) * 100)}%` }} /></span>
              </div>
            ))}
            {fun.bottleneck && <p className="mt-warn">Điểm nghẽn lớn nhất: <b>{fun.bottleneck}</b> – nhiều nhóm dừng ở bước ngay trước bước này.</p>}
            <p className="mt-how">Bước 1 đếm tài khoản; từ bước 2 đếm theo nhóm vì nhóm là đơn vị trả phí. Độ rộng thanh theo số thật.</p>
          </section>
          <section className="mt-gap">
            <b>Khoảng cách “được giao → bàn giao”</b>
            <p>{fun.gap.assigned} nhiệm vụ được giao trong kỳ, {fun.gap.handed} đã có bàn giao qua ONTA ({fun.gap.assigned ? Math.round((fun.gap.handed / fun.gap.assigned) * 100) : 0}%).</p>
            <p className="mt-how">Nếu tỷ lệ thấp, cần tìm hiểu: thành viên không biết nơi nộp? làm xong ở nơi khác rồi quên cập nhật? nút bàn giao quá sâu? Tài liệu chung (viết và gửi duyệt ngay trong ONTA) được làm để thu hẹp khoảng cách này.</p>
          </section>
        </>
      )}

      {view === "health" && (
        <>
          <div className="mt-cards">
            <Tile label="Nhiệm vụ hoàn thành" value={pctText(health.completion.value)} sub={`${health.completion.num}/${health.completion.den} việc giao trong kỳ đã được duyệt`} />
            <Tile label="Nhiệm vụ được bàn giao" value={pctText(m.delivery.value)} sub={`${m.delivery.num}/${m.delivery.den} việc`} />
            <Tile label="Rescue được giải quyết" value={pctText(health.rescue.value)} sub={`${health.rescue.num}/${health.rescue.den} sự cố`} ask="Không đếm số cảnh báo – đếm số trường hợp thật sự được xử lý." />
            <Tile label="Thời gian đến khi có hỗ trợ" value={health.supportHours == null ? "—" : health.supportHours < 24 ? `${Math.round(health.supportHours)} giờ` : `${(health.supportHours / 24).toFixed(1)} ngày`} sub="trung vị, từ lúc báo khó khăn" />
            <Tile label="Tiếp tục sau chuyển giao" value={health.handoverAccepted} sub="lần người tiếp nhận đồng ý làm tiếp" />
            <Tile label="Nhóm quay lại sau 7 ngày" value={pctText(m.retention.value)} sub={`${m.retention.num}/${m.retention.den} nhóm`} />
            <Tile label="Nhóm có ≥ 2 người hoạt động" value={pctText(m.collaboration.value)} sub={`${m.collaboration.num}/${m.collaboration.den} nhóm`} />
          </div>
          <h3 className="mt-h">Theo từng nhóm</h3>
          <div className="ad-table-w">
            <table className="ad-table">
              <thead><tr><th>Nhóm</th><th>Người hoạt động 7 ngày</th><th>Việc giao trong kỳ</th><th>Đã bàn giao</th><th>Hoạt động gần nhất</th></tr></thead>
              <tbody>
                {rows.map(r => <tr key={r.pid}><td><b>{names[r.pid] || "(nhóm đã xoá)"}</b></td><td>{r.activeWeek}{r.activeWeek < 2 && <span className="mt-flag"> · chưa cộng tác</span>}</td><td>{r.assigned}</td><td>{r.assigned ? `${r.handed} (${Math.round((r.handed / r.assigned) * 100)}%)` : "—"}</td><td>{r.last ? formatDateTime(r.last) : "—"}</td></tr>)}
                {events && !rows.length && <tr><td colSpan={5} className="ad-empty">Chưa có sự kiện nào trong kỳ.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}

      {view === "biz" && (
        <div className="mt-cards">
          <Tile label="Nhóm Free / Plus / Pro" value={`${biz.free} / ${biz.plus} / ${biz.pro}`} sub={`tổng ${biz.total} nhóm & workspace`} />
          <Tile label="Tỷ lệ trả phí" value={pctText(biz.paidRate)} sub="nhóm đang có gói Plus/Pro còn hiệu lực" ask="Free → Paid conversion." />
          <Tile label="MRR dự kiến" value={vnd(biz.mrr)} sub="39.000đ × Plus + 34.750đ × Pro (139.000đ/4 tháng)" ask="Chỉ tính gói còn hiệu lực, không tính lượt bấm Nâng cấp." />
          <Tile label="Gói đã hết hạn" value={biz.expired} sub="từng trả phí, nay về Free" ask="Dấu hiệu huỷ gói (churn)." />
          <div className="mt-card mt-note"><small>Lưu ý</small><p className="mt-how">Gói có thể đến từ thanh toán SePay (tự động) hoặc admin cấp tay. Doanh thu thật đã nhận xem ở tab Thanh toán.</p></div>
        </div>
      )}
      <p className="ad-foot-note">Chỉ ghi loại hành động, mã nhóm, người làm, thời điểm – không ghi nội dung bài, link tài liệu hay thông tin nhạy cảm. Chỉ admin xem được.</p>
    </div>
  );
}
