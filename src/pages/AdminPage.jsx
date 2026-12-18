// Trang quản trị ONTA: gói theo nhóm (billingWorkspaceId), người dùng, nhật ký thao tác. Chỉ admin mới vào được.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { Mark } from "../components/Brand.jsx";
import { Face, Sheet } from "../spaces/shared.jsx";
import { effectivePlan, extendUntil, groupStats, isOwnerEmail, tierOf, TIERS, OWNER_UIDS } from "../lib/plans.js";
import { excludeUsers, onlyUsers } from "../lib/journey.js";
import { segmenter, bySegment } from "../lib/bizMetrics.js";
import { ClassifyCard, SEGMENTS } from "./AdminBiz.jsx";
import { formatDate, formatDateTime, todayStr, addDays, daysUntil } from "../lib/date.js";
import { getSpace } from "../lib/spaces.js";
import { JourneySection, BehaviorSection, MonitorSection, PurgeCard } from "./AdminCenter.jsx";
import { TrackingSelfTest, UsageProgress, ExecOverview, LiveMonitor, ActionCenter, FeaturesSection, DataCenter, useServiceHealth } from "./AdminV4.jsx";
import { SessionsCenter, WorkspacesCenter, TicketsCenter, GrowthAnalytics, WorkspaceAnalytics, RevenueReports, NotifyCenter, ResourcesCenter, RolesCenter, SecurityHub, AuditLog, DataGovernance, AdminOpsPanel, ApprovalsPanel, AdminBell, AdminProfile, EduQualityPanel } from "./AdminV5.jsx";
import { CmsCenter, MediaLibrary } from "./AdminCMS.jsx";
import { Dashboard } from "./AdminDash.jsx";
import { ActivityHistory } from "./AdminHistory.jsx";
import { LiveMonitorV5, LIVE_WINDOWS } from "./AdminLive.jsx";
import { ActionCenterV5 } from "./AdminActions.jsx";
import { Ic, NAV_ICON, GROUP_ICON } from "./AdminIcons.jsx";
import { SettingsCenter } from "./AdminSettings.jsx";
import { useSiteConfig } from "../lib/useSite.js";
import { ENVS, inEnv, isOpenIncident } from "../lib/adminV5.js";
import { dataQuality } from "../lib/adminInsights.js";
import { actionItems } from "../lib/adminInsights.js";
import { UsersCenter, RetentionSection, GlobalSearch } from "./AdminUsers.jsx";
import { ErrorCenter, ReleasesSection, errorState } from "./AdminOps.jsx";
import { groupErrors, versionStats } from "../lib/errorCenter.js";
import { can, ROLES } from "../lib/adminRoles.js";
import AdminEducators from "./AdminEducators.jsx";
import "./admin-center.css";
import "./admin-v5.css";
import "./admin-dash.css";
import "./admin-live.css";
import "./admin-actions.css";

// Menu chính thức ONTA Admin V5.0: 7 khu vực quản trị. Mục vai trò không được dùng thì ẩn (máy chủ / Firestore Rules vẫn chặn riêng).
const MENU = [
  ["Điều hành", [["overview", "1.1", "Tổng quan Dashboard"], ["live", "1.2", "Live Monitor"], ["actions", "1.3", "Action Center & cảnh báo"]]],
  ["Người dùng & khách hàng", [["users", "2.1", "Quản lý tài khoản"], ["sessions", "2.2", "Phiên & đăng nhập"], ["spaces", "2.3", "Workspace & thành viên"], ["billing", "2.4", "Gói đăng ký & thanh toán"], ["support", "2.5", "Hỗ trợ khách hàng"], ["educators", "2.6", "Duyệt giảng viên"]]],
  ["Nội dung website (CMS)", [["cms_pages", "3.1", "Quản lý trang nội dung"], ["cms_faq", "3.2", "FAQ & Trung tâm trợ giúp"], ["cms_notices", "3.3", "Thông báo & chính sách"], ["media", "3.4", "Media Library"]]],
  ["Phân tích & báo cáo", [["growth", "4.1", "Người dùng & tăng trưởng"], ["behavior", "4.2", "Truy cập & nguồn"], ["journey", "4.3", "Hành trình & phễu"], ["features", "4.4", "Hành vi & tính năng"], ["retention", "4.5", "Giữ chân & rời bỏ"], ["ws_analytics", "4.6", "Phân tích workspace"], ["reports", "4.7", "Doanh thu & báo cáo"]]],
  ["Vận hành kỹ thuật", [["monitor", "5.1", "Hạ tầng & hiệu năng"], ["errors", "5.2", "Trung tâm lỗi & sự cố"], ["notify", "5.3", "Thông báo & email"], ["releases", "5.4", "Triển khai & phiên bản"], ["resources", "5.5", "Tài nguyên, chi phí & sao lưu"]]],
  ["Bảo mật & kiểm soát", [["roles", "6.1", "Phân quyền Admin"], ["security", "6.2", "Trung tâm bảo mật"], ["audit", "6.3", "Nhật ký kiểm toán"], ["data", "6.4", "Chất lượng & quản trị dữ liệu"]]],
  ["Cài đặt hệ thống", [["set_brand", "7.1", "Thông tin & thương hiệu"], ["set_seo", "7.2", "Giao diện, SEO & ngôn ngữ"], ["set_auth", "7.3", "Xác thực & tích hợp"], ["set_plans", "7.4", "Tính năng, gói & giới hạn"], ["set_ops", "7.5", "Bảo trì & cấu hình vận hành"]]]
];
const TABS = MENU.flatMap(([, items]) => items.map(i => i[0]));
const TITLE = Object.fromEntries(MENU.flatMap(([, items]) => items.map(([id, n, t]) => [id, `${n} ${t}`])));
const OLD = { groups: "spaces", metrics: "spaces", nudges: "notify", logs: "audit", payments: "billing", settings: "set_ops" };
const SET_SECTION = { set_brand: "brand", set_seo: "seo", set_auth: "auth", set_plans: "plans", set_ops: "ops" };
const ANALYTICS = ["growth", "behavior", "journey", "features", "retention", "ws_analytics"];
/** Mục được xem theo vai trò (khớp ma trận quyền V5.0). */
const tabAllowed = (t, role, grants) => {
  if (t === "users") return can(role, "users", grants);
  if (t === "billing") return can(role, "revenue", grants) || role === "support";
  if (t === "support") return can(role, "tickets", grants);
  if (ANALYTICS.includes(t)) return can(role, "analytics", grants);
  if (t === "security" || t === "educators") return ["super", "ops"].includes(role);
  if (t === "audit") return ["super", "ops"].includes(role) || (grants || []).includes("audit");
  if (t.startsWith("set_")) return ["super", "ops"].includes(role);
  return true;
};
const RANGES = [[1, "Hôm nay"], [7, "7 ngày"], [30, "30 ngày"], [90, "90 ngày"]];
import { isPaymentEnabled } from "../services/config.js";

const ORDER_LABEL = { pending: "Chờ chuyển khoản", paid: "Đã thanh toán", underpaid: "Chuyển thiếu" };
const RESULT_LABEL = { activate: "Đã bật gói", underpaid: "Chuyển thiếu", duplicate: "Trùng đơn đã trả", unmatched: "Không khớp đơn", ignore: "Bỏ qua" };
const vnd = n => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
function PaymentsAdmin() {
  const { backend, user, notify } = useApp();
  const [orders, setOrders] = useState(null);
  const [pays, setPays] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setErr("");
    try { const [o, p] = await Promise.all([backend.adminListOrders(), backend.adminListPayments()]); setOrders(o); setPays(p); }
    catch (e) { setErr(e?.message || "Không tải được dữ liệu thanh toán."); setOrders([]); setPays([]); }
  }, [backend]);
  useEffect(() => { load(); }, [load]);
  const activate = async o => {
    const note = window.prompt(`Bật gói ${tierOf(o.tier).name} ${o.months} tháng cho "${o.groupName}" (đơn ${o.code}).
Chỉ làm khi đã thấy tiền trong sao kê ngân hàng. Ghi chú (VD: chuyển sai nội dung, đã đối chiếu):`);
    if (note === null) return;
    try { await backend.adminActivateOrder(user, o, note.trim()); notify("Đã bật gói cho nhóm", "success"); await load(); }
    catch (e) { notify(e?.message || "Không bật được gói.", "error"); }
  };
  const paid = (orders || []).filter(o => o.status === "paid");
  const revenue = paid.reduce((n, o) => n + (o.paidAmount || o.amount || 0), 0);
  return (
    <div className="mt-wrap">
      {!isPaymentEnabled && backend.mode !== "demo" && <div className="ad-error">Chưa cấu hình tài khoản nhận tiền (VITE_PAY_BANK, VITE_PAY_ACC trên Vercel) – nút thanh toán đang ẩn với người dùng.</div>}
      {err && <div className="ad-error">{err} <button className="ad-btn ghost" onClick={load}>Thử lại</button></div>}
      <div className="mt-cards">
        <div className="mt-card"><small>Doanh thu đã nhận</small><b>{vnd(revenue)}</b><span className="mt-frac">{paid.length} đơn đã thanh toán</span></div>
        <div className="mt-card"><small>Khách báo lỗi giao dịch</small><b>{(orders || []).filter(o => o.reportedAt && o.status !== "paid").length}</b><span className="mt-frac">đối soát sao kê rồi bấm Bật gói</span></div>
        <div className="mt-card"><small>Đơn chờ chuyển khoản</small><b>{(orders || []).filter(o => o.status === "pending").length}</b><span className="mt-frac">tạo mã QR nhưng chưa thấy tiền</span></div>
        <div className="mt-card"><small>Cần xử lý tay</small><b>{(pays || []).filter(x => x.result === "underpaid" || x.result === "unmatched").length}</b><span className="mt-frac">chuyển thiếu / sai nội dung</span></div>
      </div>
      <div className="ad-tools"><b>Đơn thanh toán</b><button className="ad-btn ghost" onClick={load}>↻ Làm mới</button></div>
      <div className="ad-table-w"><table className="ad-table">
        <thead><tr><th>Mã</th><th>Nhóm</th><th>Gói</th><th>Số tiền</th><th>Trạng thái</th><th>Tạo lúc</th></tr></thead>
        <tbody>
          {(orders || []).map(o => <tr key={o.id}><td><code>{o.code}</code></td><td><b>{o.groupName || o.targetId}</b></td><td>{tierOf(o.tier).name} · {o.months} tháng</td><td>{vnd(o.amount)}</td><td>{ORDER_LABEL[o.status] || o.status}{o.paidAt ? ` · ${formatDateTime(o.paidAt)}` : ""}{o.txId === "admin" && " · bật tay"}{o.reportedAt && o.status !== "paid" && <b style={{ color: "#b42318" }}> · ⚠ Khách báo lỗi {formatDateTime(o.reportedAt)}{o.reportNote ? `: ${o.reportNote}` : ""}</b>}{o.status !== "paid" && <> <button className="ad-btn ghost" onClick={() => activate(o)}>Bật gói</button></>}</td><td>{formatDateTime(o.createdAt)}</td></tr>)}
          {orders && !orders.length && <tr><td colSpan={6} className="ad-empty">Chưa có đơn nào. Khi nhóm trưởng bấm Nâng cấp và tạo mã QR, đơn hiện ở đây.</td></tr>}
        </tbody>
      </table></div>
      <div className="ad-tools"><b>Giao dịch SePay báo về</b></div>
      <div className="ad-table-w"><table className="ad-table">
        <thead><tr><th>Lúc</th><th>Số tiền</th><th>Mã trong nội dung</th><th>Kết quả</th><th>Ghi chú</th></tr></thead>
        <tbody>
          {(pays || []).map(x => <tr key={x.id}><td>{formatDateTime(x.at)}</td><td>{vnd(x.amount)}</td><td><code>{x.code || "—"}</code></td><td>{RESULT_LABEL[x.result] || x.result}</td><td>{x.reason || ""}</td></tr>)}
          {pays && !pays.length && <tr><td colSpan={5} className="ad-empty">Chưa có giao dịch nào được SePay báo về.</td></tr>}
        </tbody>
      </table></div>
      <p className="ad-foot-note">Gói được bật tự động ở máy chủ khi SePay báo tiền vào đúng mã và đủ số tiền. Chuyển thiếu hoặc sai nội dung thì không tự bật – admin kiểm tra rồi cấp tay ở tab “Nhóm & gói”.</p>
    </div>
  );
}

const KIND = { project: ["🎓", "Nhóm học tập"], work: ["💼", "Work"], family: ["🏡", "Family"] };

function PlanBadge({ sub }) {
  const p = effectivePlan(sub);
  if (p.tier !== "free") return <span className={`ad-badge ${p.tier} ${p.daysLeft <= 7 ? "soon" : ""}`}>{tierOf(p.tier).name} · đến {formatDate(p.until)}</span>;
  return <span className={`ad-badge ${p.expired ? "expired" : ""}`}>{p.expired ? `Free · ${tierOf(sub.tier).name} đã hết hạn` : "Free"}</span>;
}

function PlanSheet({ group, sub, onClose, onSave }) {
  const cur = effectivePlan(sub);
  const [tier, setTier] = useState(cur.tier === "free" ? "plus" : cur.tier);
  const [custom, setCustom] = useState(cur.until || addDays(todayStr(), 29));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (plan, detail) => {
    if (!window.confirm(`${detail} cho nhóm "${group.name}"?`)) return;
    setBusy(true);
    try { await onSave(plan, note.trim() ? `${detail} – ${note.trim()}` : detail); onClose(); } catch { /* đã báo lỗi */ } finally { setBusy(false); }
  };
  const name = tierOf(tier).name;
  const grant = days => { const until = extendUntil(sub, tier, days); save({ tier, until }, `${name} +${days} ngày (đến ${formatDate(until)})`); };
  const [ic, kindName] = KIND[group.kind] || KIND.project;
  return (
    <Sheet title="Quản lý gói của nhóm" onClose={onClose} className="ad-theme">
      <div className="ad-sheet">
        <div className="ad-who"><span className="ad-kind">{ic}</span><span><b>{group.name}</b><small>{kindName} · {group.memberCount} thành viên · {group.ownerName || "—"}</small></span><PlanBadge sub={sub} /></div>
        <label className="ad-lbl">Gói</label>
        <div className="ad-seg ad-tiers">{["plus", "pro"].map(t => <button key={t} className={tier === t ? "on" : ""} onClick={() => setTier(t)}>{TIERS[t].name} · {TIERS[t].price.toLocaleString("vi-VN")}đ/tháng</button>)}</div>
        <label className="ad-lbl">Ghi chú (lý do, mã chuyển khoản…)</label>
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="VD: CK Vietcombank 139.000đ ngày 01/11" maxLength={160} />
        <label className="ad-lbl">Cấp hoặc gia hạn {name} {cur.tier === tier && <em>– cộng tiếp từ {formatDate(cur.until)}</em>}{cur.tier !== "free" && cur.tier !== tier && <em>– đổi từ {tierOf(cur.tier).name}, tính lại từ hôm nay</em>}</label>
        <div className="ad-grants">
          <button disabled={busy} onClick={() => grant(30)}>+ 30 ngày</button>
          <button disabled={busy} onClick={() => grant(120)}>+ 4 tháng</button>
          <button disabled={busy} onClick={() => grant(365)}>+ 1 năm</button>
        </div>
        <label className="ad-lbl">Hoặc đặt ngày hết hạn cụ thể</label>
        <div className="ad-row">
          <input type="date" value={custom} min={todayStr()} onChange={e => setCustom(e.target.value)} />
          <button className="ad-btn primary" disabled={busy || !custom} onClick={() => save({ tier, until: custom }, `${name} đến ${formatDate(custom)}`)}>Lưu</button>
        </div>
        {cur.tier !== "free" && <button className="ad-btn danger" disabled={busy} onClick={() => save({ tier: "free", until: null }, "Chuyển về Free")}>Chuyển nhóm về Free ngay</button>}
      </div>
    </Sheet>
  );
}

// ---------- Hệ thống email: chỉ trạng thái + kiểm tra gửi thư (việc nhắc thành viên thuộc về nhóm trưởng) ----------
const NEEDS = [
  ["FIREBASE_SERVICE_ACCOUNT", "Khoá dịch vụ Firebase", "để máy chủ đọc nhóm, việc và ghi lời nhắc"],
  ["GMAIL_USER", "Hộp thư Gmail gửi đi", "địa chỉ Gmail dùng để gửi email nhắc"],
  ["GMAIL_APP_PASSWORD", "Mật khẩu ứng dụng Gmail", "16 ký tự, tạo trong cài đặt bảo mật Google"]
];

function NudgeAdmin() {
  const { backend, notify, mode } = useApp();
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (mode !== "firebase") { setStatus({ demo: true }); return; }
    backend.callNudgeServer("status").then(setStatus).catch(() => setStatus({ unreachable: true }));
  }, [backend, mode]);
  const check = async () => {
    setBusy(true);
    try { const r = await backend.callNudgeServer("check"); notify(`Đã gửi thư kiểm tra tới ${r.to} – hệ thống email hoạt động.`, "success"); }
    catch (e) { notify(e.message, "error"); } finally { setBusy(false); }
  };
  if (!status) return <span className="ad-skel wide" />;
  const missing = new Set(status.missing || []);
  return (
    <div className="nd">
      <div className="nd-intro">
        <b>Hệ thống email nhắc việc</b>
        <span>Quản trị chỉ lo hệ thống chạy được. Việc nhắc thành viên do <b>nhóm trưởng</b> của từng nhóm điều khiển (nhóm → Cứu tiến độ → Nhắc qua email): bật/tắt gửi tự động 8:00, xem trước, gửi ngay. Mỗi người dùng tắt được email cho riêng mình trong Cài đặt tài khoản.</span>
      </div>
      {status.demo && <div className="ad-note">Chế độ demo không có máy chủ nhắc việc – mở trên onta-app.vercel.app để cấu hình.</div>}
      {status.unreachable && <div className="ad-error">Không gọi được máy chủ nhắc việc (/api/daily-nudges). Nếu đang chạy trên máy (localhost) thì bình thường – máy chủ chỉ chạy trên Vercel.</div>}
      {!status.demo && !status.unreachable && (
        <>
          <div className="nd-status">
            {NEEDS.map(([k, t, d]) => <div key={k} className={missing.has(k) ? "bad" : "ok"}><i>{missing.has(k) ? "✕" : "✓"}</i><span><b>{t}</b><small>{d}</small></span></div>)}
            <div className={status.ai ? "ok" : "opt"}><i>{status.ai ? "✓" : "○"}</i><span><b>AI viết lời nhắc (Claude)</b><small>{status.ai ? "Đang bật – mỗi lời nhắc viết theo hoàn cảnh từng người" : "Tuỳ chọn – chưa có thì dùng câu mẫu"}</small></span></div>
            <div className={status.cron ? "ok" : "bad"}><i>{status.cron ? "✓" : "✕"}</i><span><b>Lịch chạy mỗi sáng</b><small>{status.cron ? "Vercel gọi lúc 8:00 hằng ngày" : "Thiếu CRON_SECRET – chưa tự chạy được"}</small></span></div>
          </div>
          <details className="nd-guide" open={!status.configured}>
            <summary>Hướng dẫn cài đặt (làm một lần, khoảng 10 phút)</summary>
            <ol>
              <li><b>Khoá Firebase:</b> console.firebase.google.com → dự án uniplan-c759d → ⚙ Project settings → Service accounts → <i>Generate new private key</i> → tải file .json.</li>
              <li><b>Gmail:</b> dùng một Gmail riêng cho ONTA. Bật xác minh 2 bước (myaccount.google.com → Bảo mật), rồi vào <i>Mật khẩu ứng dụng</i> tạo mật khẩu tên “ONTA” → được 16 ký tự.</li>
              <li><b>Khoá AI (tuỳ chọn):</b> console.anthropic.com → API Keys → Create key.</li>
              <li><b>Dán vào Vercel:</b> vercel.com → dự án <i>uniplan</i> (ô có dòng onta-app.vercel.app – không phải onta-demo) → Settings → Environment Variables, thêm: <code>FIREBASE_SERVICE_ACCOUNT</code> (dán toàn bộ nội dung file .json), <code>GMAIL_USER</code>, <code>GMAIL_APP_PASSWORD</code>, <code>ANTHROPIC_API_KEY</code>, <code>CRON_SECRET</code> (gõ một chuỗi ngẫu nhiên bất kỳ, ví dụ 30 ký tự).</li>
              <li>Báo lại để deploy lại – quay về tab này, các dòng phía trên chuyển sang ✓.</li>
            </ol>
            <p>Không gửi các khoá này qua chat hay Zalo – chỉ dán trực tiếp vào Vercel.</p>
          </details>
          <div className="nd-actions">
            <button className="ad-btn ghost" disabled={!status.configured || busy} onClick={check}>{busy ? "Đang gửi…" : "🔧 Kiểm tra gửi thư (gửi 1 thư tới tôi)"}</button>
          </div>
        </>
      )}
    </div>
  );
}

// Chủ sở hữu chưa xác minh email: gửi link xác minh, bấm xong quay lại là vào được.
function OwnerVerify({ back }) {
  const { backend, user, notify } = useApp();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { await backend.sendVerifyEmail(); setSent(true); } catch (e) { notify(e?.message || "Không gửi được email.", "error"); } finally { setBusy(false); }
  };
  const check = async () => {
    setBusy(true);
    try { const u = await backend.refreshAuth(); if (!u?.emailVerified) notify("Email chưa được xác minh – hãy bấm link trong hộp thư rồi thử lại.", "error"); }
    catch (e) { notify(e?.message || "Không kiểm tra được.", "error"); } finally { setBusy(false); }
  };
  return (
    <div className="ad-app ad-denied">
      <Mark size={44} />
      <h1>Xác minh email để mở quyền quản trị</h1>
      <p><b>{user.email}</b> là tài khoản chủ sở hữu ONTA. Để chắc chắn đúng là bạn, hãy xác minh email một lần.</p>
      {sent ? <p className="ad-ok">Đã gửi link tới {user.email}. Mở Gmail (xem cả mục Thư rác), bấm link, rồi quay lại đây bấm “Tôi đã xác minh”.</p> : null}
      <div className="ad-row">
        <button className="ad-btn primary" disabled={busy} onClick={send}>{sent ? "Gửi lại email" : "Gửi email xác minh"}</button>
        <button className="ad-btn ghost" disabled={busy} onClick={check}>Tôi đã xác minh</button>
      </div>
      <button className="ad-btn ghost" onClick={back}>← Về ứng dụng</button>
    </div>
  );
}

export default function AdminPage() {
  const { backend, user, isAdmin, notify, mode, adminRole, adminGrants, actions } = useApp();
  const { query } = useRoute();
  const site = useSiteConfig();
  const want = TABS.includes(query.tab) ? query.tab : OLD[query.tab] || "overview";
  const tab = adminRole && !tabAllowed(want, adminRole, adminGrants) ? "overview" : want;
  const canRevenue = adminRole ? can(adminRole, "revenue", adminGrants) : false;
  const [presence, setPresence] = useState([]);
  const [stream, setStream] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [orders, setOrders] = useState(null);
  const [payments, setPayments] = useState(null);
  const [authCount, setAuthCount] = useState(null);
  const [authUsers, setAuthUsers] = useState(null);
  const [tick, setTick] = useState(0);
  const svc = useServiceHealth();
  const [errStates, setErrStates] = useState({});
  const [days, setDays] = useState(30);
  const [liveWin, setLiveWin] = useState(43200);
  const [customFrom, setCustomFrom] = useState("");
  const [compare, setCompare] = useState("prev");
  const [env, setEnv] = useState("prod");
  const [collapsed, setCollapsed] = useState(() => { try { return JSON.parse(localStorage.getItem("onta_admin_nav") || "{}"); } catch { return {}; } });
  const [mini, setMini] = useState(false);
  const [journey, setJourney] = useState(null);
  const [gEvents, setGEvents] = useState([]);
  const [seg, setSeg] = useState("real"); // Người dùng thực | Nội bộ & thử nghiệm | Tất cả – chỉ lọc khi xem, không xoá dữ liệu
  const [biz, setBiz] = useState(null);
  const [analytics, setAnalytics] = useState({});
  const [syncing, setSyncing] = useState(false);
  const [data, setData] = useState(null);
  const [users, setUsers] = useState(null);
  const [logs, setLogs] = useState(undefined);
  const [error, setError] = useState("");
  const [srcErr, setSrcErr] = useState({});
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState(null);
  const retention = Math.min(400, Math.max(30, Number(site.data?.retentionDays) || 180));

  const loadLogs = useCallback(() => backend.adminListLogs().then(setLogs, () => setLogs(null)), [backend]);
  const load = useCallback(async () => {
    setError("");
    try {
      const [g, u] = await Promise.all([backend.adminListGroups(), backend.adminListUsers()]);
      setData(g); setUsers(u);
      loadLogs(); // Audit Log: Support / Analyst không được cấp quyền → null ("không có quyền"), không làm hỏng cả trang
      const since = new Date(Date.now() - retention * 86400000).toISOString();
      // Không nuốt lỗi đọc: nếu đọc hỏng, Admin phải thấy "đọc lỗi" chứ không hiện như "chưa có ai dùng"
      setSrcErr(x => (x.presence ? { presence: x.presence } : {}));
      const fail = k => e => setSrcErr(s => ({ ...s, [k]: e?.code || e?.message || "lỗi không rõ" }));
      backend.adminListJourney?.(since).then(setJourney, e => { setJourney([]); fail("journey")(e); });
      backend.adminListEvents?.(new Date(Date.now() - 90 * 86400000).toISOString()).then(setGEvents, e => { setGEvents([]); fail("groupEvents")(e); });
      const cfg = (await (backend.adminGetAnalytics ? backend.adminGetAnalytics() : Promise.resolve({})).catch(() => ({}))) || {};
      setAnalytics(cfg);
      // Đồng bộ sự kiện nghiệp vụ nếu lần gần nhất đã hơn 10 phút (máy chủ dựng lại từ dữ liệu thật, không sinh trùng)
      const stale = !cfg.lastSync || Date.now() - Date.parse(cfg.lastSync.at) > 10 * 60000;
      if (stale && backend.adminBizSync && ["super", "ops"].includes(adminRole)) {
        try { const r = await backend.adminBizSync(); setAnalytics(a => ({ ...a, lastSync: r })); } catch (e) { setError(`Chưa đồng bộ được sự kiện nghiệp vụ: ${e?.message || "lỗi máy chủ"}`); }
      }
      backend.adminListBizEvents?.(new Date(Date.now() - 400 * 86400000).toISOString()).then(setBiz, e => { setBiz([]); fail("biz")(e); });
    } catch (e) { setError(e?.message || "Không tải được dữ liệu."); }
  }, [backend, retention, adminRole, loadLogs]);
  const resync = async () => {
    setSyncing(true);
    try { const r = await backend.adminBizSync(); setAnalytics(a => ({ ...a, lastSync: r })); setBiz(await backend.adminListBizEvents(new Date(Date.now() - 400 * 86400000).toISOString())); notify(`Đã đồng bộ: ${r.created} sự kiện mới, ${r.upgraded || 0} cập nhật người thực hiện, ${r.existing} đã có – không sinh trùng`, "success"); }
    catch (e) { notify(e?.message || "Không đồng bộ được", "error"); } finally { setSyncing(false); }
  };
  const saveAnalytics = async patch => { await backend.adminSetAnalytics(patch); setAnalytics(a => ({ ...a, ...patch })); };
  useEffect(() => { if (isAdmin && adminRole) load(); }, [isAdmin, adminRole, load]);
  const loadFeedback = useCallback(() => backend.adminListFeedback?.().then(setFeedback, () => setFeedback([])), [backend]);
  useEffect(() => {
    if (!isAdmin || !adminRole) return;
    loadFeedback();
    backend.adminGetErrorStates?.().then(setErrStates, () => setErrStates({}));
    backend.adminUserAction?.("list").then(r => { setAuthCount((r.users || []).length); setAuthUsers(r.users || []); }, () => { setAuthCount(null); setAuthUsers(null); });
    if (can(adminRole, "revenue", adminGrants)) { backend.adminListOrders?.().then(setOrders, () => setOrders([])); backend.adminListPayments?.().then(setPayments, () => setPayments([])); }
    try { if (!sessionStorage.getItem("onta_admin_login")) { sessionStorage.setItem("onta_admin_login", "1"); backend.adminLog?.(user, "admin_login", { id: user.id, label: user.email }, `Mở ONTA Admin (${ROLES[adminRole].name})`, { role: adminRole }).catch(() => {}); } } catch { /* bỏ qua */ }
  }, [isAdmin, adminRole, backend]); // eslint-disable-line react-hooks/exhaustive-deps
  // Live: phiên 6 giờ gần nhất + dòng sự kiện mới nhất, cập nhật theo thời gian thực; đồng hồ 15 giây để phiên tự hết hạn
  useEffect(() => {
    if (!isAdmin || !backend.adminWatchPresence) return undefined;
    const u1 = backend.adminWatchPresence(new Date(Date.now() - 24 * 3600000).toISOString(), rows => { setPresence(rows); setSrcErr(x => { if (!x.presence) return x; const { presence: _p, ...rest } = x; return rest; }); }, e => setSrcErr(x => ({ ...x, presence: e?.code || e?.message || "lỗi không rõ" })));
    const u2 = backend.adminWatchJourney?.(80, setStream);
    const t = setInterval(() => setTick(x => x + 1), 15000);
    return () => { u1?.(); u2?.(); clearInterval(t); };
  }, [isAdmin, backend]);
  // Cài đặt → Bảo mật: tự khoá Admin sau N phút không thao tác (đăng xuất, phải đăng nhập lại)
  useEffect(() => {
    const mins = Number(site.security?.adminIdleMinutes || 0);
    if (!isAdmin || !mins) return undefined;
    let last = Date.now();
    const bump = () => { last = Date.now(); };
    ["pointerdown", "keydown", "scroll"].forEach(e => window.addEventListener(e, bump, { passive: true }));
    const t = setInterval(() => { if (Date.now() - last > mins * 60000) { backend.adminLog?.(user, "admin_idle_lock", { id: user.id, label: user.email }, `Tự khoá Admin sau ${mins} phút không thao tác`).catch(() => {}); actions.signOut(); } }, 30000);
    return () => { ["pointerdown", "keydown", "scroll"].forEach(e => window.removeEventListener(e, bump)); clearInterval(t); };
  }, [isAdmin, site.security?.adminIdleMinutes]); // eslint-disable-line react-hooks/exhaustive-deps
  // Mặc định tập "Người dùng thực" theo Cài đặt → Dữ liệu
  useEffect(() => { if (site.loaded && site.data?.excludeInternalDefault === false) setSeg("all"); }, [site.loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const stats = useMemo(() => (data ? groupStats(data.groups, data.plans) : null), [data]);
  const k = q.trim().toLowerCase();
  const groups = useMemo(() => (data ? data.groups
    .filter(g => !k || `${g.name || ""} ${g.ownerName || ""}`.toLowerCase().includes(k))
    .filter(g => filter === "all" || effectivePlan(data.plans[g.bid]).tier === filter)
    .sort((a, b) => effectivePlan(data.plans[b.bid]).tier.localeCompare(effectivePlan(data.plans[a.bid]).tier) || (b.createdAt || "").localeCompare(a.createdAt || "")) : []), [data, k, filter]);

  const back = () => navigate(`/app/${getSpace()}`);
  if (isAdmin === null) return <div className="ad-app ad-denied"><Mark size={44} /></div>;
  if (!isAdmin && mode === "firebase" && isOwnerEmail(user.email)) return <OwnerVerify back={back} />;
  if (!isAdmin) {
    return (
      <div className="ad-app ad-denied">
        <Mark size={44} />
        <h1>Không có quyền truy cập</h1>
        <p>Trang này chỉ dành cho tài khoản quản trị ONTA.</p>
        <button className="ad-btn primary" onClick={back}>← Về ứng dụng</button>
      </div>
    );
  }

  const go = (t, extra = {}) => { setQ(""); navigate(`/admin?tab=${t}${extra.u ? `&u=${encodeURIComponent(extra.u)}` : ""}${extra.f ? `&f=${encodeURIComponent(extra.f)}` : ""}`, { replace: true }); window.scrollTo?.(0, 0); };
  // Mặc định không đếm hoạt động của admin (chủ sở hữu + người đang xem) để báo cáo chỉ phản ánh người dùng thật
  const adminIds = [...OWNER_UIDS, user.id];
  const segm = segmenter({ internalUsers: analytics.internalUsers, testGroups: analytics.testGroups, users: (users || []).map(u => ({ uid: u.id, email: u.email })), autoInternal: adminIds });
  const internalIds = [...segm.internal];
  // Đa môi trường: chỉ xem sự kiện của môi trường đang chọn (bản demo không ghi vào Firebase nên luôn là một môi trường)
  const envOk = mode === "demo" ? () => true : inEnv(env);
  const jEnv = (journey || []).filter(envOk);
  const ev = seg === "all" ? jEnv : seg === "internal" ? onlyUsers(jEnv, internalIds) : excludeUsers(jEnv, internalIds);
  const gEv = bySegment(gEvents, seg, e => segm.internal.has(e.uid) || segm.test.has(`project_${e.pid}`));
  const usersSeg = bySegment(users || [], seg, u => segm.internal.has(u.id));
  const bizSeg = bySegment(biz || [], seg, segm.isInternalEvent);
  const autoWhy = u => (OWNER_UIDS.includes(u.id) ? "chủ sở hữu" : u.id === user.id ? "admin đang đăng nhập" : /@uniplan-test\.dev$/i.test(u.email || "") ? "email thử nghiệm" : "");
  const keepSession = r => envOk(r) && (seg === "all" ? true : seg === "internal" ? Boolean(r.uid && segm.internal.has(r.uid)) : !(r.uid && segm.internal.has(r.uid)));
  const internalSids = new Set([...(journey || []), ...stream, ...presence].filter(e => e.uid && segm.internal.has(e.uid)).map(e => e.sid));
  const keepJourney = e => { if (!envOk(e)) return false; const internal = (e.uid && segm.internal.has(e.uid)) || internalSids.has(e.sid); return seg === "all" ? true : seg === "internal" ? internal : !internal; };
  const segInfo = seg === "real" ? `Người dùng thực · đã loại ${segm.internal.size} tài khoản nội bộ${segm.test.size ? ` và ${segm.test.size} nhóm thử nghiệm` : ""}` : seg === "internal" ? "Chỉ nội bộ & thử nghiệm" : "Tất cả dữ liệu (gồm nội bộ)";
  const groupsSeg = data ? bySegment(data.groups, seg, g => segm.test.has(g.bid)) : [];
  const errGroups = groupErrors(ev);
  const p1Errors = errGroups.filter(g => { const s = errorState(g, errStates); return s.priority === "P1" && !g.external && !g.userErr && isOpenIncident(s.status); }).length;
  const acts = data ? actionItems({ p1Errors, users: usersSeg, biz: bizSeg, journey: ev, sync: analytics.lastSync, feedback, payments: canRevenue ? payments : null, plansExpiring: stats?.expiring || 0, logs: logs || [], authCount: seg === "all" ? authCount : null, now: Date.now() }) : [];
  const loading = !data || !users || journey === null || biz === null;
  const dataStart = (journey || []).reduce((m, e) => (!m || e.at < m ? e.at : m), "") || null;
  const dq = data && !loading ? dataQuality({ journey: ev, biz: bizSeg, users: usersSeg, authCount: seg === "all" ? authCount : null, sync: analytics.lastSync, srcErr }) : [];
  const dqState = dq.some(c => c.status === "bad") ? ["bad", "Lỗi dữ liệu"] : dq.some(c => c.status === "warn") ? ["warn", "Cần đối soát"] : dq.length ? ["ok", "Đã xác minh"] : ["info", "Đang kiểm tra"];
  const setRange = d => { setCustomFrom(""); setDays(d); };
  const setCustom = v => { setCustomFrom(v); if (v) setDays(Math.max(1, Math.ceil((Date.now() - Date.parse(`${v}T00:00:00`)) / 86400000))); };
  const groupsTable = (
    <>
      <div className="ad-tools">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm theo tên nhóm hoặc trưởng nhóm…" />
        <div className="ad-seg">{[["all", "Tất cả"], ["pro", "Pro"], ["plus", "Plus"], ["free", "Free"]].map(([id, t]) => <button key={id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{t}</button>)}</div>
        <button className="ad-btn ghost" onClick={load}>↻ Làm mới</button>
      </div>
      <div className="ad-table-w">
        <table className="ad-table">
          <thead><tr><th>Nhóm / workspace</th><th>Loại</th><th>Thành viên</th><th>Gói</th><th /></tr></thead>
          <tbody>
            {groups.map(g => { const [ic, kn] = KIND[g.kind] || KIND.project; return (
              <tr key={g.bid}>
                <td><div className="ad-user"><span className="ad-kind">{ic}</span><span><b>{g.name || "(chưa đặt tên)"}</b><small>{g.ownerName ? `Trưởng nhóm / chủ: ${g.ownerName}` : "—"}</small></span></div></td>
                <td>{kn}</td><td>{g.memberCount}</td><td><PlanBadge sub={data.plans[g.bid]} /></td>
                <td className="ad-act">{canRevenue && <button className="ad-btn ghost" onClick={() => setEditing(g)}>Quản lý gói</button>}</td>
              </tr>
            ); })}
            {data && !groups.length && <tr><td colSpan={5} className="ad-empty">{data.groups.length ? "Không có nhóm khớp bộ lọc." : "Chưa có nhóm nào."}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
  const toggleGroup = g => { const n = { ...collapsed, [g]: !collapsed[g] }; setCollapsed(n); try { localStorage.setItem("onta_admin_nav", JSON.stringify(n)); } catch { /* bỏ qua */ } };
  const P = { users: usersSeg, journey: ev, biz: bizSeg, days, go };
  return (
    <div className={`cc-app ${mini ? "mini" : ""}`}>
      <aside className="cc-side">
        <div className="cc-brand"><span className="cc-shield"><Ic n="shieldok" size={22} /></span><div><b>ONTA Admin</b><small>Control Center</small></div><button className="cc-mini" onClick={() => setMini(!mini)} aria-label={mini ? "Mở rộng menu" : "Thu gọn menu"}>{mini ? "»" : "«"}</button></div>
        <nav>
          {MENU.map(([group, items], gi) => {
            const shown = items.filter(([id]) => tabAllowed(id, adminRole, adminGrants));
            const hasOn = shown.some(([id]) => id === tab);
            return shown.length ? (
              <div key={group} className={`cc-group ${collapsed[group] && !hasOn ? "closed" : ""}`}><button className="cc-group-h" onClick={() => toggleGroup(group)} aria-expanded={!collapsed[group]} title={group}><Ic n={GROUP_ICON[gi]} size={18} /><small>{group}</small><i><Ic n={collapsed[group] && !hasOn ? "chevronR" : "chevron"} size={14} /></i></button>
                {(!collapsed[group] || hasOn) && shown.map(([id, n, t]) => <button key={id} className={tab === id ? "on" : ""} onClick={() => go(id)} title={`${n} ${t}`}><i><Ic n={NAV_ICON[id]} size={16} /></i><span><b>{t}{id === "actions" && acts.length ? <u className={`cc-badge ${acts.some(a => a.level === "bad") ? "bad" : ""}`}>{acts.length}</u> : null}{id === "live" ? <u className="cc-badge live">{presence.filter(r => r.state !== "ended" && Date.now() - Date.parse(r.lastAt) <= 150000 && keepSession(r)).length}</u> : null}</b></span></button>)}
              </div>
            ) : null;
          })}
        </nav>
        <div className="cc-me"><small>{user.email} · {ROLES[adminRole]?.name}</small><button className="ad-btn ghost" onClick={back}>← Về ứng dụng</button></div>
      </aside>
      <main className="cc-main">
        <header className="cc-top">
          <div className="cc-q"><Ic n="search" size={16} />{data && users ? <GlobalSearch go={go} sources={{ users: adminRole === "analyst" ? usersSeg.map(x => ({ id: x.id })) : usersSeg, groups: data.groups, orders: orders || [], biz: biz || [], presence, journey: journey || [], logs: logs || [] }} /> : <span className="ad-skel" />}</div>
          <label className="cc-pill">Môi trường: {mode === "demo" ? <b>Demo</b> : <select value={env} onChange={e => setEnv(e.target.value)}>{ENVS.map(([k2, t]) => <option key={k2} value={k2}>{t}</option>)}</select>}</label>
          <label className="cc-pill">Đối tượng: <select value={seg} onChange={e => setSeg(e.target.value)}>{SEGMENTS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></label>
          {tab === "live" ? <span className="cc-range">{LIVE_WINDOWS.map(([m, t]) => <button key={m} className={liveWin === m ? "on" : ""} onClick={() => setLiveWin(m)}>{t}</button>)}</span> : <span className="cc-range">{RANGES.map(([d, t]) => <button key={d} className={days === d && !customFrom ? "on" : ""} onClick={() => setRange(d)}>{t}</button>)}<label className={customFrom ? "on" : ""} title="Tùy chọn: từ ngày"><Ic n="clock" size={14} /><input type="date" value={customFrom} max={todayStr()} onChange={e => setCustom(e.target.value)} aria-label="Tùy chọn từ ngày" /></label></span>}
          <div className="cc-top-r">
            <AdminBell acts={acts} feedback={feedback} go={go} />
            <a className="cc-help" href="#/tro-giup" target="_blank" rel="noreferrer" title="Trung tâm trợ giúp"><Ic n="help" size={20} /></a>
            <AdminProfile back={back} go={go} />
          </div>
        </header>
        {!["live", "actions"].includes(tab) && (
        <div className="cc-title">
          <div>{tab === "overview" ? <><h1>Trung tâm điều hành</h1><p>Tổng quan phân tích toàn nền tảng ONTA · {segInfo}</p></> : <p className="cc-crumb">{TITLE[tab]} · {segInfo}</p>}</div>
          <div className="cc-tools">
            <span className="cc-info"><Ic n="info" size={14} />KPI tính trong kỳ · Live dùng heartbeat hiện tại · Đồng bộ {analytics.lastSync ? formatDateTime(analytics.lastSync.at) : "chưa"} <button onClick={resync} disabled={syncing || !["super", "ops"].includes(adminRole)} title="Đồng bộ lại sự kiện nghiệp vụ">{syncing ? "…" : "↻"}</button></span>
            <label className="cc-pill sm">So sánh: <select value={compare} onChange={e => setCompare(e.target.value)}><option value="prev">Kỳ trước</option><option value="yoy">Cùng kỳ năm trước</option></select></label>
            <button className={`cc-dqb ${dqState[0]}`} onClick={() => go("data")}>Dữ liệu: {dqState[1]}</button>
            <button className="cc-pill sm btn" onClick={() => go("reports")}>Xuất báo cáo</button>
          </div>
        </div>
        )}
        {mode === "demo" && <div className="ad-note">Chế độ demo – dữ liệu nằm trên trình duyệt này.</div>}
        {error && <div className="ad-error">{error} <button className="ad-btn ghost" onClick={load}>Thử lại</button></div>}
        {Object.keys(srcErr).length > 0 && <div className="ad-error">Không đọc được dữ liệu – các số liệu liên quan đang thiếu, KHÔNG phải là không có người dùng: {Object.entries(srcErr).map(([k2, m]) => `${{ journey: "hành trình (truy cập, bấm, trang)", groupEvents: "sự kiện nhóm", biz: "sự kiện nghiệp vụ", presence: "phiên trực tuyến (Live Monitor)" }[k2]}: ${m}`).join(" · ")} <button className="ad-btn ghost" onClick={load}>Thử lại</button></div>}
        {loading && !error ? <div className="cc-loading"><span className="ad-skel wide" /><span className="ad-skel wide" /></div> : (
          <>
            {tab === "overview" && (
              <Dashboard todayMode={days === 1 && !customFrom} users={usersSeg} journey={ev} stream={stream} biz={bizSeg} groups={groupsSeg} plans={data.plans} groupEvents={gEv} presence={presence} keepSession={keepSession} keepJourney={keepJourney} tick={tick}
                feedback={feedback} orders={orders} payments={payments} logs={logs || []} sync={analytics.lastSync} authCount={seg === "all" ? authCount : null} svc={svc} days={days} segInfo={segInfo}
                onSync={resync} syncing={syncing} go={go} stats={stats} effectivePlan={effectivePlan} payEnabled={Boolean(isPaymentEnabled)} canRevenue={canRevenue} acts={acts} srcErr={srcErr} masked={adminRole === "analyst"}
                compare={compare} dataStart={dataStart} errGroups={errGroups} errStates={errStates} />
            )}
            {tab === "live" && <LiveMonitorV5 presence={presence} journey={(() => { const seen = new Set(); return [...stream, ...(journey || [])].filter(e => { const k2 = e.id || `${e.sid}|${e.at}|${e.e}`; if (seen.has(k2)) return false; seen.add(k2); return keepJourney(e); }); })()} keepSession={keepSession} users={users} go={go} win={liveWin} masked={adminRole === "analyst"} loadErr={srcErr.presence || ""} seg={seg} />}
            {tab === "actions" && <><ActionCenterV5 acts={acts} journey={ev} presence={presence.filter(keepSession)} feedback={feedback} logs={logs || []} payments={canRevenue ? payments : []} sync={analytics.lastSync} errGroups={errGroups} go={go} canEdit={["super", "ops", "support"].includes(adminRole)} /><div className="v4"><h2 className="cc-h2">Hiệu quả vận hành của đội Admin</h2><AdminOpsPanel errors={errGroups} states={errStates} feedback={feedback} go={go} /><ApprovalsPanel compact /></div></>}

            {tab === "users" && <UsersCenter users={usersSeg} groups={data.groups} plans={data.plans} events={ev} biz={bizSeg} presence={presence} feedback={feedback} logs={logs || []} internal={segm.internal} me={user} initial={query.u || ""} initialFilter={query.f || "all"} key={query.f || "all"} analytics={analytics} onSaveAnalytics={saveAnalytics} reloadLogs={loadLogs} />}
            {tab === "educators" && <AdminEducators backend={backend} me={user} />}
            {tab === "sessions" && <SessionsCenter journey={ev} presence={presence} users={usersSeg} keepSession={keepSession} go={go} days={days} masked={adminRole === "analyst"} authUsers={authUsers} />}
            {tab === "spaces" && <WorkspacesCenter groups={groupsSeg} biz={bizSeg} plans={data.plans} feedback={feedback} testGroups={segm.test} days={days} onPlan={setEditing} canPlan={canRevenue} />}
            {tab === "billing" && (
              <>
                <div className="cc-h"><div><h1>Gói đăng ký & thanh toán</h1><p>Ba loại dữ liệu tách riêng: Subscription (workspace đăng ký gói nào, kỳ hạn) · Entitlement (quyền dùng tính năng – 07.4) · Payment (giao dịch, đối soát). Plus 39.000đ/tháng hoặc 119.000đ/4 tháng, Pro 179.000đ/4 tháng (50 nhóm đầu 139.000đ) mỗi nhóm mỗi tháng.</p></div></div>
                <div className="ad-kpis">
                  {[["Tổng nhóm / workspace", stats?.total], ["Đang dùng Plus", stats?.plus], ["Đang dùng Pro", stats?.pro], ["Hết hạn trong ≤ 7 ngày", stats?.expiring]].map(([t, v], i) => (
                    <div key={t} className={i === 3 && v ? "warn" : ""}><small>{t}</small><b>{v ?? "—"}</b></div>
                  ))}
                </div>
                {canRevenue ? <PaymentsAdmin /> : <div className="ad-note">Vai trò Support xem tình trạng gói của nhóm; giao dịch và doanh thu cần quyền “Quản lý gói và thanh toán”.</div>}
                <h2 className="cc-h2">Subscription – gia hạn, nâng / hạ gói, huỷ (cấp tay)</h2>
                {groupsTable}
              </>
            )}
            {tab === "support" && <TicketsCenter users={users} errors={errGroups} groups={data.groups} reload={loadFeedback} />}

            {tab === "cms_pages" && <CmsCenter area="pages" key="pages" />}
            {tab === "cms_faq" && <CmsCenter area="faq" key="faq" />}
            {tab === "cms_notices" && <CmsCenter area="notices" key="notices" />}
            {tab === "media" && <MediaLibrary />}

            {tab === "growth" && <GrowthAnalytics {...P} />}
            {tab === "behavior" && <BehaviorSection events={ev} groupEvents={gEv} days={days} setDays={setRange} />}
            {tab === "journey" && <><div className="cc-h"><div><h1>Hành trình & phễu</h1><p>Mỗi người đã đi tới đâu, bao nhiêu người tới từng mốc và dừng lại ở đâu.</p></div></div><div className="v4"><UsageProgress users={usersSeg} journey={ev} biz={bizSeg} days={days} go={go} /></div><h2 className="cc-h2">Phễu chi tiết theo từng hành trình</h2><JourneySection events={ev} users={usersSeg} days={days} setDays={setRange} /></>}
            {tab === "features" && <><FeaturesSection journey={ev} biz={bizSeg} days={days} setDays={setRange} /><div className="v4"><EduQualityPanel journey={ev} biz={bizSeg} days={days} /></div></>}
            {tab === "retention" && <div className="v4"><ActivityHistory users={usersSeg} journey={ev} biz={bizSeg} go={go} masked={adminRole === "analyst"} showHistory={false} /></div>}
            {tab === "retention" && <RetentionSection users={usersSeg} journey={ev} biz={bizSeg} groups={groupsSeg} groupEvents={gEv} go={go} masked={adminRole === "analyst"} />}
            {tab === "ws_analytics" && <WorkspaceAnalytics groups={groupsSeg} biz={bizSeg} plans={data.plans} days={days} testGroups={segm.test} />}
            {tab === "reports" && <RevenueReports groups={data.groups} plans={data.plans} orders={orders} payments={payments} canRevenue={canRevenue} payEnabled={Boolean(isPaymentEnabled)} users={usersSeg} journey={ev} />}

            {tab === "monitor" && <MonitorSection events={ev} logs={logs || []} />}
            {tab === "errors" && <ErrorCenter groups={errGroups} states={errStates} journey={ev} canEdit={["super", "ops"].includes(adminRole)} onSave={async (id, v) => { try { await backend.adminSetErrorState(id, v); setErrStates(s => ({ ...s, [id]: v })); notify("Đã lưu", "success"); } catch (e) { notify(e.message, "error"); } }} />}
            {tab === "notify" && <NotifyCenter logs={logs || []} go={go}><h2 className="cc-h2">Hệ thống email nhắc việc</h2><NudgeAdmin /></NotifyCenter>}
            {tab === "releases" && <ReleasesSection stats={versionStats(ev, errGroups)} />}
            {tab === "resources" && <ResourcesCenter users={users} groups={data.groups} journey={journey || []} biz={biz || []} presence={presence} logs={logs || []} feedback={feedback} />}

            {tab === "roles" && <RolesCenter reload={loadLogs} />}
            {tab === "security" && <SecurityHub logs={logs || []} journey={ev} presence={presence.filter(keepSession)} go={go} />}
            {tab === "audit" && <AuditLog logs={logs === undefined ? [] : logs} reload={loadLogs} />}
            {tab === "data" && <><TrackingSelfTest /><DataCenter journey={ev} biz={bizSeg} users={usersSeg} authCount={seg === "all" ? authCount : null} sync={analytics.lastSync} history={analytics.history} presenceCount={presence.length} srcErr={srcErr} /><div className="v4"><DataGovernance feedback={feedback} reload={loadFeedback} journeyAll={journey || []} env={mode === "demo" ? "prod" : env} /></div></>}

            {SET_SECTION[tab] && (
              <SettingsCenter section={SET_SECTION[tab]} key={tab}>
                {tab === "set_ops" && <><h2 className="cc-h2">Phân loại nội bộ / thử nghiệm</h2><ClassifyCard users={users} groups={data.groups} cfg={analytics} auto={autoWhy} onSave={saveAnalytics} /><PurgeCard /></>}
              </SettingsCenter>
            )}
          </>
        )}
      </main>

      {editing && (
        <PlanSheet group={editing} sub={data.plans[editing.bid]} onClose={() => setEditing(null)}
          onSave={async (plan, detail) => {
            try { await backend.adminSetGroupPlan(user, editing, plan, detail); notify("Đã cập nhật gói của nhóm", "success"); await load(); }
            catch (e) { notify(e?.message || "Không cập nhật được.", "error"); throw e; }
          }} />
      )}
    </div>
  );
}
