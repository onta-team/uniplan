import test from "node:test";
import assert from "node:assert/strict";
import { factCodes, factVersion, factsForTask, factUseState, recordUse, materialsForTask, toggleMaterial, draftImpact } from "../src/lib/sharedF10.js";
import { findImpacted } from "../src/lib/docTools.js";

const facts = [
  { id: "f2", name: "Giá bán sản phẩm", value: "100.000đ", createdAt: "2026-12-02", taskIds: ["mkt", "fin"], history: [{ value: "100.000đ" }] },
  { id: "f1", name: "Số người khảo sát hợp lệ", value: "150 người", createdAt: "2026-12-01", taskIds: ["kh"], history: [{ value: "150 người" }] },
  { id: "f3", name: "Ngân sách marketing", value: "10.000.000đ", createdAt: "2026-12-03", taskIds: ["fin"], history: [{ value: "8.000.000đ" }, { value: "10.000.000đ" }] }
];

test("F10 mã số liệu theo thứ tự tạo và phiên bản", () => {
  assert.deepEqual(factCodes(facts), { f1: "D001", f2: "D002", f3: "D003" });
  assert.equal(factVersion(facts[2]), 2);
  assert.equal(factVersion({}), 1);
});

test("F10 mỗi phần chỉ thấy số liệu của mình: phân tích khách hàng thấy khảo sát, tài chính thấy giá và ngân sách", () => {
  assert.deepEqual(factsForTask(facts, "kh").linked.map(f => f.id), ["f1"]);
  assert.deepEqual(factsForTask(facts, "fin").linked.map(f => f.id).sort(), ["f2", "f3"]);
  assert.deepEqual(factsForTask(facts, "kh", { f2: { v: 1 } }).linked.map(f => f.id).sort(), ["f1", "f2"], "đã dùng thì cũng hiện");
});

test("F10 chèn số liệu lưu mã + phiên bản; nhóm đổi số → phần đã dùng bị đánh dấu phiên bản cũ", () => {
  let uses = recordUse({}, facts[2], "t");
  assert.deepEqual(uses.f3, { v: 2, shown: "10.000.000đ", at: "t" });
  assert.equal(factUseState(facts[2], uses).state, "current");
  const changed = { ...facts[2], value: "12.000.000đ", history: [...facts[2].history, { value: "12.000.000đ" }] };
  const st = factUseState(changed, uses);
  assert.equal(st.state, "outdated"); assert.equal(st.used, 2); assert.equal(st.v, 3); assert.equal(st.old, "10.000.000đ");
  assert.equal(factUseState(facts[0], uses).state, "unused");
});

test("F10 tài liệu gắn theo phần", () => {
  const mats = [{ id: "m1", name: "Khảo sát final.xlsx" }, { id: "m2", name: "Kế hoạch tài chính sửa.xlsx", taskIds: ["fin"] }];
  assert.deepEqual(materialsForTask(mats, "fin").mine.map(m => m.id), ["m2"]);
  const t = toggleMaterial(mats, "m1", "kh");
  assert.deepEqual(materialsForTask(t, "kh").mine.map(m => m.id), ["m1"]);
  assert.deepEqual(materialsForTask(toggleMaterial(t, "m1", "kh"), "kh").mine, []);
});

test("F10 đổi số liệu: biết phần nào cần xem lại – đã chèn số đó, hoặc bài còn số cũ", () => {
  const drafts = { mkt: { text: "Giá bán dự kiến 100.000đ" }, fin: { text: "Doanh thu tính theo giá mới", factUses: { f2: { v: 1 } } }, kh: { text: "150 người" } };
  const r = draftImpact(facts[0], "100.000đ", drafts);
  assert.deepEqual(r.map(x => x.taskId).sort(), ["fin", "mkt"]);
  const tasks = [{ id: "mkt", title: "Marketing" }, { id: "fin", title: "Tài chính" }, { id: "kh", title: "Khách hàng" }];
  const all = findImpacted({ fact: facts[0], oldValue: "100.000đ", tasks, drafts });
  assert.deepEqual(all.tasks.map(x => x.task.id).sort(), ["fin", "mkt"]);
  assert.ok(all.tasks.find(x => x.task.id === "mkt").where.includes("bài đang viết còn số cũ"));
});
