// Thanh toán qua SePay (chuyển khoản VietQR). Hàm thuần dùng chung cho web và webhook máy chủ.
// Luồng: nhóm trưởng tạo đơn (mã ONTAxxxxxxxx) → chuyển khoản đúng số tiền, nội dung = mã → SePay gọi webhook
// → máy chủ khớp mã + số tiền → kích hoạt / gia hạn gói. Plus (Education) bật cho CÁ NHÂN người mua (order.kind "user"),
// Pro bật cho NHÓM (mọi thành viên dùng chung).
import { billingKind } from "./plans.js";

// Bảng giá 18/12/2026 (đã gồm VAT 10%): Plus 39.000đ/tháng hoặc 119.000đ/4 tháng (cá nhân);
// Pro 179.000đ/nhóm/4 tháng – ưu đãi 139.000đ cho 50 nhóm đầu (PRO_EARLY: tắt khi đủ 50 nhóm).
export const PRO_EARLY = true;
export const PRO_LIST = 179000, PRO_EARLY_PRICE = 139000;
export const PRICES = { plus: 39000, pro: PRO_EARLY ? PRO_EARLY_PRICE : PRO_LIST };
export const PACKS = { plus: { 1: 39000, 4: 119000 }, pro: { 4: PRICES.pro } };
export const monthOptions = tier => Object.keys(PACKS[tier] || {}).map(Number);
export const MONTH_OPTIONS = monthOptions("plus");
// Đơn tạo theo bảng giá cũ (Plus 29.000đ, Pro 79.000đ/tháng; 1/3/6 tháng) vẫn được nhận khi chuyển khoản sau.
const LEGACY = { plus: 29000, pro: 79000 };
const legacyOk = (tier, months, amount) => [1, 3, 6].includes(months) && LEGACY[tier] && amount === LEGACY[tier] * months;
export const CODE_PREFIX = "ONTA";
const DAY = 86400000;
const dayNum = d => Math.round(new Date(`${d}T00:00:00Z`).getTime() / DAY);

/** Nhắc gia hạn: còn ≤ 3 ngày ("soon") hoặc đã hết hạn trong 7 ngày qua ("expired"). today dạng YYYY-MM-DD (giờ VN). */
export function renewState(sub, today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)) {
  if (!sub || (sub.tier !== "plus" && sub.tier !== "pro") || !sub.until) return null;
  const left = dayNum(sub.until) - dayNum(today);
  if (left >= 0 && left <= 3) return { kind: "soon", left };
  if (left < 0 && left >= -7) return { kind: "expired", left };
  return null;
}

/** Mã thanh toán: ONTA + 8 ký tự chữ hoa/số (SePay cấu hình: tiền tố ONTA, 6–8 ký tự, "Số và chữ"). */
export function newPaymentCode(rand = Math.random) {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return CODE_PREFIX + Array.from({ length: 8 }, () => A[Math.floor(rand() * A.length)]).join("");
}
export const amountOf = (tier, months) => PACKS[tier]?.[months] || 0;

/**
 * Mọi mã có thể có trong giao dịch, theo thứ tự ưu tiên. Không tin hẳn vào trường `code` SePay tự tách
 * (cấu hình độ dài sai thì SePay cắt cụt mã), ngân hàng cũng hay chèn dấu cách / gạch ngang vào nội dung.
 */
export function codesFromTx(tx = {}) {
  const out = [];
  const add = c => { if (c && !out.includes(c)) out.push(c); };
  const sepay = tx.code ? String(tx.code).toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
  if (new RegExp(`^${CODE_PREFIX}[A-Z0-9]{8}$`).test(sepay)) add(sepay);
  const texts = [tx.content, tx.description].map(x => String(x || "").toUpperCase());
  for (const s of texts) for (const m of s.matchAll(new RegExp(`(?<![A-Z0-9])${CODE_PREFIX}[A-Z0-9]{8}(?![A-Z0-9])`, "g"))) add(m[0]); // mã đứng riêng, đủ 8 ký tự
  for (const s of texts) for (const m of s.replace(/[^A-Z0-9]/g, "").matchAll(new RegExp(`${CODE_PREFIX}[A-Z0-9]{8}`, "g"))) add(m[0]); // "ONTA NLXK-SGMV" → "ONTANLXKSGMV"
  for (const s of texts) for (const m of s.matchAll(new RegExp(`${CODE_PREFIX}[A-Z0-9]{6,8}`, "g"))) add(m[0]);
  add(sepay);
  return out;
}

/** Mã thanh toán chính của giao dịch (mã đầu tiên tìm được). */
export function codeFromTx(tx) {
  return codesFromTx(tx)[0] || "";
}

/** Nội dung giao dịch có chứa mã đơn không (bỏ dấu cách, gạch ngang, chữ thường). */
export function txHasCode(tx, code) {
  const c = String(code || "").toUpperCase();
  if (!c) return false;
  return codesFromTx(tx).includes(c) || [tx.content, tx.description, tx.code].some(x => String(x || "").toUpperCase().replace(/[^A-Z0-9]/g, "").includes(c));
}

const isoDay = ms => new Date(ms + 7 * 3600000).toISOString().slice(0, 10); // ngày theo giờ Việt Nam
/** Hạn mới: còn hiệu lực thì cộng tiếp từ hạn cũ, hết hạn thì tính từ hôm nay. Mỗi tháng = 30 ngày. */
export function extendUntil(current, months, now = Date.now()) {
  const curMs = current?.untilMs || 0;
  const base = curMs > now ? curMs : now;
  const ms = base + months * 30 * DAY;
  return { until: isoDay(ms), untilMs: new Date(`${isoDay(ms)}T23:59:59+07:00`).getTime() };
}

/**
 * Quyết định xử lý một giao dịch SePay với đơn tương ứng. Trả về { action, reason, billing?, order? }.
 * action: "ignore" (tiền ra / không có mã) · "unmatched" (không có đơn) · "duplicate" (đơn đã thanh toán)
 *         "underpaid" (thiếu tiền – không kích hoạt) · "activate" (kích hoạt / gia hạn gói)
 */
export function decidePayment({ tx, order, current, now = Date.now() }) {
  if (tx.transferType !== "in") return { action: "ignore", reason: "Giao dịch tiền ra" };
  const code = order?.code && txHasCode(tx, order.code) ? order.code : codeFromTx(tx);
  if (!code) return { action: "ignore", reason: "Không có mã thanh toán ONTA" };
  if (!order) return { action: "unmatched", reason: `Không tìm thấy đơn ${code}`, code };
  if (order.status === "paid") return { action: "duplicate", reason: "Đơn đã được thanh toán trước đó", code };
  if (order.kind === "user" && order.tier !== "plus") return { action: "underpaid", reason: "Gói cá nhân chỉ có Plus", code };
  const need = legacyOk(order.tier, order.months, order.amount) ? order.amount : amountOf(order.tier, order.months);
  if (!need || order.amount !== need) return { action: "underpaid", reason: "Đơn có số tiền không hợp lệ", code };
  if (Number(tx.transferAmount) < need) return { action: "underpaid", reason: `Chuyển ${tx.transferAmount}đ, cần ${need}đ`, code };
  // Đang dùng Pro mà mua Plus: giữ Pro tới hết hạn cũ rồi cộng thời gian theo gói cao hơn – đơn giản: gói mới = gói cao hơn
  const keepPro = current?.tier === "pro" && (current.untilMs || 0) > now && order.tier === "plus";
  const ext = extendUntil(current?.tier === order.tier || keepPro ? current : null, order.months, now);
  return {
    action: "activate", code,
    billing: { tier: keepPro ? "pro" : order.tier, until: ext.until, untilMs: ext.untilMs, kind: billingKind(order.kind), targetId: order.targetId, source: "sepay", orderId: order.id, updatedAt: new Date(now).toISOString() },
    order: { status: "paid", paidAt: new Date(now).toISOString(), paidAmount: Number(tx.transferAmount), txId: tx.id }
  };
}

/** Ảnh VietQR theo tài liệu SePay (vietqr.app/img). Số tài khoản và ngân hàng là thông tin công khai. */
export function qrUrl({ acc, bank, amount, code, holder }) {
  const q = new URLSearchParams({ acc, bank, amount: String(amount), des: code, template: "compact" });
  if (holder) { q.set("showinfo", "true"); q.set("holder", holder); }
  return `https://vietqr.app/img?${q.toString()}`;
}

/**
 * Tiến trình một giao dịch để người dùng tự theo dõi (Lịch sử giao dịch):
 * Tạo đơn → Chờ chuyển khoản → ONTA nhận tiền → Gói đã bật. Có trạng thái lỗi để người dùng biết và báo ONTA.
 * Trả về { steps: [{label, state: done|now|todo|error}], tone: ok|wait|warn|bad|info|idle, title, detail, canReport, canCheck }.
 */
export const TRACK_STEPS = ["Tạo đơn", "Chờ chuyển khoản", "ONTA nhận tiền", "Gói đã bật"];
export function orderTrack(order, now = Date.now()) {
  const st = (i, cur, bad) => TRACK_STEPS.map((label, k) => ({ label, state: k < i ? "done" : k === i ? (bad ? "error" : cur) : "todo" }));
  const mins = Math.floor((now - (Date.parse(order.createdAt || "") || now)) / 60000);
  if (order.status === "paid") return { steps: st(4), tone: "ok", title: "Thành công – gói đã bật", detail: order.txId === "admin" ? "Quản trị ONTA đã đối soát và bật gói." : "ONTA đã nhận tiền và tự bật gói.", canReport: false, canCheck: false };
  if (order.status === "underpaid") return { steps: st(2, "now", true), tone: "bad", title: "Lỗi – nhận tiền nhưng chưa đủ", detail: `${order.note || "Số tiền chuyển ít hơn giá gói"}. Không chuyển lại toàn bộ – báo ONTA để được xử lý phần còn thiếu.`, canReport: !order.reportedAt, canCheck: false };
  if (order.reportedAt) return { steps: st(2, "now"), tone: "info", title: "Đã báo ONTA – đang đối soát", detail: "Quản trị ONTA đang kiểm tra sao kê. Gói sẽ tự bật khi xác nhận được giao dịch – bạn không cần chuyển lại.", canReport: false, canCheck: true };
  if (mins < 15) return { steps: st(1, "now"), tone: "wait", title: "Đang chờ tiền vào", detail: "Thường bật trong 1 phút sau khi chuyển khoản đúng số tiền và nội dung.", canReport: false, canCheck: true };
  if (mins < 24 * 60) return { steps: st(1, "now", true), tone: "warn", title: "Chậm – chưa thấy tiền vào", detail: `Đã ${mins >= 60 ? `${Math.floor(mins / 60)} giờ` : `${mins} phút`} chưa nhận được giao dịch có nội dung ${order.code}. Nếu bạn đã chuyển, bấm "Báo lỗi" – tiền không mất.`, canReport: true, canCheck: true };
  return { steps: st(1, "todo"), tone: "idle", title: "Chưa thanh toán", detail: "Không thấy tiền vào cho đơn này. Nếu bạn đã chuyển khoản, bấm \"Báo lỗi\" để ONTA kiểm tra.", canReport: true, canCheck: true };
}
