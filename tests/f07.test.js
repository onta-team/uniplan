import test from "node:test";
import assert from "node:assert/strict";
import { deskItems, setMark, checklistFrom, itemCounts, toolOf, beforeStart, checkBeforeSubmit, handoffItems, deskStep } from "../src/lib/taskItems.js";

const outline = [
  { id: "a", title: "Xác định đặc điểm khách hàng", hint: "Độ tuổi, thu nhập", output: "Bảng chân dung khách hàng" },
  { id: "b", title: "Phân tích dữ liệu khảo sát", output: "Bảng số liệu và biểu đồ", input: "https://drive.google.com/file/x" },
  { id: "c", title: "Đề xuất giải pháp" }
];

test("đầu mục: trạng thái tự xác nhận được ưu tiên, viết trong ONTA chỉ gợi ý Đang làm, không tự Xong", () => {
  const auto = [{ state: "done", at: 0, words: 40 }, { state: "missing", at: -1, words: 0 }, { state: "started", at: 2, words: 5 }];
  const items = deskItems({ outline, marks: { b: { s: "wait", note: "dữ liệu của Lan" } }, auto });
  assert.deepEqual(items.map(i => i.state), ["doing", "wait", "doing"]);
  assert.equal(items[1].note, "dữ liệu của Lan");
  assert.equal(items[0].output, "Bảng chân dung khách hàng");
  assert.equal(items[1].input, "https://drive.google.com/file/x");
});

test("chưa có đầu mục thì dùng bước nhỏ cũ của việc, giữ trạng thái đã xong", () => {
  const items = deskItems({ checklist: [{ id: "k1", text: "Đọc tài liệu", done: true }, { id: "k2", text: "Viết nháp", done: false }] });
  assert.deepEqual(items.map(i => [i.title, i.state]), [["Đọc tài liệu", "done"], ["Viết nháp", "todo"]]);
});

test("setMark + phản chiếu checklist để % tiến độ dùng chung", () => {
  let m = setMark({}, "a", "done");
  m = setMark(m, "b", "wait", "  số liệu khảo sát  ");
  assert.equal(m.b.note, "số liệu khảo sát");
  assert.equal(setMark(m, "c", "abc"), m);
  const items = deskItems({ outline, marks: m });
  assert.deepEqual(checklistFrom(items).map(c => c.done), [true, false, false]);
  assert.deepEqual(itemCounts(items), { todo: 1, doing: 0, wait: 1, done: 1, total: 3 });
});

test("nhận diện công cụ từ link", () => {
  assert.equal(toolOf("https://docs.google.com/document/d/1/edit"), "Google Docs");
  assert.equal(toolOf("https://docs.google.com/spreadsheets/d/1"), "Google Sheets");
  assert.equal(toolOf("https://abc.sharepoint.com/x.docx"), "Word online");
  assert.equal(toolOf("https://example.com/a"), "Tài liệu");
});

test("Hiểu yêu cầu: chỉ ra thông tin thiếu và việc phải chờ", () => {
  const none = beforeStart({ task: { expectedOutput: "", dueDate: "" }, items: [] });
  assert.deepEqual(none.map(n => n.key), ["output", "items", "due"]);
  const ok = beforeStart({ task: { expectedOutput: "Báo cáo 3 trang", dueDate: "2026-12-10" }, items: deskItems({ outline }), deps: [{ id: "t1", title: "Khảo sát", who: "Lan", status: "Đang làm", done: false }, { id: "t2", title: "Xong rồi", done: true }] });
  assert.deepEqual(ok.map(n => n.key), ["dep_t1"]);
  assert.match(ok[0].text, /Khảo sát.*Lan/);
});

test("Kiểm tra: chặn khi chưa có sản phẩm, đầu mục chưa xong chỉ nhắc", () => {
  const items = deskItems({ outline, marks: { a: { s: "done" }, b: { s: "wait", note: "dữ liệu" } } });
  const none = checkBeforeSubmit({ deliverable: {}, items });
  assert.equal(none[0].block, true);
  const withDoc = checkBeforeSubmit({ deliverable: { docUrl: "https://docs.google.com/document/d/1" }, items, lastChange: "Bổ sung nguồn" });
  assert.equal(withDoc[0].ok, true);
  assert.match(withDoc[0].detail, /Google Docs/);
  assert.deepEqual(withDoc.filter(c => c.item).map(c => c.detail), ["Chờ đầu vào: dữ liệu", "Chưa làm"]);
  assert.ok(withDoc.some(c => c.key === "fix" && c.detail === "Bổ sung nguồn"));
  const allDone = checkBeforeSubmit({ deliverable: { words: 200 }, items: deskItems({ outline, marks: { a: { s: "done" }, b: { s: "done" }, c: { s: "done" } } }) });
  assert.ok(allDone.every(c => c.ok));
});

test("Kiểm tra: yêu cầu bắt buộc chỉ soát khi đọc được bài trong ONTA", () => {
  const ans = q => q.includes("vấn đề");
  const reqs = ["Nêu vấn đề", "Có số liệu"];
  assert.equal(checkBeforeSubmit({ deliverable: { docUrl: "x" }, criteria: reqs, answeredOf: ans }).filter(c => c.key.startsWith("req")).length, 0);
  assert.equal(checkBeforeSubmit({ deliverable: { words: 120 }, criteria: reqs, answeredOf: ans }).filter(c => c.key.startsWith("req")).length, 1);
});

test("bản nộp lưu trạng thái đầu mục; bước quy trình", () => {
  const items = deskItems({ outline, marks: { a: { s: "done" }, b: { s: "wait", note: "x" } } });
  assert.deepEqual(handoffItems(items)[1], { id: "b", title: "Phân tích dữ liệu khảo sát", state: "wait", note: "x" });
  assert.equal(deskStep({ task: { status: "todo" }, items: deskItems({ outline }) }), 0);
  assert.equal(deskStep({ task: { status: "doing" }, items, hasProduct: true }), 1);
  assert.equal(deskStep({ task: { status: "doing" }, items: deskItems({ outline, marks: { a: { s: "done" }, b: { s: "done" }, c: { s: "done" } } }), hasProduct: true }), 2);
  assert.equal(deskStep({ task: { status: "submitted" } }), 3);
});
