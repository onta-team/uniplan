import test from "node:test";
import assert from "node:assert/strict";
import { newPaymentCode, amountOf, codeFromTx, extendUntil, decidePayment, qrUrl , renewState } from "../src/lib/payment.js";

const NOW = new Date("2026-11-15T10:00:00+07:00").getTime();
const order = { id: "o1", code: "ONTAAB12CD34", tier: "plus", months: 1, amount: 29000, kind: "project", targetId: "p1", status: "pending" };
const tx = (o = {}) => ({ id: 92704, transferType: "in", transferAmount: 29000, code: "ONTAAB12CD34", content: "ONTAAB12CD34 chuyen tien", ...o });

test("mã thanh toán và số tiền", () => {
  assert.match(newPaymentCode(), /^ONTA[A-Z0-9]{8}$/);
  assert.equal(amountOf("plus", 1), 39000);
  assert.equal(amountOf("plus", 4), 119000);
  assert.equal(amountOf("plus", 3), 0); // không còn gói 3 tháng
  assert.equal(amountOf("pro", 4), 139000); // ưu đãi 50 nhóm đầu
  assert.equal(amountOf("pro", 1), 0);
  assert.equal(amountOf("free", 1), 0);
});

test("tìm mã: dùng code của SePay, nếu trống thì tìm trong nội dung", () => {
  assert.equal(codeFromTx({ code: "ontaab12cd34" }), "ONTAAB12CD34");
  assert.equal(codeFromTx({ code: null, content: "chuyen tien onta-x ONTAZZ99YY88 cam on" }), "ONTAZZ99YY88");
  assert.equal(codeFromTx({ code: null, content: "chuyen tien an trua" }), "");
});

test("kích hoạt đúng: đủ tiền, đúng mã → gia hạn 30 ngày/tháng", () => {
  const d = decidePayment({ tx: tx(), order, current: null, now: NOW });
  assert.equal(d.action, "activate");
  assert.equal(d.billing.tier, "plus");
  assert.equal(d.billing.until, "2026-12-15");
  assert.equal(d.order.status, "paid");
});

test("còn hạn thì cộng tiếp từ hạn cũ", () => {
  const cur = { tier: "plus", untilMs: new Date("2026-11-30T23:59:59+07:00").getTime() };
  assert.equal(decidePayment({ tx: tx(), order, current: cur, now: NOW }).billing.until, "2026-12-30");
});

test("không kích hoạt sai: thiếu tiền, tiền ra, không mã, không có đơn, đơn đã trả", () => {
  assert.equal(decidePayment({ tx: tx({ transferAmount: 20000 }), order, now: NOW }).action, "underpaid");
  assert.equal(decidePayment({ tx: tx({ transferType: "out" }), order, now: NOW }).action, "ignore");
  assert.equal(decidePayment({ tx: tx({ code: null, content: "chuyen tien" }), order, now: NOW }).action, "ignore");
  assert.equal(decidePayment({ tx: tx(), order: null, now: NOW }).action, "unmatched");
  assert.equal(decidePayment({ tx: tx(), order: { ...order, status: "paid" }, now: NOW }).action, "duplicate");
  assert.equal(decidePayment({ tx: tx(), order: { ...order, amount: 1000 }, now: NOW }).action, "underpaid"); // đơn bị sửa giá
});

test("đang Pro mua Plus thì không bị hạ xuống Plus", () => {
  const cur = { tier: "pro", untilMs: new Date("2026-12-01T23:59:59+07:00").getTime() };
  assert.equal(decidePayment({ tx: tx(), order, current: cur, now: NOW }).billing.tier, "pro");
});

test("ảnh VietQR theo tài liệu SePay", () => {
  const u = qrUrl({ acc: "0123456789", bank: "MBBank", amount: 29000, code: "ONTAAB12CD34" });
  assert.match(u, /^https:\/\/vietqr\.app\/img\?/);
  assert.match(u, /acc=0123456789/); assert.match(u, /amount=29000/); assert.match(u, /des=ONTAAB12CD34/);
});

test("nhắc gia hạn: còn ≤3 ngày, hết hạn trong 7 ngày; Free hoặc còn lâu thì không nhắc", () => {
  const T = "2026-11-15";
  assert.deepEqual(renewState({ tier: "plus", until: "2026-11-17" }, T), { kind: "soon", left: 2 });
  assert.deepEqual(renewState({ tier: "pro", until: "2026-11-15" }, T), { kind: "soon", left: 0 });
  assert.equal(renewState({ tier: "plus", until: "2026-11-19" }, T), null);
  assert.deepEqual(renewState({ tier: "plus", until: "2026-11-10" }, T), { kind: "expired", left: -5 });
  assert.equal(renewState({ tier: "plus", until: "2026-11-01" }, T), null);
  assert.equal(renewState({ tier: "free" }, T), null);
  assert.equal(renewState(null, T), null);
});
test("đơn Work: gói ghi loại workspace để thành viên đọc được", () => {
  const order = { id: "o1", code: "ONTAABCD2345", kind: "work", targetId: "w1", tier: "plus", months: 1, amount: 29000, status: "pending" };
  const d = decidePayment({ tx: { id: 9, transferType: "in", code: "ONTAABCD2345", transferAmount: 29000 }, order, current: null, now: Date.UTC(2026, 10, 15) });
  assert.equal(d.billing.kind, "workspace");
});

test("mã thanh toán: SePay cắt cụt mã / ngân hàng chèn dấu cách vẫn khớp đơn", async () => {
  const { codesFromTx, txHasCode } = await import("../src/lib/payment.js");
  // SePay cấu hình 6 ký tự → code bị cắt; nội dung vẫn có đủ mã
  const cut = { code: "ONTANLXKSG", content: "ONTANLXKSGMV FT25335123456" };
  assert.equal(codesFromTx(cut)[0], "ONTANLXKSGMV");
  assert.ok(codesFromTx(cut).includes("ONTANLXKSG"));
  assert.ok(txHasCode({ content: "MBVCB.123 onta nlxk-sgmv chuyen tien" }, "ONTANLXKSGMV"));
  assert.ok(!txHasCode({ content: "ONTAAAAAAAAA" }, "ONTANLXKSGMV"));
  const order = { id: "o1", code: "ONTANLXKSGMV", kind: "project", targetId: "p1", tier: "pro", months: 1, amount: 79000, status: "pending" };
  const d = decidePayment({ tx: { id: 1, transferType: "in", transferAmount: 79000, ...cut }, order, current: null });
  assert.equal(d.action, "activate");
  assert.equal(d.code, "ONTANLXKSGMV");
  assert.equal(d.billing.tier, "pro");
});

test("lịch sử giao dịch: các bước và trạng thái lỗi", async () => {
  const { orderTrack } = await import("../src/lib/payment.js");
  const t0 = Date.parse("2026-12-01T01:00:00Z");
  const o = { code: "ONTAAAAA2222", createdAt: "2026-12-01T01:00:00Z", status: "pending" };
  assert.equal(orderTrack(o, t0 + 60000).tone, "wait");
  assert.equal(orderTrack(o, t0 + 60000).steps[1].state, "now");
  const slow = orderTrack(o, t0 + 30 * 60000);
  assert.equal(slow.tone, "warn"); assert.equal(slow.steps[1].state, "error"); assert.ok(slow.canReport);
  assert.equal(orderTrack({ ...o, reportedAt: "x" }, t0 + 30 * 60000).tone, "info");
  assert.equal(orderTrack({ ...o, status: "underpaid", note: "Chuyển 20000đ" }, t0).steps[2].state, "error");
  const ok = orderTrack({ ...o, status: "paid" }, t0);
  assert.ok(ok.steps.every(s => s.state === "done")); assert.equal(ok.tone, "ok");
});
