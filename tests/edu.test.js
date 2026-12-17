import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../src/lib/edu.js";

const today = "2026-12-17";
const T = (name, owner, status, date) => ({ name, owner, status, date });

test("Tiến độ: đếm đúng và không tính việc đã xoá", () => {
  const work = JSON.stringify({ extra: [T("A", "Long", "done", "2026-12-10"), T("B", "Bình", "doing", "2026-12-16"), { ...T("X", "Bình", "doing", "2026-12-01"), deleted: 1 }, T("C", "An", "pending", "2026-12-01"), T("D", "An", "todo", "18/12"), T("E", "An", "todo", "2026-12-30")] });
  const p = E.progressOf({ tasks: E.tasksFromWork(work), members: ["Long", "Bình", "An", "Chi"], leader: "Long", today });
  assert.deepEqual([p.total, p.done, p.late, p.risk, p.review, p.pct, p.kind], [5, 1, 1, 1, 1, 20, "late"]);
  assert.equal(p.members.find(m => m.name === "Chi").total, 0);
  assert.equal(p.members[0].lead, true);
});
test("Giảng viên không nhận được quỹ, đấu thầu, bản nháp", () => {
  const work = { rsc: { balance: 300000, case: { fund: { requests: [1] } } }, docs: ["bí mật"], sections: [{ taskIndex: 0, html: "<p>Nháp sau duyệt</p>" }, { taskIndex: 1, html: "<p>Đang viết dở</p>" }], extra: [{ ...T("A", "Long", "done", "2026-12-10"), hdDraft: "nháp", url: "https://x", v27: { records: [{ kind: "approved", html: "<p>Bản đã duyệt &amp; chốt</p>" }] } }, T("B", "Bình", "doing", "2026-12-20")] };
  const out = E.tasksFromWork(work), s = JSON.stringify(out);
  assert.equal(out[0].text, "Bản đã duyệt & chốt");
  assert.equal(out[1].text, undefined);
  assert.doesNotMatch(s, /300000|bí mật|nháp|viết dở|fund/i);
  assert.deepEqual(E.tasksFromWork("hỏng"), []);
});
test("Danh sách nhóm: ghép nhóm đã liên kết với tên trong lớp, việc gấp lên đầu", () => {
  const cls = { id: "c", roster: [{ id: "r1", name: "Nhóm 01" }, { id: "r2", name: "Nhóm 02" }, { id: "r10", name: "Nhóm 10" }] };
  const links = [{ pid: "p1", rid: "r1", status: "approved", groupName: "MKT" }, { pid: "p2", status: "approved", groupName: "Tự do" }, { pid: "p3", status: "pending", groupName: "Chờ" }];
  const rows = E.classGroups(cls, links, { p1: E.progressOf({ tasks: [T("A", "a", "done", "")], today }), p2: E.progressOf({ tasks: [T("A", "a", "todo", "2026-12-01")], today }) });
  assert.deepEqual(rows.map(r => r.name), ["Tự do", "Nhóm 01", "Nhóm 02", "Nhóm 10"]);
  assert.equal(E.needsCare(rows[0]), true);
  assert.equal(rows[2].linked, false);
});
test("Nhập danh sách nhóm: bỏ trùng, nhận cột từ Excel", () => {
  const out = E.parseRoster("Nhóm 01\tAn\nnhóm 01\nNhóm 02; Bình\n\n", [], i => `r${i}`);
  assert.deepEqual(out.map(r => [r.name, r.leader]), [["Nhóm 01", "An"], ["Nhóm 02", "Bình"]]);
  assert.equal(E.numberedGroups(10).split("\n").at(-1), "Nhóm 10");
});
test("Đề bài: rubric phải đủ 100% khi gửi, lưu nháp thì không bắt", () => {
  const a = { title: "Đề", text: "x", due: "2026-12-30", criteria: [{ name: "ND", weight: "60" }], to: "all" };
  assert.match(E.checkAssign(a, true).errors.criteria, /60%/);
  assert.equal(E.checkAssign(a, false).errors.criteria, undefined);
  assert.deepEqual(E.checkAssign({ ...a, criteria: [{ name: "ND", weight: "60" }, { name: "TB", weight: 40 }] }, true).errors, {});
  assert.ok(E.checkAssign({ ...a, criteria: [], to: [] }, true).errors.to);
  assert.ok(E.checkAssign({ ...a, criteria: [], resources: [{ name: "x", url: "http://a.b" }] }, true).errors.resources);
  assert.ok(E.checkAssign({ ...a, criteria: [], milestones: [{ name: "x", date: "2027-01-01" }] }, true).errors.milestones);
});
test("Bài gửi: nhóm chưa gửi vẫn có tên, đề chỉ gửi cho nhóm được chọn", () => {
  const cls = { id: "c", roster: [{ id: "r3", name: "Nhóm 03" }] }, rows = E.classGroups(cls, [{ pid: "p1", status: "approved", groupName: "G1" }, { pid: "p2", status: "approved", groupName: "G2" }]);
  const A = { id: "a", state: "published", to: "all" }, B = { id: "b", state: "published", to: ["p2"] }, D = { id: "d", state: "draft", to: "all" };
  const r = E.reviewRows(cls, rows, [A, B, D], { p1: [{ kind: "sub", aid: "a", at: "2", status: "revision" }, { kind: "sub", aid: "a", at: "1" }] });
  assert.equal(r.length, 4);
  assert.equal(r.find(x => x.a.id === "a" && x.g.pid === "p1").status, "revision");
  assert.equal(r.filter(x => x.status === "missing").length, 3);
  assert.equal(E.receives(B, { pid: "p1" }), false);
});
test("Đúng hạn tính theo giờ Việt Nam", () => {
  assert.equal(E.isLate("2026-12-17T16:59:00Z", "2026-12-17"), false);
  assert.equal(E.isLate("2026-12-17T17:01:00Z", "2026-12-17"), true);
  assert.equal(E.isLate("2026-12-17T17:01:00Z", ""), null);
});
test("Trao đổi đang chờ ai, và tin mới của nhóm", () => {
  const n = { id: "n", kind: "note", from: "teacher", replies: [] };
  assert.equal(E.waitingFor(n), "group");
  assert.equal(E.waitingFor({ ...n, replies: [{ from: "group" }] }), "teacher");
  assert.equal(E.waitingFor({ ...n, closed: true }), "");
  const items = [n, { id: "a", kind: "assign", rev: 2, title: "Đề" }, { id: "s", kind: "sub", status: "received" }, { id: "q", kind: "note", from: "group" }];
  assert.deepEqual(E.studentNews(items).map(x => x.id).sort(), ["a", "n"]);
  assert.deepEqual(E.studentNews(items, { a: "2", n: "1" }), []);
});
test("Link và mã lớp", () => {
  assert.equal(E.safeUrl("javascript:alert(1)"), "");
  assert.equal(E.safeUrl("http://a.b"), "");
  assert.match(E.safeUrl("https://docs.google.com/x"), /^https/);
  for (let i = 0; i < 50; i++) assert.ok(E.isCode(E.classCode()));
});
