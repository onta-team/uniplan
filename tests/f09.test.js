import test from "node:test";
import assert from "node:assert/strict";
import { claimsOf, crossIssues, reviewState } from "../src/lib/crossF09.js";

const C3 = { taskId: "t3", title: "Chương 3 – Đối thủ", who: "Chi", text: "Sau khi khảo sát các cửa hàng, nhóm đề xuất giá bán dự kiến: 100.000đ cho mỗi sản phẩm." };
const C4 = { taskId: "t4", title: "Chương 4 – Marketing", text: "Chiến dịch tập trung vào mạng xã hội. Giá bán dự kiến: 150.000đ cho mỗi sản phẩm, kèm ưu đãi tuần đầu." };

test("F09 tách số liệu có nhãn, kỳ và loại (dự kiến / hiện tại)", () => {
  const c = claimsOf("Giá bán dự kiến: 100.000đ. Ngân sách marketing tháng 12 là 10 triệu đồng. Khách hàng mục tiêu: sinh viên 18–25 tuổi.");
  assert.equal(c.length, 3);
  assert.equal(c[0].value, "100000"); assert.deepEqual(c[0].qual, ["dự kiến"]);
  assert.equal(c[1].value, "10000000"); assert.equal(c[1].period, "thang 12");
  assert.equal(c[2].value, "18-25"); assert.equal(c[2].unit, "tuổi");
});

test("F09 lệch số liệu: cùng giá bán dự kiến nhưng 100.000đ ≠ 150.000đ → cảnh báo, có bằng chứng hai phía", () => {
  const r = crossIssues({ me: C4, others: [C3], facts: [{ name: "Giá bán dự kiến", value: "100.000đ" }] });
  const x = r.find(i => i.type === "conflict");
  assert.ok(x);
  assert.equal(x.evidence[0].shown, "150.000đ");
  assert.equal(x.evidence[1].shown, "100.000đ");
  assert.equal(x.evidence[1].who, "Chi");
  assert.match(x.basis, /100\.000đ/);
});

test("F09 không báo nhầm: giá hiện tại ≠ giá dự kiến; ngân sách marketing ≠ tổng ngân sách; tháng khác nhau", () => {
  const a = { taskId: "a", title: "A", text: "Giá bán hiện tại: 120.000đ. Ngân sách marketing tháng 12 là 10 triệu đồng." };
  const b = { taskId: "b", title: "B", text: "Giá bán dự kiến: 100.000đ. Tổng ngân sách dự án là 15 triệu đồng. Ngân sách marketing tháng 11 là 15 triệu đồng." };
  assert.equal(crossIssues({ me: a, others: [b] }).filter(i => i.type === "conflict").length, 0);
  const c = { taskId: "c", title: "C", text: "Ngân sách marketing tháng 12 là 15 triệu đồng." };
  assert.equal(crossIssues({ me: a, others: [c] }).filter(i => i.type === "conflict").length, 1, "cùng tháng 12 → mâu thuẫn");
});

test("F09 trùng đoạn thật thì báo, chỉ chung từ khoá SWOT thì không", () => {
  const para = "Điểm mạnh lớn nhất của cửa hàng là danh mục ốp lưng độc quyền do nhóm tự thiết kế, giá thành hợp lý và đội ngũ tư vấn trực tuyến phản hồi nhanh trong vòng năm phút cho mọi khách hàng.";
  const me = { taskId: "m", title: "SWOT – Bình", text: para };
  const same = { taskId: "o", title: "SWOT – Dũng", who: "Dũng", text: `Mở đầu khác.\n${para.replace("năm phút", "5 phút")}` };
  const kw = { taskId: "k", title: "Lý thuyết", text: "Mô hình SWOT gồm điểm mạnh, điểm yếu, cơ hội và thách thức; điểm mạnh là yếu tố nội bộ doanh nghiệp có thể kiểm soát, còn cơ hội đến từ môi trường bên ngoài doanh nghiệp đang hoạt động." };
  assert.equal(crossIssues({ me, others: [same] }).filter(i => i.type === "duplicate").length, 1);
  assert.equal(crossIssues({ me, others: [kw] }).filter(i => i.type === "duplicate").length, 0);
});

test("F09 thiếu mạch liên kết với phần cần đầu vào và lệch phạm vi theo bộ khung chung", () => {
  const filler = " Nội dung phân tích được trình bày chi tiết theo từng bước để người đọc dễ theo dõi.".repeat(8);
  const research = { taskId: "r", title: "Khách hàng", who: "Bình", text: `Kết quả khảo sát cho thấy khách hàng ưu tiên độ bền sản phẩm hơn giá rẻ.${filler}` };
  const mkt = { taskId: "m", title: "Chiến lược marketing", text: `Chiến lược tập trung giảm giá mạnh trên TikTok Shop để kéo đơn hàng.${filler}` };
  const frame = { goal: "Kế hoạch kinh doanh cho thị trường Việt Nam", chapters: [{ key: "C1", taskId: "r", title: "Khách hàng", dependsOn: [] }, { key: "C2", taskId: "m", title: "Chiến lược marketing", dependsOn: ["C1"] }] };
  const r = crossIssues({ me: mkt, others: [research], frame });
  assert.ok(r.some(i => i.type === "link"), "chiến lược chưa dựa trên kết luận về độ bền");
  const ok = crossIssues({ me: { ...mkt, text: `Vì khách hàng ưu tiên độ bền sản phẩm, chiến lược nhấn mạnh bảo hành.${filler}` }, others: [research], frame });
  assert.ok(!ok.some(i => i.type === "link"));
  const us = crossIssues({ me: { ...mkt, text: `Thị trường Hoa Kỳ rất lớn. Người tiêu dùng Hoa Kỳ chi nhiều cho phụ kiện.${filler}` }, others: [], frame });
  assert.ok(us.some(i => i.type === "scope"));
});

test("F09 số liệu cũ và quản lý cảnh báo: bác bỏ, đã gửi yêu cầu, chỉ đóng khi kiểm tra lại không còn", () => {
  const facts = [{ name: "Số người khảo sát", value: "180 người", history: [{ value: "150 người" }, { value: "180 người" }] }];
  const r = crossIssues({ me: { taskId: "x", title: "X", text: "Số người khảo sát là 150 người, phần lớn là sinh viên." }, facts });
  assert.ok(r.some(i => i.type === "stale"));
  const issues = [{ key: "a", title: "A" }, { key: "b", title: "B" }];
  const st = reviewState(issues, { a: { state: "dismissed", note: "Khác kỳ" }, b: { state: "sent" }, c: { state: "sent", title: "C" } });
  assert.deepEqual(st.open.map(i => i.key), ["b"]);
  assert.ok(st.open[0].sent);
  assert.equal(st.dismissed[0].note, "Khác kỳ");
  assert.deepEqual(st.fixed.map(i => i.key), ["c"]);
});

test("F09 liên kết: nhắc chung 'khách hàng', 'sản phẩm' không đủ – phải nhắc ý chính của kết luận", () => {
  const filler = " Nội dung phân tích được trình bày chi tiết theo từng bước để người đọc dễ theo dõi.".repeat(8);
  const research = { taskId: "r", title: "Khách hàng", who: "Lan", text: `Kết quả khảo sát cho thấy khách hàng ưu tiên độ bền sản phẩm hơn giá rẻ, phần lớn sẵn sàng trả thêm nếu có bảo hành.${filler}` };
  const mkt = { taskId: "m", title: "Chiến lược", text: `Chiến lược tập trung giảm giá mạnh cho khách hàng, mỗi sản phẩm giảm 30% và quảng cáo mức giá rẻ nhất thị trường.${filler}` };
  const frame = { goal: "Kế hoạch kinh doanh", chapters: [{ key: "C1", taskId: "r", title: "Khách hàng", dependsOn: [] }, { key: "C2", taskId: "m", title: "Chiến lược", dependsOn: ["C1"] }] };
  assert.ok(crossIssues({ me: mkt, others: [research], frame }).some(i => i.type === "link"));
});
