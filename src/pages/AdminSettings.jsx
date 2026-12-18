// ONTA Admin V5.0 – 07 · CÀI ĐẶT HỆ THỐNG. Danh mục → Biểu mẫu → Kiểm tra → Lưu → Audit.
// Lưu ở config/app (công khai đọc – không chứa bí mật). Mỗi lần lưu: kiểm tra dữ liệu, bắt buộc ghi lý do, Audit Log ghi giá trị trước → sau.
// Khoá bí mật (service account, mật khẩu Gmail, API key) chỉ ở biến môi trường Vercel – giao diện chỉ hiện đã / chưa cấu hình.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { formatDateTime } from "../lib/date.js";
import { downloadFile } from "../lib/utils.js";
import { SETTINGS_SECTIONS, SETTINGS_DEFAULTS, FLAGS, FLAG_SCOPES, withDefaults, validateSettings, changesOf, sitemapXml, fmtDate } from "../lib/siteConfig.js";
import { TIERS, formatVnd, publicFeatures, STATUS_LABEL } from "../lib/plans.js";
import { isPaymentEnabled, isFirebaseEnabled } from "../services/config.js";
import { useServiceHealth } from "./AdminV4.jsx";
import { MediaPick } from "./AdminCMS.jsx";
import { requestApproval } from "./AdminV5.jsx";

const GROUP_NAME = { brand: "Thông tin chung & giao diện thương hiệu", seo: "SEO", locale: "Ngôn ngữ, múi giờ, định dạng ngày", signup: "Đăng ký", auth: "Xác thực & phiên", notify: "Thông báo", maintenance: "Bảo trì", data: "Dữ liệu", security: "Bảo mật", flags: "Feature Flags" };
// Nhóm nhạy cảm: Operations không đổi được (Firestore Rules) và cần phê duyệt
const SENSITIVE = ["security", "data"];

function F({ label, hint, children }) { return <label className="cms-f"><span>{label}{hint && <small>{hint}</small>}</span>{children}</label>; }
function Chk({ v, on, children }) { return <label className="cc-check"><input type="checkbox" checked={Boolean(v)} onChange={e => on(e.target.checked)} /> {children}</label>; }

function GroupForm({ g, v, set }) {
  const up = patch => set({ ...v, ...patch });
  const T = (k, max = 120, ph = "") => <input className="cc-input" value={v[k] ?? ""} maxLength={max} placeholder={ph} onChange={e => up({ [k]: e.target.value })} />;
  if (g === "brand") return (<>
    <div className="cc-grid2"><F label="Tên nền tảng">{T("name", 40)}</F><F label="Khẩu hiệu (chân trang)">{T("tagline", 120)}</F></div>
    <div className="cc-grid2"><F label="Logo"><MediaPick value={v.logoUrl} onChange={x => up({ logoUrl: x })} /></F><F label="Favicon"><MediaPick value={v.faviconUrl} onChange={x => up({ faviconUrl: x })} /></F></div>
    <div className="cc-grid3"><F label="Email hỗ trợ">{T("supportEmail", 120, "hotro@…")}</F><F label="Hotline">{T("hotline", 20)}</F><F label="Địa chỉ">{T("address", 160)}</F></div>
    <div className="cc-grid2"><F label="Facebook">{T("facebook", 200, "https://facebook.com/…")}</F><F label="Zalo">{T("zalo", 200, "https://zalo.me/…")}</F></div>
    <div className="cc-grid2"><F label="Màu thương hiệu" hint="Nút chính, thanh trình duyệt trên điện thoại"><span className="set-color"><input type="color" value={v.color || "#0f766e"} onChange={e => up({ color: e.target.value })} />{T("color", 7, "#0f766e")}{v.color && <button type="button" className="ad-btn ghost sm" onClick={() => up({ color: "" })}>Mặc định</button>}</span></F><F label="Chân trang (bản quyền)">{T("footer", 160)}</F></div>
    <F label="Banner trang chủ" hint="Một dòng nổi bật trên đầu trang chủ – để trống để ẩn">{T("bannerText", 160)}</F>
  </>);
  if (g === "seo") return (<>
    <F label={`Meta title chung (${(v.title || "").length}/70)`}>{T("title", 90)}</F>
    <F label={`Meta description chung (${(v.description || "").length}/170)`}><textarea className="cc-input" rows={2} maxLength={220} value={v.description || ""} onChange={e => up({ description: e.target.value })} /></F>
    <F label="Ảnh Open Graph chung"><MediaPick value={v.ogImage} onChange={x => up({ ogImage: x })} /></F>
    <div className="cc-actions"><button type="button" className="ad-btn ghost" onClick={() => downloadFile("sitemap.xml", sitemapXml(location.origin), "application/xml")}>⬇ Tải sitemap.xml</button><small className="cc-sub">Meta riêng cho từng trang: 03.1 → SEO Content.</small></div>
  </>);
  if (g === "locale") return (<>
    <div className="cc-grid3">
      <F label="Ngôn ngữ"><select value={v.lang} onChange={e => up({ lang: e.target.value })}><option value="vi">Tiếng Việt</option></select></F>
      <F label="Múi giờ"><select value={v.tz} onChange={e => up({ tz: e.target.value })}><option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh (GMT+7)</option></select></F>
      <F label="Định dạng ngày" hint={`Ví dụ hôm nay: ${fmtDate(new Date(), v.dateFormat)}`}><select value={v.dateFormat} onChange={e => up({ dateFormat: e.target.value })}><option value="dd/mm/yyyy">dd/mm/yyyy</option><option value="d/m/yyyy">d/m/yyyy</option><option value="yyyy-mm-dd">yyyy-mm-dd</option></select></F>
    </div>
    <p className="cc-note">ONTA hiện chỉ có giao diện tiếng Việt và tính hạn theo giờ Việt Nam – hai mục này hiển thị để rõ cấu hình, chưa có lựa chọn khác.</p>
  </>);
  if (g === "signup") return (<>
    <Chk v={v.open} on={x => up({ open: x })}>Cho phép tạo tài khoản mới</Chk>
    <p className="cc-note">Không gian nhận người mới (người đã có tài khoản vẫn dùng bình thường):</p>
    <div className="cc-actions"><Chk v={v.education} on={x => up({ education: x })}>Education</Chk><Chk v={v.work} on={x => up({ work: x })}>Work</Chk><Chk v={v.family} on={x => up({ family: x })}>Family</Chk></div>
    <F label="Phương thức đăng nhập được hỗ trợ"><span className="cc-row"><span>Email & mật khẩu (Firebase Authentication)</span><b className="cc-sev ok">Đang dùng</b></span><span className="cc-row"><span>Google / Facebook</span><b className="cc-sev info">Chưa triển khai</b></span></F>
  </>);
  if (g === "auth") return (<>
    <Chk v={v.sendVerify} on={x => up({ sendVerify: x })}>Gửi email xác minh ngay khi đăng ký</Chk>
    <F label="Chính sách phiên: tự đăng xuất khi không dùng (ngày)" hint="0 = tắt. Áp dụng trên từng trình duyệt."><input className="cc-input sm" type="number" min={0} max={365} value={v.idleDays ?? 0} onChange={e => up({ idleDays: Number(e.target.value) || 0 })} /></F>
  </>);
  if (g === "notify") return (<>
    <Chk v={v.email} on={x => up({ email: x })}>Gửi email nhắc việc tự động (8:00 hằng ngày)</Chk>
    <Chk v={v.push !== false} on={x => up({ push: x })}>Gửi thông báo đẩy tới điện thoại / máy tính (người dùng tự bật trong Cài đặt › Thông báo)</Chk>
    <Chk v={v.zalo !== false} on={x => up({ zalo: x })}>Cho người dùng kết nối Zalo (Zalo Bot – token đặt ở biến môi trường ZALO_BOT_TOKEN trên Vercel)</Chk>
    <div className="cc-grid2"><F label="Tên bot Zalo" hint="Đúng tên hiển thị đã đặt trong Zalo Bot Creator – người dùng tìm bot bằng tên này.">{T("zaloBot", 60, "Bot ONTA Nhắc Việc")}</F><F label="Link mở chat với bot (không bắt buộc)" hint="Nếu có link / QR chia sẻ bot, dán link vào đây – người dùng bấm là mở Zalo.">{T("zaloLink", 300, "https://zalo.me/…")}</F></div>
    <Chk v={v.banner} on={x => up({ banner: x })}>Hiện thông báo trên website (thông báo đã xuất bản trong CMS)</Chk>
    <p className="cc-note">Tắt email ở đây: lịch 8:00 không gửi thư nào (vẫn ghi nhật ký). Mẫu nội dung email nằm trong mã máy chủ (api/daily-nudges.js); nhóm trưởng xem trước được trong nhóm.</p>
  </>);
  if (g === "maintenance") return (<>
    <Chk v={v.on} on={x => up({ on: x })}>Bật thông báo bảo trì trên mọi trang</Chk>
    <F label="Nội dung thông báo">{T("message", 200, "VD: ONTA bảo trì 22:00–23:00 tối nay")}</F>
    <div className="cc-grid2"><F label="Dự kiến xong lúc" hint="Hết giờ này dải thông báo tự ẩn"><input type="datetime-local" className="cc-input" value={v.until ? v.until.slice(0, 16) : ""} onChange={e => up({ until: e.target.value ? new Date(e.target.value).toISOString() : "" })} /></F>
      <F label="Giới hạn truy cập"><Chk v={v.blockSignup} on={x => up({ blockSignup: x })}>Tạm ngừng đăng ký tài khoản mới khi bảo trì</Chk></F></div>
  </>);
  if (g === "data") return (<>
    <Chk v={v.tracking} on={x => up({ tracking: x })}>Ghi nhận hành vi người dùng (trang, nút, heartbeat Live) – tắt thì chỉ còn ghi lỗi kỹ thuật</Chk>
    <F label="Thời hạn dữ liệu Admin đọc để phân tích (ngày)" hint="30–400"><input className="cc-input sm" type="number" min={30} max={400} value={v.retentionDays} onChange={e => up({ retentionDays: Number(e.target.value) || 0 })} /></F>
    <Chk v={v.excludeInternalDefault} on={x => up({ excludeInternalDefault: x })}>Mặc định loại tài khoản nội bộ / thử nghiệm khỏi số liệu (bộ lọc “Người dùng thực”)</Chk>
    <p className="cc-note">Danh sách tài khoản nội bộ và nhóm thử nghiệm: 07.5 → Phân loại nội bộ / thử nghiệm.</p>
  </>);
  if (g === "security") return (<>
    <F label="Tự khoá trang Admin khi không thao tác (phút)" hint="0 = tắt, 5–480"><input className="cc-input sm" type="number" min={0} max={480} value={v.adminIdleMinutes ?? 0} onChange={e => up({ adminIdleMinutes: Number(e.target.value) || 0 })} /></F>
    <div className="ad-table-w"><table className="ad-table"><tbody>
      {[["Quyền Admin kiểm tra ở đâu", "Firestore Rules + máy chủ (Admin SDK) – không chỉ ẩn nút"], ["Cấp / gỡ Super Admin", "Chỉ chủ sở hữu ONTA, gõ lại email xác nhận, có phê duyệt"], ["Nhật ký kiểm toán", "Chỉ thêm, không sửa / xoá"], ["Chủ sở hữu", "Phải xác minh email mới vào Admin"]].map(([k, x]) => <tr key={k}><td>{k}</td><td>{x}</td></tr>)}
    </tbody></table></div>
  </>);
  if (g === "flags") return (
    <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Tính năng</th><th>Ảnh hưởng tới</th><th>Phát hành</th><th>%</th></tr></thead>
      <tbody>{FLAGS.map(f => { const cur = v[f.id] || { scope: "all" }; const setF = patch => set({ ...v, [f.id]: { ...cur, ...patch } }); return (
        <tr key={f.id}><td><b>{f.name}</b><small className="cc-sub"><code>{f.id}</code></small></td><td>{f.where}</td>
          <td><select value={cur.scope} onChange={e => setF({ scope: e.target.value, pct: e.target.value === "percent" ? cur.pct || 10 : 0 })}>{FLAG_SCOPES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></td>
          <td>{cur.scope === "percent" ? <input className="cc-input sm" type="number" min={1} max={99} value={cur.pct || 10} onChange={e => setF({ pct: Number(e.target.value) })} /> : "—"}</td></tr>
      ); })}</tbody></table></div>
  );
  return null;
}

/** Tình trạng tích hợp – chỉ "đã / chưa cấu hình", không bao giờ hiện giá trị bí mật. */
function Integrations() {
  const svc = useServiceHealth();
  const H = { ok: ["ok", "Đã cấu hình"], warn: ["warn", "Chưa cấu hình đủ"], bad: ["bad", "Không phản hồi"] };
  const rows = [
    ["Firebase (Auth, Firestore)", isFirebaseEnabled ? "ok" : "warn", "VITE_FIREBASE_* trên Vercel"],
    ["Analytics nội bộ (journey, presence, bizEvents)", isFirebaseEnabled ? "ok" : "warn", "Ghi vào Firestore của ONTA, không gửi bên thứ ba"],
    ["Quản lý tài khoản (Admin SDK)", svc.users, "FIREBASE_SERVICE_ACCOUNT"],
    ["Email (Gmail)", svc.mail, "GMAIL_USER, GMAIL_APP_PASSWORD"],
    ["Thanh toán (SePay webhook)", svc.pay, "SEPAY_API_KEY, VITE_PAY_BANK, VITE_PAY_ACC"],
    ["Hiển thị nút thanh toán", isPaymentEnabled ? "ok" : "warn", "VITE_PAY_BANK, VITE_PAY_ACC"]
  ];
  return (
    <section className="cc-card"><h3>Tích hợp</h3>
      <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Tích hợp</th><th>Trạng thái</th><th>Biến môi trường (chỉ tên)</th></tr></thead>
        <tbody>{rows.map(([n, st, env]) => <tr key={n}><td>{n}</td><td><span className={`cc-sev ${(H[st] || ["info"])[0]}`}>{(H[st] || ["", "Đang kiểm tra…"])[1]}</span></td><td><code>{env}</code></td></tr>)}</tbody></table></div>
      <p className="v4-foot">Khoá bí mật chỉ nhập trong Vercel → Settings → Environment Variables. Admin không hiển thị và không lưu giá trị của chúng.</p>
    </section>
  );
}

/** Gói dịch vụ: giá thu tiền và quyền của từng gói (đặt trong mã + hệ thống thanh toán – không sửa ở đây). */
function PlansInfo() {
  const feats = publicFeatures();
  return (
    <section className="cc-card"><h3>Dịch vụ: Free, Plus, Pro – giới hạn và quyền sử dụng</h3>
      <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Gói</th><th>Giá thu tiền</th><th>Tính theo</th><th>Số tính năng trả phí</th></tr></thead>
        <tbody>{["free", "plus", "pro"].map(t => <tr key={t}><td><b>{TIERS[t].name}</b></td><td>{TIERS[t].price ? `${formatVnd(TIERS[t].price)}${TIERS[t].per}` : "0đ"}</td><td>{t === "plus" ? "Mỗi người (Education) · mỗi workspace (Work)" : t === "pro" ? "Mỗi nhóm / workspace" : "—"}</td><td>{feats.filter(f => f.tier === t).length}</td></tr>)}</tbody></table></div>
      <details><summary>Quyền sử dụng chi tiết ({feats.length} tính năng)</summary>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Tính năng</th><th>Gói tối thiểu</th><th>Trạng thái</th></tr></thead><tbody>{feats.map(f => <tr key={f.id}><td>{f.name || f.title || f.id}</td><td>{TIERS[f.tier].name}</td><td>{STATUS_LABEL[f.status] || f.status}</td></tr>)}</tbody></table></div>
      </details>
      <p className="v4-foot">Giá thu tiền và quyền gói (entitlement) do máy chủ / Firestore Rules kiểm tra. Sửa mô tả trên trang Bảng giá (03.1) không đổi những giá trị này; đổi giá thu tiền cần sửa hệ thống thanh toán và có phê duyệt riêng.</p>
    </section>
  );
}

export function SettingsCenter({ section, children }) {
  const { backend, user, notify, adminRole, isAdmin } = useApp();
  const meta = SETTINGS_SECTIONS.find(s => s.id === section) || SETTINGS_SECTIONS[0];
  const [raw, setRaw] = useState(null);
  const [form, setForm] = useState({});
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState([]);
  useEffect(() => backend.watchAppConfig?.(c => setRaw(c || {})), [backend]);
  const cfg = useMemo(() => withDefaults(raw || {}), [raw]);
  useEffect(() => { if (raw) setForm(Object.fromEntries(meta.groups.map(g => [g, structuredClone(cfg[g] ?? SETTINGS_DEFAULTS[g])]))); }, [raw, section]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { backend.adminListLogs?.().then(l => setLogs(l.filter(x => x.action === "config")), () => setLogs([])); }, [backend, raw]);
  const canWrite = adminRole === "super" || adminRole === "ops";
  const issues = meta.groups.flatMap(g => validateSettings(g, form[g]).map(x => `${GROUP_NAME[g]}: ${x}`));
  const changes = meta.groups.flatMap(g => changesOf(cfg[g], form[g], g));
  const sens = changes.some(c => SENSITIVE.includes(c.path.split(".")[0]));
  const save = async () => {
    if (issues.length) { notify("Còn lỗi – xem mục Kiểm tra", "error"); return; }
    if (!changes.length) { notify("Không có thay đổi", "info"); return; }
    if (!reason.trim()) { notify("Ghi lý do thay đổi (bắt buộc cho Audit Log)", "error"); return; }
    const patch = Object.fromEntries(meta.groups.filter(g => changes.some(c => c.path.split(".")[0] === g)).map(g => [g, form[g]]));
    // Bảo mật / dữ liệu: Operations bị chặn ở Rules; Super Admin phải qua quy trình phê duyệt
    if (sens) {
      if (adminRole !== "super") { notify("Cấu hình bảo mật / dữ liệu chỉ Super Admin thay đổi", "error"); return; }
      setBusy(true);
      try { await requestApproval(backend, user, { kind: "security", title: `Đổi cấu hình: ${changes.map(c => c.path).join(", ")}`, payload: { patch, changes }, reason: reason.trim() }); setReason(""); notify("Đã tạo yêu cầu phê duyệt – mở 06.1 Phân quyền Admin → Phê duyệt để thực hiện", "success"); }
      catch (e) { notify(e.message, "error"); } finally { setBusy(false); }
      return;
    }
    if (!window.confirm(`Lưu ${changes.length} thay đổi? Áp dụng ngay cho mọi người dùng.`)) return;
    setBusy(true);
    try { await backend.adminSetAppConfig(user, patch, `${meta.name}: ${changes.map(c => c.path).join(", ")}`, { reason: reason.trim(), changes, role: adminRole, target: `config/app#${section}` }); setReason(""); notify("Đã lưu – áp dụng ngay, đã ghi Audit Log", "success"); }
    catch (e) { notify(e.message, "error"); } finally { setBusy(false); }
  };
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>{meta.name}</h1><p>Danh mục → Biểu mẫu → Kiểm tra → Lưu → Audit. Thay đổi áp dụng ngay cho website, được kiểm tra quyền ở máy chủ (Firestore Rules) và ghi Audit Log kèm lý do.</p></div></div>
      {!canWrite && <div className="ad-note">Vai trò của bạn chỉ xem cấu hình.</div>}
      {!raw ? <span className="ad-skel wide" /> : (
        <fieldset disabled={!canWrite || busy} className="cms-fs">
          {meta.groups.map(g => <section key={g} className="cc-card"><h3>{GROUP_NAME[g]}{SENSITIVE.includes(g) && <span className="cc-sev warn"> Cần Super Admin + phê duyệt</span>}</h3><GroupForm g={g} v={form[g] || {}} set={x => setForm(f => ({ ...f, [g]: x }))} /></section>)}
          <section className="cc-card set-save">
            <h3>Kiểm tra</h3>
            {issues.length ? <ul className="cc-err">{issues.map(x => <li key={x}>{x}</li>)}</ul> : <p className="cc-ok">Dữ liệu hợp lệ.</p>}
            {changes.length > 0 ? <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Mục</th><th>Trước</th><th>Sau</th></tr></thead><tbody>{changes.map(c => <tr key={c.path}><td><code>{c.path}</code></td><td>{c.from}</td><td><b>{c.to}</b></td></tr>)}</tbody></table></div> : <p className="cc-note">Chưa có thay đổi.</p>}
            <input className="cc-input" value={reason} maxLength={300} onChange={e => setReason(e.target.value)} placeholder="Lý do thay đổi (bắt buộc – ghi vào Audit Log)" />
            <div className="cc-actions"><button className="ad-btn primary" onClick={save} disabled={!changes.length}>{sens ? "Gửi yêu cầu phê duyệt" : "Lưu cấu hình"}</button><button className="ad-btn ghost" disabled={!changes.length} onClick={() => setForm(Object.fromEntries(meta.groups.map(g => [g, structuredClone(cfg[g])])))}>Huỷ thay đổi</button>{raw.updatedAt && <small className="cc-sub">Lưu lần cuối {formatDateTime(raw.updatedAt)}</small>}</div>
          </section>
        </fieldset>
      )}
      {section === "auth" && <Integrations />}
      {section === "plans" && <PlansInfo />}
      {children}
      <section className="cc-card"><h3>Audit – ai đổi cấu hình, đổi gì, lúc nào, vì sao</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Lúc</th><th>Admin</th><th>Thay đổi</th><th>Lý do</th><th>Mã truy vết</th></tr></thead>
          <tbody>{logs.slice(0, 30).map(l => <tr key={l.id}><td>{formatDateTime(l.at)}</td><td>{l.adminEmail}</td><td>{(l.changes || []).length ? (l.changes || []).map(c => <div key={c.path}><code>{c.path}</code>: {c.from} → <b>{c.to}</b></div>) : l.detail}</td><td>{l.reason || "—"}</td><td><code>{l.traceId || "—"}</code></td></tr>)}
            {!logs.length && <tr><td colSpan={5} className="ad-empty">Chưa có thay đổi cấu hình nào được ghi (hoặc vai trò của bạn không xem được Audit Log).</td></tr>}</tbody></table></div>
      </section>
    </div>
  );
}
