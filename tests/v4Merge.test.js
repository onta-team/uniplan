import test from "node:test";
import assert from "node:assert/strict";
import { mergeV4, v4Next, v4Rev } from "../src/lib/v4Merge.js";
const J = JSON.stringify, go = (b, l, t, gm = [{}, {}, {}]) => { const r = mergeV4({ work: J(b), gm: J(gm[0]) }, { work: J(l), gm: J(gm[1]) }, { work: J(t), gm: J(gm[2]) }); return { w: JSON.parse(r.work), g: JSON.parse(r.gm) }; };
const T = (name, x = {}) => ({ name, owner: "An", status: "todo", ...x });

test("Hai người sửa hai việc khác nhau: giữ cả hai", () => {
  const { w } = go({ extra: [T("A"), T("B")] }, { extra: [T("A", { status: "doing" }), T("B")] }, { extra: [T("A"), T("B", { status: "pending" })] });
  assert.deepEqual(w.extra.map(t => t.status), ["doing", "pending"]);
});
test("Cùng một việc, hai ô khác nhau: giữ cả hai", () => {
  const { w } = go({ extra: [T("A")] }, { extra: [T("A", { owner: "Chi" })] }, { extra: [T("A", { tpProgress: 40 })] });
  assert.equal(w.extra[0].owner, "Chi"); assert.equal(w.extra[0].tpProgress, 40);
});
test("Cùng lúc giao việc mới: đủ việc và phần bài đi theo đúng việc", () => {
  const sec = (i, title) => ({ id: "task-" + i, taskIndex: i, title, html: title, versions: [] });
  const { w } = go({ extra: [T("A")], sections: [sec(0, "A")] }, { extra: [T("A"), T("Mình")], sections: [sec(0, "A"), sec(1, "Mình")] }, { extra: [T("A"), T("Họ")], sections: [sec(0, "A"), sec(1, "Họ")] });
  assert.deepEqual(w.extra.map(t => t.name), ["A", "Họ", "Mình"]);
  for (const s of w.sections) assert.equal(w.extra[s.taskIndex].name, s.title);
  assert.equal(new Set(w.sections.map(s => s.id)).size, 3);
});
test("Cùng sửa một phần bài: bản kia nằm trong lịch sử phiên bản", () => {
  const s = html => ({ extra: [], sections: [{ id: "x", taskIndex: 0, html, versions: [] }] });
  const { w } = go(s("gốc"), s("của mình"), s("của bạn kia"));
  assert.equal(w.sections[0].html, "của mình"); assert.equal(w.sections[0].versions[0].html, "của bạn kia");
});
test("Nhật ký trùng mã số từ hai máy: giữ cả hai, mã không trùng", () => {
  const h = (id, title) => ({ id, title }), { g } = go({}, {}, {}, [{ history: [h(1, "cũ")] }, { history: [h(2, "mình"), h(1, "cũ")] }, { history: [h(2, "họ"), h(1, "cũ")] }]);
  assert.deepEqual(g.history.map(x => x.title).sort(), ["cũ", "họ", "mình"].sort()); assert.equal(new Set(g.history.map(x => x.id)).size, 3);
});
test("Số dư quỹ cộng dồn, xóa ở một bên vẫn được xóa", () => {
  const { w } = go({ rsc: { balance: 100 }, docs: [{ name: "a" }, { name: "b" }] }, { rsc: { balance: 130 }, docs: [{ name: "b" }] }, { rsc: { balance: 150 }, docs: [{ name: "a" }, { name: "b" }, { name: "c" }] });
  assert.equal(w.rsc.balance, 180); assert.deepEqual(w.docs.map(d => d.name), ["b", "c"]);
});
test("Không ai khác sửa thì giữ nguyên bản của mình; số bản luôn tăng", () => {
  const cur = { work: "1", gm: "2", dev: "abc:50" }, n = v4Next(cur, { work: "3", gm: "2", base: { work: "1", gm: "2" } }, 10);
  assert.deepEqual(n, { work: "3", gm: "2", rev: 51 }); assert.equal(v4Rev("abc"), 0); assert.equal(v4Rev("abc:7"), 7);
});
