// Dự án đề tài: đọc đề → các MỤC NHỎ giúp sinh viên tự tư duy, không làm hộ.
// Mỗi mục trả lời 3 câu: Vì sao cần làm? · Bắt đầu từ đâu? · Bạn cần nộp gì?
// ONTA chỉ ra quyết định sinh viên cần tự đưa ra và một cách để bắt đầu; nhóm sửa lại cho sát đề rồi mới chốt.
// Quy tắc cố định (không gọi AI): nhận dạng đề tác động / giải pháp / phân tích; đề đã chia mục sẵn thì giữ mục của giảng viên.
import { parseBrief } from "./briefPlan.js";
import { todayStr } from "./date.js";

const norm = s => String(s || "").normalize("NFC");
const low = s => norm(s).toLowerCase();
const tidy = s => norm(s).replace(/\s+/g, " ").replace(/^[\s"“”'‘’(]+|[\s"“”'‘’:;,.!?]+$/g, "").trim();
const cap = (s, n = 60) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s);
const up = s => (s ? s[0].toLocaleUpperCase("vi") + s.slice(1) : s);
const part = (title, why, firstStep, expectedOutput) => ({ title: up(title), why: up(why), firstStep: up(firstStep), expectedOutput: up(expectedOutput) });

/** Câu tên đề tài: dòng "Đề tài: …" nếu có, không thì dòng đầu tiên. */
export function topicLine(text) {
  const lines = norm(text).replace(/\r/g, "").split("\n").map(l => l.trim()).filter(Boolean);
  const named = lines.find(l => /^(đề tài|tên đề tài|chủ đề|đề bài|tên đề)\s*[:\-–]/i.test(l));
  const line = (named || lines[0] || "").replace(/^(đề tài|tên đề tài|chủ đề|đề bài|tên đề)\s*[:\-–]\s*/i, "");
  return tidy(line.split(/(?<=[.!?])\s/)[0] || line);
}

// "… của Z tại W (giai đoạn …)" → tách đối tượng, nơi, thời gian ra khỏi phần đuôi
function splitTail(rest) {
  let s = ` ${tidy(rest)} `;
  let time = null, place = null, who = null;
  const t = s.match(/\s((?:trong\s+)?(?:giai đoạn|thời kỳ|từ năm|năm)\s+\d.*?)\s$/i);
  if (t) { time = tidy(t[1]); s = s.slice(0, t.index) + " "; }
  const p = s.match(/\s(?:tại|ở)\s+(.+?)\s$/i);
  if (p) { place = tidy(p[1]); s = s.slice(0, p.index) + " "; }
  const w = s.match(/\s(?:của|đối với|trong)\s+(.+?)\s$/i);
  if (w) { who = tidy(w[1]); s = s.slice(0, w.index) + " "; }
  return { main: tidy(s), who, place, time };
}

/** Nhận dạng đề. Trả { type, factor, outcome, population, place, time, object } – giá trị nào không có trong đề là null. */
export function readTopic(topic) {
  const t = tidy(topic);
  const fac = t.match(/^(?:.*?\b)?(?:các|những)\s+(?:nhân tố|yếu tố)\s+(?:ảnh hưởng|tác động)\s+(?:đến|tới|lên)\s+(.+)$/i);
  if (fac) {
    const { main: outcome, who, place, time } = splitTail(fac[1]);
    if (outcome) return { type: "factors", factor: null, outcome, population: who, place, time, object: null };
  }
  const rel = t.match(/^(?:.*?\b)?(?:tác động|ảnh hưởng|tác dụng|vai trò)\s+(?:của\s+)?(.+?)\s+(?:đến|tới|lên|đối với|trong)\s+(.+)$/i);
  if (rel) {
    const factor = splitTail(rel[1]).main;
    const { main: outcome, who, place, time } = splitTail(rel[2]);
    if (factor && outcome) {
      const many = /^(?:các|những)?\s*(?:nhân tố|yếu tố)\b/i.test(factor);
      return { type: many ? "factors" : "relationship", factor: many ? null : factor, outcome, population: who, place, time, object: null };
    }
  }
  const sol = t.match(/^(?:một số\s+|các\s+)?(giải pháp|biện pháp|đề xuất|nâng cao|cải thiện|hoàn thiện|phát triển|đẩy mạnh|tăng cường)\s+(.+)$/i);
  if (sol) {
    const { main, who, place, time } = splitTail(sol[2].replace(/^(?:nhằm|để)\s+/i, "").replace(/^(?:nâng cao|cải thiện|hoàn thiện|phát triển|đẩy mạnh|tăng cường)\s+/i, ""));
    return { type: "solution", factor: null, outcome: null, population: who, place, time, object: main };
  }
  const ana = t.match(/^(?:nghiên cứu|phân tích|đánh giá|tìm hiểu|thực trạng)\s+(?:về\s+|thực trạng\s+)?(.+)$/i);
  if (ana) {
    const { main, who, place, time } = splitTail(ana[1]);
    return { type: "analysis", factor: null, outcome: null, population: who, place, time, object: main };
  }
  return { type: "general", factor: null, outcome: null, population: null, place: null, time: null, object: t || null };
}

/** Đề có ra lệnh về cách lấy dữ liệu không? Chỉ nhận câu ra lệnh rõ ràng, trả nguyên văn câu đó. */
export function methodRule(text) {
  const m = norm(text).match(/(?:chỉ\s+(?:được\s+)?(?:sử dụng|dùng)|bắt buộc\s+(?:sử dụng|dùng|thực hiện)|phương pháp\s*:)\s*(dữ liệu thứ cấp|khảo sát|phỏng vấn)[^.\n]*/i);
  if (!m) return null;
  const id = /thứ cấp/i.test(m[1]) ? "secondary" : /phỏng vấn/i.test(m[1]) ? "interview" : "survey";
  return { id, quote: tidy(m[0]) };
}

// Gợi ý cách đo theo loại kết quả – chỉ là điểm bắt đầu, nhóm tự chọn
function measureHint(outcome) {
  const y = low(outcome);
  if (/năng suất/.test(y)) return "Chọn một công việc cụ thể rồi cân nhắc đo thời gian xử lý hoặc số việc hoàn thành.";
  if (/doanh thu|lợi nhuận|hiệu quả (hoạt động|kinh doanh)|kết quả kinh doanh|tài chính/.test(y)) return "Cân nhắc doanh thu, lợi nhuận, chi phí hoặc số khách hàng, rồi chọn chỉ số mà doanh nghiệp nhóm tiếp cận được có công bố hoặc chịu chia sẻ.";
  if (/hài lòng|trải nghiệm|chất lượng dịch vụ/.test(y)) return "Tìm một thang đo mức độ hài lòng đã dùng trong nghiên cứu trước và xem nó gồm những câu hỏi nào.";
  if (/ý định|quyết định|hành vi|thói quen/.test(y)) return "Tìm thang đo ý định hoặc hành vi trong một nghiên cứu trước, rồi xem có dùng được cho đối tượng của nhóm không.";
  if (/kết quả học tập|điểm|thành tích/.test(y)) return "Cân nhắc điểm trung bình học kỳ hoặc mức tự đánh giá của sinh viên, và ghi rõ nhóm lấy được số liệu bằng cách nào.";
  if (/động lực|gắn kết|lòng trung thành|cam kết|sự hài lòng trong công việc/.test(y)) return "Tìm một thang đo đã được kiểm định trong nghiên cứu trước và ghi lại các câu hỏi của thang đo đó.";
  return `Liệt kê 2–3 cách có thể đo ${outcome}, rồi chọn cách phù hợp với đối tượng nhóm đã chốt.`;
}

function scopePart(r, topicNoun) {
  const subject = r.population || (r.outcome ? null : r.place);
  if (!subject) {
    return r.outcome
      ? part("Chốt đối tượng và công việc cần nghiên cứu", `Đề nói về ${r.outcome} nhưng chưa nói ${r.outcome} của ai, trong công việc gì.`, "Ghi nhóm người nhóm có thể tiếp cận và chọn một loại công việc để nghiên cứu.", "Đối tượng nghiên cứu, loại công việc đã chọn và lý do nhóm tiếp cận được.")
      : part("Chốt đối tượng và phạm vi của bài", `Đề nói về ${topicNoun} nhưng chưa nói ở đâu, với ai. Phạm vi quá rộng thì không tìm đủ số liệu.`, "Ghi những nơi hoặc nhóm người nhóm có thể tiếp cận, rồi chọn một phạm vi vừa sức.", "Đối tượng, khu vực, thời gian nhóm chọn và lý do chọn.");
  }
  const where = r.population && r.place ? ` tại ${r.place}` : "";
  const missing = r.time ? "theo ngành, khu vực hay bộ phận nào" : "theo ngành, khu vực, bộ phận hay khoảng thời gian nào";
  return part(cap(`Chốt phạm vi: ${subject}${where}`, 70), `Đề đã nêu ${subject}${where}, nhưng phạm vi vẫn rộng. Nhóm cần tự giới hạn ${missing} để tìm đủ số liệu.`, "Liệt kê các cách thu hẹp phạm vi, rồi chọn cách giúp nhóm tiếp cận được người hoặc số liệu.", "Phạm vi cụ thể nhóm chọn và lý do chọn.");
}

function relationshipParts(r, rule) {
  const out = [scopePart(r)];
  if (r.type === "factors") {
    out.push(part(`Chọn các yếu tố sẽ xét đến ${r.outcome}`, `Đề hỏi những yếu tố nào ảnh hưởng đến ${r.outcome} nhưng không nói trước yếu tố nào. Nhóm phải tự chọn và có căn cứ.`, "Đọc 2–3 nghiên cứu cùng chủ đề, ghi lại các yếu tố họ đã xét và chọn những yếu tố hợp với đối tượng của nhóm.", "Danh sách yếu tố nhóm chọn, mỗi yếu tố kèm nguồn đã dùng nó."));
  } else {
    const two = r.factor.split(/\s+(?:và|cùng)\s+/i).map(tidy).filter(Boolean);
    out.push(two.length === 2
      ? part(cap(`Làm rõ ${two[0]} và ${two[1]}`, 70), `Đề nhắc đến cả hai. Nhóm cần làm rõ sẽ xem ${two[1]} là một phần của ${two[0]} hay phân tích riêng.`, "Tìm một tài liệu liên quan, ghi lại cách tài liệu định nghĩa hai nội dung và đề xuất cách hiểu cho bài nhóm.", "Định nghĩa ngắn của từng nội dung kèm nguồn, và cách nhóm sẽ dùng chúng trong bài.")
      : part(cap(`Làm rõ ${r.factor} trong bài nghĩa là gì`, 70), `${r.factor} có nhiều cách hiểu. Nếu không thống nhất từ đầu, mỗi người sẽ viết theo một nghĩa.`, `Tìm một tài liệu định nghĩa ${r.factor}, ghi lại định nghĩa và chọn những biểu hiện cụ thể nhóm sẽ xem xét.`, "Định nghĩa nhóm dùng kèm nguồn, và danh sách biểu hiện cụ thể sẽ xét."));
  }
  out.push(part(cap(`Chọn cách đo ${r.outcome}`, 70), `Đề nói đến ${r.outcome} nhưng chưa xác định sẽ đo bằng chỉ số nào.`, measureHint(r.outcome), "Một chỉ số nhóm chọn, lý do chọn và nơi có thể lấy dữ liệu."));
  const effect = r.factor ? `tác động của ${r.factor} đến ${r.outcome}` : `các yếu tố ảnh hưởng đến ${r.outcome}`;
  if (rule?.id === "secondary") out.push(part("Tìm bộ dữ liệu có sẵn đo được chỉ số đã chọn", `Đề yêu cầu: “${rule.quote}”. Nhóm không tự khảo sát nên phải chắc có dữ liệu trước khi viết.`, "Ghi các nguồn có thể có số liệu (báo cáo, cơ sở dữ liệu, tổng cục thống kê…), mở bảng mô tả biến và đối chiếu với chỉ số đã chọn.", "Nguồn dữ liệu kèm phạm vi, thời gian và danh sách biến dùng được."));
  else if (rule) out.push(part(rule.id === "interview" ? "Lên danh sách người phỏng vấn và câu hỏi" : "Kiểm tra nhóm khảo sát được ai, bao nhiêu người", `Đề yêu cầu: “${rule.quote}”. Kết luận về ${effect} chỉ đứng được nếu hỏi đúng người.`, rule.id === "interview" ? "Ghi tên những người nhóm hẹn được và soạn 3–5 câu hỏi bám chỉ số đã chọn." : "Ghi kênh nhóm gửi được bảng hỏi tới đúng đối tượng và ước lượng số người trả lời.", rule.id === "interview" ? "Danh sách người phỏng vấn, lịch hẹn và bộ câu hỏi nháp." : "Kênh khảo sát, số người dự kiến và câu hỏi nháp cho chỉ số đã chọn."));
  else out.push(part("Kiểm tra nhóm có dữ liệu để trả lời câu hỏi không", `Kết luận về ${effect} phụ thuộc vào dữ liệu và cách nghiên cứu.`, "Đối chiếu chỉ số đã chọn với dữ liệu nhóm có thể tiếp cận, rồi quyết định hướng thu thập: tự khảo sát hay dùng dữ liệu có sẵn.", "Nguồn dữ liệu, cách thu thập và việc cần làm nếu không lấy được."));
  return out;
}

function solutionParts(r) {
  const x = r.object;
  return [
    scopePart(r, x),
    part("Xác định vấn đề cụ thể cần cải thiện", `Đề muốn giải pháp cho ${x}, nhưng chưa nói đang yếu ở điểm nào. Giải pháp chỉ đúng khi trúng vấn đề.`, `Ghi 2–3 biểu hiện cho thấy ${x} đang chưa tốt, rồi chọn một vấn đề chính.`, "Vấn đề chính nhóm chọn và biểu hiện cho thấy vấn đề đó có thật."),
    part("Tìm số liệu cho thấy thực trạng", "Nếu không có số liệu, phần thực trạng chỉ là nhận xét cảm tính và giải pháp thiếu căn cứ.", "Tìm một báo cáo, số liệu công bố hoặc khảo sát nhỏ nói về vấn đề đã chọn.", "Bảng số liệu hoặc dẫn chứng kèm nguồn và năm."),
    part("Tìm nguyên nhân của vấn đề", "Mỗi giải pháp phải nhắm vào một nguyên nhân. Thiếu bước này, giải pháp dễ thành lời khuyên chung chung.", "Từ số liệu thực trạng, liệt kê các nguyên nhân có thể và đánh dấu nguyên nhân có bằng chứng.", "Danh sách nguyên nhân, mỗi nguyên nhân kèm bằng chứng.")
  ];
}

function analysisParts(r) {
  const x = r.object;
  return [
    scopePart(r, x),
    part("Chọn khung hoặc tiêu chí để phân tích", `Phân tích ${x} cần tiêu chí rõ ràng thì các phần mới khớp nhau và so sánh được.`, "Tìm một mô hình hoặc bộ tiêu chí trong giáo trình, tài liệu môn học hợp với đề, rồi ghi lại các tiêu chí.", "Khung hoặc tiêu chí nhóm dùng, kèm nguồn và lý do chọn."),
    part("Tìm số liệu cho từng tiêu chí", "Mỗi nhận định trong bài cần có số liệu hoặc dẫn chứng đi kèm.", "Với mỗi tiêu chí, ghi một nguồn có thể có số liệu và thử lấy một con số đầu tiên.", "Bảng tiêu chí – số liệu – nguồn."),
    part("Xác định kết luận đề muốn nhóm đưa ra", "Phân tích xong phải trả lời được câu hỏi của đề, không chỉ mô tả.", "Viết lại đề thành một câu hỏi, rồi ghi câu trả lời nhóm dự đoán để kiểm chứng.", "Câu hỏi chính của bài và câu trả lời dự kiến.")
  ];
}

function generalParts(topic) {
  const x = cap(topic || "đề tài", 50);
  return [
    part("Viết lại đề thành câu hỏi cần trả lời", `Đề “${x}” chưa nói rõ bài phải trả lời câu hỏi gì. Có câu hỏi thì mới biết phần nào cần làm.`, "Gạch chân các từ khóa trong đề, rồi viết một câu hỏi chính và 2–3 câu hỏi nhỏ.", "Câu hỏi chính và các câu hỏi nhỏ của bài."),
    part("Làm rõ các khái niệm chính", "Mỗi người hiểu một nghĩa thì các phần ghép lại sẽ không khớp.", "Chọn 2–3 khái niệm trong đề, tìm định nghĩa trong giáo trình hoặc một tài liệu đáng tin.", "Định nghĩa ngắn từng khái niệm kèm nguồn."),
    part("Chốt đối tượng và phạm vi", "Phạm vi quá rộng thì không tìm đủ dữ liệu và bài sẽ dàn trải.", "Ghi những đối tượng, khu vực nhóm có thể tìm hiểu được, rồi chọn một phạm vi vừa sức.", "Đối tượng, khu vực, thời gian nhóm chọn và lý do."),
    part("Tìm nguồn và dữ liệu cho câu hỏi chính", "Bài cần bằng chứng để trả lời câu hỏi, không chỉ ý kiến của nhóm.", "Tìm 2 nguồn liên quan trực tiếp đến câu hỏi chính và ghi lại thông tin nào dùng được.", "Danh sách nguồn, mỗi nguồn kèm ý dùng được cho bài.")
  ];
}

// Mục giảng viên đã chia sẵn trong đề: giữ nguyên, chỉ thêm cách bắt đầu
const teacherPart = p => part(p.title, "Giảng viên yêu cầu mục này trong đề.", "Đọc lại câu yêu cầu của mục trong đề và gạch ra những ý bắt buộc phải có.", `Bản nháp mục “${cap(p.title, 50)}” trả lời đủ các ý đề yêu cầu.`);

const FINALS = {
  relationship: ["Chốt hướng nghiên cứu của nhóm", "Câu hỏi nghiên cứu, đối tượng, chỉ số và nguồn dữ liệu cả nhóm đã thống nhất"],
  factors: ["Chốt hướng nghiên cứu của nhóm", "Đối tượng, các yếu tố, cách đo và nguồn dữ liệu cả nhóm đã thống nhất"],
  solution: ["Chốt vấn đề, nguyên nhân và hướng giải pháp", "Một trang tóm tắt vấn đề, nguyên nhân có bằng chứng và hướng giải pháp nhóm thống nhất"],
  analysis: ["Chốt khung phân tích và câu hỏi của bài", "Tiêu chí, nguồn số liệu và câu hỏi chính cả nhóm đã thống nhất"],
  general: ["Chốt hướng làm bài của nhóm", "Câu hỏi chính, phạm vi và nguồn cả nhóm đã thống nhất"]
};

const LABEL = { relationship: "Nghiên cứu tác động", factors: "Nghiên cứu các yếu tố ảnh hưởng", solution: "Đề xuất giải pháp", analysis: "Phân tích – đánh giá", general: "Đề tài chung" };

/**
 * Đề bài → kế hoạch nháp cho Dự án đề tài.
 * { name, kind, deadline, size, requirements, source: "teacher" | "topic", read: {type, label, facts:[[nhãn, giá trị]]}, rule, parts:[{title, why, firstStep, expectedOutput}], final:[tên, đầu ra] | null }
 */
export function planFromBrief(text, today = todayStr()) {
  const base = parseBrief(text, today);
  const topic = topicLine(text);
  const r = readTopic(topic);
  const rule = methodRule(text);
  const facts = [["Yếu tố tác động", r.factor], ["Kết quả cần đo", r.outcome], ["Đối tượng", r.population], ["Nơi", r.place], ["Thời gian", r.time], ["Nội dung", r.object]].filter(([, v]) => v);
  const read = { type: r.type, label: LABEL[r.type], facts };
  const common = { name: cap(topic || base.title, 80), kind: base.kind, deadline: base.deadline, size: base.size, requirements: base.requirements, read, rule };
  if (base.source === "brief") return { ...common, source: "teacher", parts: base.parts.map(teacherPart), final: null };
  const parts = r.type === "relationship" || r.type === "factors" ? relationshipParts(r, rule)
    : r.type === "solution" ? solutionParts(r) : r.type === "analysis" ? analysisParts(r) : generalParts(topic);
  return { ...common, source: "topic", parts, final: FINALS[r.type] };
}
