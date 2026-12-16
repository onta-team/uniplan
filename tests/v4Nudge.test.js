import test from "node:test";
import assert from "node:assert/strict";
import { v4Daily, v4DailyAll, isoDate, nameMap } from "../src/lib/v4Nudge.js";

const P = { id: "P1", name: "Marketing", leaderId: "u1", memberIds: ["u1", "u2", "u3", "t1"], members: { u1: { name: "Gia" }, u2: { name: "Bình (K22)" }, u3: { name: "An" }, t1: { name: "Cô Lan", role: "teacher" } } };
const today = "2026-12-15";
const work = (extra, rsc) => ({ work: JSON.stringify({ extra, ...(rsc ? { rsc } : {}) }) });

test("isoDate: nhận cả YYYY-MM-DD và dd/mm", () => {
  assert.equal(isoDate("2026-12-20", today), "2026-12-20");
  assert.equal(isoDate("8/1", today), "2026-01-08");
  assert.equal(isoDate("Chưa đặt", today), "");
});
test("nameMap: bỏ giáo viên, bỏ tên trùng, bỏ phần trong ngoặc", () => {
  assert.equal(nameMap(P)["Bình"], "u2");
  assert.equal(nameMap(P)["Cô Lan"], undefined);
  const dup = { ...P, memberIds: ["u1", "u2", "u3"], members: { u1: { name: "An" }, u2: { name: "An" }, u3: { name: "Chi" } } };
  assert.equal(nameMap(dup)["An"], null);
});
test("Thành viên: chỉ nhắc việc trễ, hạn hôm nay, hạn mai; bỏ việc đã nộp / đã duyệt / đã xoá", () => {
  const r = v4Daily({ project: P, today, state: work([
    { name: "Mở đầu", owner: "Bình", date: "2026-12-13", status: "doing" },
    { name: "Thực trạng", owner: "An", date: "2026-12-16", status: "todo" },
    { name: "Giải pháp", owner: "An", date: "2026-12-20", status: "todo" },
    { name: "Kết luận", owner: "Bình", date: "2026-12-15", status: "pending" },
    { name: "Bìa", owner: "An", date: "2026-12-15", status: "done" },
    { name: "Phụ lục", owner: "An", date: "2026-12-15", status: "todo", deleted: true }
  ]) });
  assert.deepEqual(r.members.u2.map(i => i.reason), ["trễ 2 ngày (hạn 13/12)"]);
  assert.deepEqual(r.members.u3.map(i => i.title), ["Thực trạng"]);
  assert.deepEqual(r.leader, { uid: "u1", overdue: 1, waitingReview: 1, rescue: false });
});
test("Nhóm trưởng: hồ sơ cứu đang mở; thủ quỹ: khoản góp chờ đối soát", () => {
  const rsc = { ri: 0, case: { phase: "waiting", fund: { keeper: "An", requests: [{ by: "Bình", status: "pending" }, { by: "Gia", status: "confirmed" }] } } };
  const r = v4Daily({ project: P, today, state: work([{ name: "Mở đầu", owner: "Bình", date: "2026-12-30", status: "risk" }], rsc) });
  assert.equal(r.leader.rescue, true);
  assert.deepEqual(r.keeper, { uid: "u3", deposits: 1 });
  const all = v4DailyAll([{ project: P, state: work([], rsc) }], today);
  assert.match(all.leaders.get("u3")[0].note, /1 khoản góp quỹ/);
});
test("Dữ liệu hỏng / nhóm giải tán: không nhắc", () => {
  assert.deepEqual(v4Daily({ project: P, today, state: { work: "{hỏng" } }).members, {});
  assert.equal(v4Daily({ project: { ...P, dissolvedAt: "x" }, today, state: work([{ name: "A", owner: "Bình", date: today }]) }).leader, null);
});
