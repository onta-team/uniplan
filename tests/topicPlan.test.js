import test from "node:test";
import assert from "node:assert/strict";
import { planFromBrief, readTopic, methodRule, topicLine } from "../src/lib/topicPlan.js";
import { planToDrafts } from "../src/lib/briefPlan.js";

const TODAY = "2026-12-04";
const filled = p => ["title", "why", "firstStep", "expectedOutput"].every(k => typeof p[k] === "string" && p[k].trim().length > 5);

test("Đề tác động có 2 khái niệm (đề minh họa): 4 mục nhỏ đúng thứ tự, mỗi mục đủ Vì sao · Bắt đầu · Cần nộp", () => {
  const p = planFromBrief("Tác động của chuyển đổi số và AI đến năng suất làm việc", TODAY);
  assert.equal(p.source, "topic");
  assert.equal(p.read.type, "relationship");
  assert.deepEqual(p.parts.map(x => x.title), [
    "Chốt đối tượng và công việc cần nghiên cứu",
    "Làm rõ chuyển đổi số và AI",
    "Chọn cách đo năng suất làm việc",
    "Kiểm tra nhóm có dữ liệu để trả lời câu hỏi không"
  ]);
  assert.ok(p.parts.every(filled));
  assert.match(p.parts[0].why, /chưa nói năng suất làm việc của ai/);
  assert.match(p.parts[1].why, /AI là một phần của chuyển đổi số hay phân tích riêng/);
  assert.match(p.parts[2].firstStep, /thời gian xử lý hoặc số việc hoàn thành/);
  assert.equal(p.parts[2].expectedOutput, "Một chỉ số nhóm chọn, lý do chọn và nơi có thể lấy dữ liệu.");
  assert.equal(p.final[0], "Chốt hướng nghiên cứu của nhóm");
});

test("Đề đã nêu đối tượng, nơi và ra lệnh dùng dữ liệu thứ cấp → mục phạm vi + mục tìm dữ liệu có sẵn, trích nguyên văn yêu cầu", () => {
  const brief = "Đề tài: Tác động của chuyển đổi số đến hiệu quả hoạt động của doanh nghiệp vừa và nhỏ (SMEs) tại Việt Nam.\nChỉ sử dụng dữ liệu thứ cấp.\nHạn nộp: 20/12/2026";
  const p = planFromBrief(brief, TODAY);
  assert.deepEqual(p.read.facts, [["Yếu tố tác động", "chuyển đổi số"], ["Kết quả cần đo", "hiệu quả hoạt động"], ["Đối tượng", "doanh nghiệp vừa và nhỏ (SMEs)"], ["Nơi", "Việt Nam"]]);
  assert.equal(p.deadline, "2026-12-20");
  assert.equal(p.rule.id, "secondary");
  assert.match(p.parts[0].title, /^Chốt phạm vi: doanh nghiệp vừa và nhỏ/);
  assert.match(p.parts[1].title, /^Làm rõ chuyển đổi số/);
  assert.equal(p.parts[3].title, "Tìm bộ dữ liệu có sẵn đo được chỉ số đã chọn");
  assert.match(p.parts[3].why, /“Chỉ sử dụng dữ liệu thứ cấp”/);
  assert.ok(p.parts.every(filled));
});

test("Nhận dạng các dạng đề khác: yếu tố ảnh hưởng, giải pháp, phân tích, chung", () => {
  const f = readTopic("Các yếu tố ảnh hưởng đến ý định mua hàng online của sinh viên tại TP.HCM");
  assert.deepEqual([f.type, f.outcome, f.population, f.place], ["factors", "ý định mua hàng online", "sinh viên", "TP.HCM"]);
  const s = readTopic("Giải pháp nâng cao chất lượng dịch vụ khách hàng tại Highlands Coffee");
  assert.deepEqual([s.type, s.object, s.place], ["solution", "chất lượng dịch vụ khách hàng", "Highlands Coffee"]);
  const a = readTopic("Phân tích chiến lược marketing của Vinamilk giai đoạn 2020-2024");
  assert.deepEqual([a.type, a.object, a.population, a.time], ["analysis", "chiến lược marketing", "Vinamilk", "giai đoạn 2020-2024"]);
  assert.equal(readTopic("Chiến lược Marketing cho thương hiệu trà sữa Việt").type, "general");
  for (const t of ["Các yếu tố ảnh hưởng đến ý định mua hàng online của sinh viên", "Giải pháp nâng cao chất lượng dịch vụ tại Highlands Coffee", "Phân tích chiến lược marketing của Vinamilk", "Chiến lược Marketing cho thương hiệu trà sữa Việt"]) {
    const p = planFromBrief(t, TODAY);
    assert.ok(p.parts.length >= 4 && p.parts.every(filled), t);
    assert.ok(p.parts.every(x => x.title[0] === x.title[0].toLocaleUpperCase("vi") && x.why[0] === x.why[0].toLocaleUpperCase("vi")), t);
  }
});

test("Đề giảng viên đã chia mục sẵn → giữ đúng mục của giảng viên, không tự bịa khung", () => {
  const p = planFromBrief("Đề tài: Chiến lược Marketing cho trà sữa\n1. Giới thiệu doanh nghiệp\n2. Phân tích SWOT\n3. Đề xuất 4P", TODAY);
  assert.equal(p.source, "teacher");
  assert.deepEqual(p.parts.map(x => x.title), ["Giới thiệu doanh nghiệp", "Phân tích SWOT", "Đề xuất 4P"]);
  assert.equal(p.final, null);
  assert.ok(p.parts.every(filled));
});

test("Chỉ nhận yêu cầu phương pháp khi đề ra lệnh rõ; tên đề lấy từ dòng Đề tài", () => {
  assert.equal(methodRule("Nhóm có thể khảo sát nếu muốn."), null);
  assert.equal(methodRule("Phương pháp: khảo sát tối thiểu 100 người").id, "survey");
  assert.equal(topicLine("Môn Quản trị\nĐề tài: Tác động của AI đến việc học. Nộp bản Word."), "Tác động của AI đến việc học");
});

test("Mục đã sửa → việc của nhóm: tên, đầu ra và mô tả (vì sao, bắt đầu từ đâu) đi theo; việc chốt cuối hợp với đề", () => {
  const p = planFromBrief("Tác động của chuyển đổi số và AI đến năng suất làm việc", TODAY);
  const parts = p.parts.map((x, i) => (i === 2 ? { ...x, title: "So sánh thời gian xử lý yêu cầu khách hàng" } : x));
  const d = planToDrafts({ parts, kind: p.kind, deadline: "2026-12-30", leaderId: "u1", mine: 2, final: p.final, today: TODAY });
  assert.equal(d.length, 5);
  assert.equal(d[2].title, "So sánh thời gian xử lý yêu cầu khách hàng");
  assert.equal(d[2].assigneeId, "u1");
  assert.equal(d[2].selfClaim, true);
  assert.equal(d[2].expectedOutput, "Một chỉ số nhóm chọn, lý do chọn và nơi có thể lấy dữ liệu");
  assert.match(d[2].description, /^Vì sao cần làm: Đề nói đến năng suất làm việc.*\nBắt đầu từ đâu: Chọn một công việc cụ thể/s);
  assert.equal(d[0].assigneeId, "");
  assert.equal(d[4].title, "Chốt hướng nghiên cứu của nhóm");
  assert.equal(d[4].final, true);
});
