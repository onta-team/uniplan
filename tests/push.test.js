import test from "node:test";
import assert from "node:assert/strict";
import { eventFor, shouldSend, wantsType, inQuiet, dailyMemberPush, DAILY_CAP } from "../src/lib/push.js";

const P = { id: "p1", name: "Nhóm A", leaderId: "L", memberIds: ["L", "M", "N"], members: { L: { name: "Lan" }, M: { name: "Minh" }, N: { name: "Nam" } } };
const T = (x = {}) => ({ id: "t1", title: "Chương 2", assigneeId: "M", status: "todo", dueDate: "2026-12-01", ...x });
// 10:00 giờ VN = 03:00 UTC; 23:00 VN = 16:00 UTC
const DAY = Date.parse("2026-11-27T03:00:00Z"), NIGHT = Date.parse("2026-11-27T16:00:00Z");
const on = { push: { enabled: true } };

test("Giao việc: báo người được giao, không báo chính mình, không báo việc đã xong", () => {
  const ev = eventFor({ ping: "assigned", project: P, task: T(), callerId: "L" });
  assert.equal(ev.to, "M"); assert.equal(ev.type, "assigned"); assert.match(ev.body, /Lan giao cho bạn “Chương 2” · hạn 01\/12/);
  assert.match(ev.url, /#\/projects\/p1\?tab=tasks&task=t1/);
  assert.ok(eventFor({ ping: "assigned", project: P, task: T(), callerId: "M" }).skip);
  assert.ok(eventFor({ ping: "assigned", project: P, task: T({ status: "approved" }), callerId: "L" }).skip);
  assert.ok(eventFor({ ping: "assigned", project: P, task: T({ assigneeId: "all" }), callerId: "L" }).skip);
});

test("Người ngoài nhóm không kích hoạt được thông báo", () => {
  assert.match(eventFor({ ping: "assigned", project: P, task: T(), callerId: "X" }).skip, /không thuộc nhóm/);
});

test("Nộp bài → nhóm trưởng; duyệt → người làm; nộp nháp không báo", () => {
  const sub = eventFor({ ping: "submitted", project: P, task: T({ status: "submitted", handoffs: [{ by: "M" }] }), callerId: "M" });
  assert.equal(sub.to, "L"); assert.equal(sub.type, "review");
  assert.ok(eventFor({ ping: "submitted", project: P, task: T({ status: "submitted", handoffs: [{ by: "M", draft: true }] }), callerId: "M" }).skip);
  const rev = eventFor({ ping: "reviewed", project: P, task: T({ status: "changes", reviews: [{ decision: "changes", comment: "Thiếu nguồn" }] }), callerId: "L" });
  assert.equal(rev.to, "M"); assert.match(rev.title, /cần sửa/); assert.match(rev.body, /Thiếu nguồn/);
});

test("Báo khó khăn → nhóm trưởng (khẩn cấp), đề nghị tiếp nhận → người được đề nghị", () => {
  const r = eventFor({ ping: "rescue", project: P, task: T({ rescue: { state: "cause_wait", caseNo: 3 } }), callerId: "M" });
  assert.equal(r.to, "L"); assert.equal(r.type, "urgent"); assert.match(r.url, /tab=rescue/);
  const h = eventFor({ ping: "handover_offer", project: P, task: T({ rescue: { state: "handover_wait", proposal: { to: "N", by: "L", at: "x" } } }), callerId: "L" });
  assert.equal(h.to, "N");
});

test("Chống làm phiền: lựa chọn, thiết bị, trùng, giờ yên lặng, hạn mức", () => {
  const ev = eventFor({ ping: "assigned", project: P, task: T(), callerId: "L" });
  assert.equal(shouldSend({ ev, prefs: on, devices: 1, now: DAY }).ok, true);
  assert.equal(shouldSend({ ev, prefs: on, devices: 0, now: DAY }).ok, false);
  assert.equal(shouldSend({ ev, prefs: { push: { enabled: true, assigned: false } }, devices: 1, now: DAY }).ok, false);
  assert.equal(shouldSend({ ev, prefs: on, devices: 1, sent: new Set([ev.key]), now: DAY }).ok, false);
  assert.match(shouldSend({ ev, prefs: on, devices: 1, now: NIGHT }).reason, /yên lặng/);
  assert.equal(shouldSend({ ev, prefs: { push: { enabled: true, quiet: false } }, devices: 1, now: NIGHT }).ok, true);
  assert.equal(shouldSend({ ev, prefs: on, devices: 1, today: DAILY_CAP, now: DAY }).ok, false);
  const urgent = { ...ev, type: "urgent" };
  assert.equal(shouldSend({ ev: urgent, prefs: { push: { enabled: true, urgentQuiet: true } }, devices: 1, now: NIGHT }).ok, true);
});

test("Mặc định: bật 4 loại, tắt tổng hợp hằng ngày; giờ yên lặng theo giờ VN", () => {
  assert.equal(wantsType({}, "assigned"), true); assert.equal(wantsType({}, "digest"), false);
  assert.equal(inQuiet({}, NIGHT), true); assert.equal(inQuiet({}, DAY), false);
});

test("Tin 8:00 gom nhiều việc thành 1 thông báo, mở đúng việc đầu tiên", () => {
  const ev = dailyMemberPush([{ title: "A", reason: "trễ 2 ngày", projectName: "Nhóm A", projectId: "p1", taskId: "t1" }, { title: "B", reason: "hạn mai" }], "2026-11-27");
  assert.match(ev.title, /2 việc/); assert.match(ev.body, /\+1 việc khác/); assert.match(ev.url, /task=t1/); assert.equal(ev.key, "due:2026-11-27");
});

// ---------- Thông báo từ giao diện V4 (V4.3-25: thông báo ngoài website) ----------
import { v4Event, V4_TYPES, PUSH_TYPES } from "../src/lib/push.js";
const v4p = { id: "P1", name: "Marketing", leaderId: "u1", memberIds: ["u1", "u2", "u3", "t1"], members: { u1: { name: "Gia" }, u2: { name: "Bình (K22)" }, u3: { name: "Chi" }, t1: { name: "Cô Lan", role: "teacher" } } };
test("v4Event: tìm đúng người nhận theo tên, nội dung do máy chủ dựng", () => {
  const e = v4Event({ project: v4p, callerId: "u1", to: "Bình", kind: "task", key: "g:m14:0:pending" });
  assert.equal(e.to, "u2");
  assert.equal(e.type, "assigned");
  assert.equal(e.key, "v4:P1:g:m14:0:pending");
  assert.match(e.body, /Marketing/);
  assert.equal(e.url, "/#/thong-bao");
});
test("v4Event: chặn người ngoài nhóm, tự báo mình, loại lạ, tên trùng, giáo viên", () => {
  assert.ok(v4Event({ project: v4p, callerId: "x9", to: "Bình", kind: "task", key: "k" }).skip);
  assert.ok(v4Event({ project: v4p, callerId: "u2", to: "Bình", kind: "task", key: "k" }).skip);
  assert.ok(v4Event({ project: v4p, callerId: "u1", to: "Bình", kind: "spam", key: "k" }).skip);
  assert.ok(v4Event({ project: v4p, callerId: "u1", to: "Cô Lan", kind: "task", key: "k" }).skip);
  const dup = { ...v4p, members: { ...v4p.members, u3: { name: "Bình" } } };
  assert.ok(v4Event({ project: dup, callerId: "u1", to: "Bình", kind: "task", key: "k" }).skip);
  assert.ok(v4Event({ project: { ...v4p, dissolvedAt: "x" }, callerId: "u1", to: "Bình", kind: "task", key: "k" }).skip);
});
test("v4Event: mọi loại V4 đều có loại tin người dùng chọn được", () => {
  for (const k of Object.keys(V4_TYPES)) assert.ok(PUSH_TYPES.some(t => t.id === V4_TYPES[k].type), k);
});
