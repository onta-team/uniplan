import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../src/lib/rescueMarket.js";

const NOW = "2026-12-08T08:00:00.000Z";
const ids = ["long", "binh", "an", "chi"];
const fund = () => M.setupFund(M.fundOf({}), { deposit: 30000, paidIds: ids, consent: true }, "long", NOW);
const task = { id: "t3", title: "Phân tích đối thủ", assigneeId: "binh", status: "doing", rescue: { state: "coord", caseNo: 1, log: [] } };

test("quỹ: kích hoạt khi cả nhóm đóng và đồng thuận; giữ thưởng làm giảm số khả dụng", () => {
  const f = fund();
  assert.equal(M.fundActive(f, ids), true);
  assert.equal(M.fundActive({ ...f, consent: false }, ids), false);
  assert.equal(M.fundBalance(f), 120000);
  const h = M.holdReward(f, "t3", 50000, "x", "long", NOW);
  assert.equal(M.fundAvailable(h), 70000);
  assert.throws(() => M.holdReward(f, "t9", 130000, "x", "long", NOW), /không đủ/);
  assert.throws(() => M.setupFund(h, { deposit: 20000, paidIds: ids, consent: true }, "long", NOW), /giữ tiền/);
});

test("mở thầu cần xác minh nguyên nhân và điều kiện nhắc 2 lần", () => {
  assert.throws(() => M.openMarket(task, "", "long", NOW));
  assert.equal(M.canOpenMarket(task, "coord"), true);
  const past = "2026-12-07T00:00:00.000Z";
  const nudged = { ...task, rescue: null, nudges: [{ replyBy: past }, { replyBy: past }] };
  assert.equal(M.canOpenMarket(nudged, "risk", Date.parse(NOW)), true);
  assert.equal(M.canOpenMarket({ ...nudged, nudges: [{ replyBy: past }] }, "risk", Date.parse(NOW)), false);
  const p = M.openMarket(task, "fault", "long", NOW);
  assert.equal(p.rescue.market.reward, 50000);
  assert.equal(p.rescue.market.owner, "binh");
  assert.equal(M.canOpenMarket({ ...task, ...p }, "coord"), false);
});

test("tăng thưởng 50k → 60k → 75k rồi đóng phiên; người phụ trách không được đăng ký", () => {
  let t = { ...task, ...M.openMarket(task, "other", "long", NOW) };
  assert.throws(() => M.placeBid(t, "binh", NOW), /chính mình/);
  t = { ...t, ...M.raiseReward(t, 100000, "long", NOW) };
  assert.equal(t.rescue.market.reward, 60000);
  t = { ...t, ...M.raiseReward(t, 100000, "long", NOW) };
  assert.equal(t.rescue.market.reward, 75000);
  t = { ...t, ...M.raiseReward(t, 100000, "long", NOW) };
  assert.equal(t.rescue.market.status, "closed");
  assert.equal(M.marketLabel(t), "Thiếu nguồn lực");
  // Quỹ không đủ cho vòng sau → đóng luôn
  const t2 = { ...task, ...M.openMarket(task, "other", "long", NOW) };
  assert.equal(M.raiseReward(t2, 5000, "long", NOW).rescue.market.status, "closed");
});

test("chọn người cứu đổi người phụ trách, giữ lịch sử; chi thưởng chỉ sau khi duyệt đạt", () => {
  let t = { ...task, ...M.openMarket(task, "fault", "long", NOW) };
  t = { ...t, ...M.placeBid(t, "an", NOW) };
  assert.equal(M.placeBid(t, "an", NOW), null);
  assert.throws(() => M.raiseReward(t, 100000, "long", NOW), /chọn người/);
  assert.throws(() => M.pickWinner(t, "chi", "long", NOW));
  t = { ...t, ...M.pickWinner(t, "an", "long", NOW) };
  assert.equal(t.assigneeId, "an");
  assert.equal(t.handovers[0].from, "binh");
  assert.equal(t.rescue.state, "fixing");
  assert.throws(() => M.markPaid(t, "long", NOW), /duyệt đạt/);
  t = { ...t, rescue: { ...t.rescue, state: "resolved", result: "verified" } };
  assert.equal(M.marketLabel(t), "Chờ thanh toán");
  t = { ...t, ...M.markPaid(t, "long", NOW) };
  assert.equal(t.rescue.market.status, "paid");
  assert.equal(M.reputation([t], "binh"), 65);
  assert.equal(M.reputation([t], "an"), 83);
  assert.equal(M.reputation([t], "chi"), 80);
});

test("khấu trừ: vi phạm đã xác minh trừ phần đóng của người đó trước, không vi phạm thì chia đều", () => {
  let f = M.holdReward(fund(), "t3", 50000, "x", "long", NOW);
  const fault = M.payReward(f, "t3", "an", "x", "binh", "long", NOW);
  const b = M.memberBalances(fault, ids);
  assert.equal(b.binh, 0);
  assert.equal(Math.round(b.long), 23333);
  assert.equal(M.fundBalance(fault), 70000);
  assert.equal(M.fundHeld(fault), 0);
  const even = M.memberBalances(M.payReward(f, "t3", "an", "x", "", "long", NOW), ids);
  assert.equal(even.chi, 17500);
});
