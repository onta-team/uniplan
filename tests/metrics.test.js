import { test } from "node:test";
import assert from "node:assert/strict";
import { groupMetrics, perGroup, lateHours, activeKey } from "../src/lib/metrics.js";

const NOW = new Date("2026-11-10T12:00:00Z").getTime();
const ago = d => new Date(NOW - d * 86400000).toISOString();
const ev = (type, pid, uid, d, extra = {}) => ({ type, pid, uid, at: ago(d), ...extra });

test("chưa có sự kiện thì mọi chỉ số là null, không bịa số", () => {
  const m = groupMetrics([], NOW);
  assert.equal(m.activation.value, null);
  assert.equal(m.collaboration.value, null);
  assert.equal(m.delivery.value, null);
  assert.equal(m.retention.value, null);
  assert.equal(m.lateFix.hours, null);
});

test("tạo nhóm thành công cần có người tham gia và có việc được giao", () => {
  const e = [
    ev("group_created", "A", "u1", 10), ev("member_joined", "A", "u2", 9), ev("task_assigned", "A", "u1", 9, { tid: "t1" }),
    ev("group_created", "B", "u3", 5), ev("member_joined", "B", "u4", 4),
    ev("group_created", "C", "u5", 40)
  ];
  const m = groupMetrics(e, NOW);
  assert.deepEqual([m.activation.num, m.activation.den, m.activation.value], [1, 2, 50]);
});

test("nhóm có ít nhất 2 người hoạt động", () => {
  const e = [ev("active", "A", "u1", 1), ev("active", "A", "u2", 2), ev("active", "B", "u3", 1), ev("active", "B", "u3", 3)];
  assert.equal(groupMetrics(e, NOW).collaboration.value, 50);
});

test("tỷ lệ bàn giao tính theo việc, nộp nhiều lần vẫn là 1", () => {
  const e = [
    ev("task_assigned", "A", "u1", 5, { tid: "t1" }), ev("task_assigned", "A", "u1", 5, { tid: "t2" }),
    ev("handoff", "A", "u2", 3, { tid: "t1" }), ev("handoff", "A", "u2", 2, { tid: "t1" })
  ];
  const m = groupMetrics(e, NOW);
  assert.deepEqual([m.delivery.num, m.delivery.den], [1, 2]);
});

test("quay lại sau 7 ngày", () => {
  const e = [ev("active", "A", "u1", 10), ev("active", "A", "u1", 2), ev("active", "B", "u2", 9)];
  const m = groupMetrics(e, NOW);
  assert.deepEqual([m.retention.num, m.retention.den, m.retention.value], [1, 2, 50]);
});

test("thời gian xử lý việc trễ lấy lần đầu của mỗi việc, trung vị", () => {
  const e = [
    ev("late_handled", "A", "u1", 3, { tid: "t1", lateH: 10 }), ev("late_handled", "A", "u1", 1, { tid: "t1", lateH: 60 }),
    ev("late_handled", "A", "u1", 2, { tid: "t2", lateH: 30 })
  ];
  const m = groupMetrics(e, NOW);
  assert.equal(m.lateFix.count, 2);
  assert.equal(m.lateFix.hours, 20);
});

test("bảng theo nhóm", () => {
  const e = [ev("task_assigned", "A", "u1", 5, { tid: "t1" }), ev("handoff", "A", "u2", 1, { tid: "t1" }), ev("active", "A", "u3", 20)];
  const [r] = perGroup(e, NOW);
  assert.deepEqual([r.pid, r.activeWeek, r.assigned, r.handed], ["A", 2, 1, 1]);
});

test("lateHours và activeKey", () => {
  assert.equal(lateHours("2099-01-01"), 0);
  assert.ok(lateHours("2020-01-01") > 1000);
  assert.equal(activeKey("p", "u", new Date(2026, 10, 9)), "onta_act_p_u_2026-11-09");
});

import { activity, northStar, funnel, productHealth, business } from "../src/lib/metrics.js";

test("DAU / MAU / nhóm hoạt động", () => {
  const e = [ev("active", "A", "u1", 0.2), ev("active", "A", "u2", 3), ev("active", "B", "u3", 20)];
  const a = activity(e, NOW);
  assert.deepEqual([a.dau, a.wau, a.mau, a.activeGroups7], [1, 2, 3, 1]);
});

test("chỉ số trọng tâm: bàn giao VÀ được xử lý trong 7 ngày đầu", () => {
  const e = [
    ev("group_created", "A", "u1", 20), ev("handoff", "A", "u2", 17, { tid: "t1" }), ev("approved", "A", "u1", 16, { tid: "t1" }),
    ev("group_created", "B", "u3", 20), ev("handoff", "B", "u4", 18, { tid: "t2" }),               // nộp nhưng chưa được xử lý
    ev("group_created", "C", "u5", 20), ev("handoff", "C", "u6", 5, { tid: "t3" }), ev("approved", "C", "u5", 4, { tid: "t3" }) // quá 7 ngày đầu
  ];
  const n = northStar(e, NOW);
  assert.deepEqual([n.num, n.den, n.value], [1, 3, 33]);
});

test("phễu theo nhóm và khoảng cách được giao → bàn giao", () => {
  const e = [
    ev("group_created", "A", "u1", 10), ev("member_joined", "A", "u2", 9), ev("task_assigned", "A", "u1", 9, { tid: "t1" }), ev("task_assigned", "A", "u1", 9, { tid: "t2" }),
    ev("task_opened", "A", "u2", 8, { tid: "t1" }), ev("handoff", "A", "u2", 7, { tid: "t1" }), ev("changes_requested", "A", "u1", 6, { tid: "t1" }),
    ev("group_created", "B", "u3", 5), ev("task_assigned", "B", "u3", 5, { tid: "t9" })
  ];
  const f = funnel(e, { users: [{ createdAt: ago(3) }, { createdAt: ago(40) }] }, NOW);
  assert.equal(f.steps[0].n, 1);
  assert.deepEqual(f.steps.slice(1, 7).map(s => s.n), [2, 1, 2, 1, 1, 1]);
  assert.deepEqual(f.gap, { assigned: 3, handed: 1 });
});

test("hiệu quả: hoàn thành, Rescue giải quyết, thời gian đến khi có hỗ trợ", () => {
  const e = [
    ev("task_assigned", "A", "u1", 5, { tid: "t1" }), ev("task_assigned", "A", "u1", 5, { tid: "t2" }), ev("approved", "A", "u1", 1, { tid: "t1" }),
    ev("rescue_opened", "A", "u2", 3, { tid: "t2" }), ev("rescue_supported", "A", "u1", 2.5, { tid: "t2" }), ev("rescue_resolved", "A", "u2", 2, { tid: "t2" }),
    ev("rescue_opened", "A", "u3", 1, { tid: "t3" })
  ];
  const h = productHealth(e, NOW);
  assert.deepEqual([h.completion.value, h.rescue.num, h.rescue.den, h.supportHours], [50, 1, 2, 12]);
});

test("kinh doanh: MRR dự kiến theo gói còn hiệu lực", () => {
  const eff = raw => (raw && raw.until >= "2026-11-10" ? { tier: raw.tier } : { tier: "free" });
  const b = business([{ bid: "a" }, { bid: "b" }, { bid: "c" }, { bid: "d" }], { a: { tier: "plus", until: "2026-12-01" }, b: { tier: "pro", until: "2026-12-01" }, c: { tier: "pro", until: "2026-10-01" } }, eff, undefined, "2026-11-10");
  assert.deepEqual([b.free, b.plus, b.pro, b.mrr, b.expired, b.paidRate], [2, 1, 1, 73750, 1, 50]);
});
