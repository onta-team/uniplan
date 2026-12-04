import test from "node:test";
import assert from "node:assert/strict";
import { mergeItems, toolOf, contentAccess, understandGaps, hasDeliverable, handoffItems, readyList } from "../src/lib/taskWork.js";

const status = [
  { id: "a", title: "Xác định đặc điểm khách hàng", state: "done", words: 40 },
  { id: "b", title: "Phân tích dữ liệu khảo sát", state: "missing", words: 0 },
  { id: "c", title: "Xác định yếu tố ảnh hưởng", state: "started", words: 10 },
  { id: "d", title: "Đề xuất giải pháp", state: "missing", words: 0 }
];

test("F07 đầu mục: gộp trạng thái tự nhận biết với trạng thái tự đánh dấu, không bắt tuần tự", () => {
  const m = mergeItems(status, { b: { state: "waiting", note: "Chờ dữ liệu khảo sát của Lan" }, d: { state: "done" } });
  assert.deepEqual(m.map(x => x.final), ["done", "waiting", "doing", "done"]);
  assert.equal(m[3].manual, true, "mục làm trên Docs, tự xác nhận xong");
  assert.equal(m[0].manual, false);
  assert.deepEqual(mergeItems(status, null).map(x => x.final), ["done", "todo", "doing", "todo"]);
});

test("F07 nhận diện công cụ của link", () => {
  assert.equal(toolOf("https://docs.google.com/document/d/abc/edit"), "Google Docs");
  assert.equal(toolOf("https://docs.google.com/spreadsheets/d/x"), "Google Sheets");
  assert.equal(toolOf("https://www.canva.com/design/x"), "Canva");
  assert.equal(toolOf("https://example.com/a"), "Tài liệu ngoài");
});

test("F07 khả năng đọc nội dung: chỉ có link thì chưa đọc được, không đánh giá theo URL", () => {
  assert.equal(contentAccess({ docUrl: "https://docs.google.com/document/d/a" }).state, "link");
  assert.equal(contentAccess({ docUrl: "https://docs.google.com/document/d/a" }).ok, false);
  assert.equal(contentAccess({ words: 120, contentFrom: { kind: "file", name: "bai.docx" } }).state, "copy");
  assert.equal(contentAccess({ words: 120 }).state, "onta");
  assert.equal(contentAccess({}).state, "none");
});

test("F07 hiểu yêu cầu: chỉ ra thông tin còn thiếu và việc phải chờ", () => {
  const g = understandGaps({ task: { title: "Phân tích khách hàng" }, outline: [], criteria: [], deps: [{ id: "t1", title: "Khảo sát", status: "doing" }, { id: "t2", title: "Hiện trạng", status: "approved" }] });
  assert.deepEqual(g.missing.map(x => x.key), ["output", "scope", "due"]);
  assert.deepEqual(g.waits.map(x => x.id), ["t1"]);
  const ok = understandGaps({ task: { expectedOutput: "Bảng chân dung", dueDate: "2026-12-20" }, outline: [{ title: "A", output: "Bảng" }] });
  assert.equal(ok.missing.length, 0);
});

test("F07 kiểm tra: bàn giao bằng Google Docs được tính là có sản phẩm", () => {
  assert.equal(hasDeliverable({ words: 0, docUrl: "https://docs.google.com/document/d/a" }), true);
  assert.equal(hasDeliverable({ words: 20 }), false);
  const m = mergeItems(status, { b: { state: "waiting" } });
  const r = readyList({ items: m, words: 0, docUrl: "https://docs.google.com/document/d/a", sources: 0 });
  assert.equal(r.find(x => x.key === "deliverable").ok, true);
  const it = r.find(x => x.key === "items");
  assert.equal(it.ok, false);
  assert.match(it.detail, /đang chờ đầu vào/);
  const ch = readyList({ words: 100, changes: { fixed: false, comment: "Thêm số liệu" } });
  assert.equal(ch.find(x => x.key === "changes").ok, false);
});

test("F07 nộp: lưu trạng thái từng đầu mục cùng bản nộp", () => {
  const snap = handoffItems(mergeItems(status, { b: { state: "waiting", note: "Chờ Lan" } }));
  assert.deepEqual(snap.map(x => x.state), ["done", "waiting", "doing", "todo"]);
  assert.equal(snap[1].note, "Chờ Lan");
});
