// Bắt đầu bài nhóm trong 1 phút: đọc đề bài (dán vào) → kế hoạch nháp các PHẦN làm song song + 1 việc ghép bài cuối.
// Quy tắc cố định (không phải AI): tìm mục đánh số / gạch đầu dòng trong đề, nhận loại bài, hạn nộp, số người, yêu cầu trình bày.
// Không đọc được mục nào → dùng khung phần theo loại bài. Người tạo luôn xem và sửa trước khi tạo nhóm.
import { addDays, daysBetween, midpoint, todayStr } from "./date.js";

export const KINDS = ["Tiểu luận", "Báo cáo", "Thuyết trình", "Dự án"];

// Khung phần mặc định – các phần làm SONG SONG (mỗi người một phần), ghép ở bước cuối
const FRAME = {
  "Tiểu luận": [["Mở đầu & lý do chọn đề tài", "Đặt vấn đề, mục tiêu, phạm vi"], ["Cơ sở lý thuyết", "Khái niệm, mô hình, nguồn trích dẫn"], ["Phân tích thực trạng", "Số liệu, bảng / biểu đồ có nguồn"], ["Giải pháp & đề xuất", "Giải pháp dựa trên phần phân tích"], ["Kết luận & tài liệu tham khảo", "Kết luận, danh mục tài liệu APA"]],
  "Báo cáo": [["Tổng quan & mục tiêu", "Bối cảnh, mục tiêu báo cáo"], ["Phương pháp thực hiện", "Cách thu thập, xử lý dữ liệu"], ["Kết quả", "Bảng số liệu, biểu đồ"], ["Thảo luận", "Giải thích kết quả, hạn chế"], ["Kết luận & kiến nghị", "Kết luận, kiến nghị, tài liệu tham khảo"]],
  "Thuyết trình": [["Mở đầu & giới thiệu", "Slide mở đầu + lời nói"], ["Nội dung chính 1", "Slide + kịch bản nói"], ["Nội dung chính 2", "Slide + kịch bản nói"], ["Nội dung chính 3", "Slide + kịch bản nói"], ["Kết luận & hỏi đáp", "Slide kết + câu hỏi dự kiến"]],
  "Dự án": [["Xác định vấn đề & người dùng", "Mô tả vấn đề, khách hàng mục tiêu"], ["Nghiên cứu đối thủ / thị trường", "Bảng so sánh có nguồn"], ["Giải pháp", "Tài liệu mô tả giải pháp"], ["Bản mẫu / sản phẩm", "Link prototype hoặc sản phẩm"], ["Kiểm thử & báo cáo kết quả", "Kết quả khảo sát / thử nghiệm"]]
};
const FINAL = { "Thuyết trình": ["Ghép slide & tập dượt", "Slide hoàn chỉnh + buổi tập"], default: ["Ghép bài, kiểm tra & nộp", "Bản hoàn chỉnh đúng yêu cầu, đã đọc lại"] };

const norm = s => String(s || "").normalize("NFC");
const low = s => norm(s).toLowerCase();

export function detectKind(text) {
  const t = low(text);
  if (/thuyết trình|slide|powerpoint|present/.test(t)) return "Thuyết trình";
  if (/dự án|project|prototype|sản phẩm mẫu|khởi nghiệp|startup|app\b|ứng dụng/.test(t)) return "Dự án";
  if (/báo cáo|report|thực tập|thí nghiệm|khảo sát/.test(t)) return "Báo cáo";
  return "Tiểu luận";
}

/** Hạn nộp: ngày (dd/mm hoặc dd/mm/yyyy, dd-mm…) gần chữ "hạn / nộp / deadline" nhất; ngày phải ở tương lai. */
export function detectDeadline(text, today = todayStr()) {
  const t = norm(text);
  const year = Number(today.slice(0, 4));
  const found = [];
  const re = /(?<![\d/])(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{2,4}))?(?![\d/])/g;
  let m;
  while ((m = re.exec(t))) {
    const d = Number(m[1]), mo = Number(m[2]);
    let y = m[3] ? Number(m[3]) : year;
    if (y < 100) y += 2000;
    if (d < 1 || d > 31 || mo < 1 || mo > 12) continue;
    let iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (!m[3] && iso < today) iso = `${y + 1}${iso.slice(4)}`; // "15/1" khi đang tháng 11 → năm sau
    if (Number.isNaN(Date.parse(iso)) || iso <= today) continue;
    const before = low(t.slice(Math.max(0, m.index - 40), m.index));
    found.push({ iso, near: /hạn|nộp|deadline|due|trước ngày|thời hạn/.test(before) });
  }
  return (found.find(f => f.near) || found[0])?.iso || "";
}

export function detectSize(text) {
  const m = low(text).match(/nhóm\s*(?:từ\s*)?(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s*(?:người|thành viên|sv|sinh viên|bạn)/);
  if (!m) return 0;
  const n = Number(m[2] || m[1]);
  return n >= 2 && n <= 12 ? n : 0;
}

// Dòng là YÊU CẦU trình bày / nộp bài (không phải một phần nội dung)
const REQ = /font|cỡ chữ|size|giãn dòng|lề|số trang|trang a4|định dạng|trích dẫn|apa|harvard|nộp (qua|bản|file)|nộp bài|hạn nộp|deadline|thời hạn|file (word|pdf)|đặt tên file|đạo văn|turnitin|tối thiểu|tối đa|không quá|thời lượng|điểm|thang điểm|rubric|tiêu chí chấm/;
const MARK = /^\s*(?:(?:phần|chương|mục|câu|nội dung|ý)\s*([0-9]+|[ivx]+)\s*[:.)\-–]?|([ivx]+)[.)]|(\d{1,2})[.)](?!\d)|([a-hđ])[.)]|[-•*+–▪●◦])\s*(.+)$/i;
const tidy = s => norm(s).replace(/\s+/g, " ").replace(/[:;,.\s]+$/, "").trim();

/**
 * Đọc đề bài → { title, kind, deadline, size, parts:[{title, expectedOutput}], requirements:[…], source: "brief" | "frame" }
 * Chỉ lấy mục cấp cao nhất: ưu tiên "Phần/Chương", rồi số La Mã, rồi số 1. 2., rồi a) b), cuối cùng gạch đầu dòng.
 */
export function parseBrief(text, today = todayStr()) {
  const raw = norm(text).replace(/\r/g, "");
  const lines = raw.split("\n").map(l => l.trim()).filter(Boolean);
  const kind = detectKind(raw);
  const deadline = detectDeadline(raw, today);
  const size = detectSize(raw);
  const first = lines.find(l => !MARK.test(l) || /^(đề|chủ đề|tên đề)/i.test(l)) || "";
  const title = tidy(first.replace(/^(đề bài|đề tài|chủ đề|tên đề tài|tên bài|yêu cầu)\s*[:\-–]\s*/i, "")).slice(0, 80);
  const levels = { named: [], roman: [], num: [], alpha: [], bullet: [] };
  const requirements = [];
  for (const l of lines) {
    const m = l.match(MARK);
    if (!m) { if (REQ.test(low(l)) && l.length <= 160) requirements.push(tidy(l)); continue; }
    const body = tidy(m[5]);
    if (!body || body.length < 3) continue;
    if (REQ.test(low(body))) { requirements.push(body); continue; }
    const lvl = m[1] ? "named" : m[2] ? "roman" : m[3] ? "num" : m[4] ? "alpha" : "bullet";
    levels[lvl].push(body);
  }
  const pick = ["named", "roman", "num", "alpha", "bullet"].map(k => levels[k]).find(a => a.length >= 2) || [];
  const seen = new Set();
  const fromBrief = pick.filter(p => { const k = low(p); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, 10).map(p => ({ title: p.length > 70 ? `${p.slice(0, 67).trim()}…` : p, expectedOutput: "" }));
  const parts = fromBrief.length >= 2 ? fromBrief : FRAME[kind].map(([t, o]) => ({ title: t, expectedOutput: o }));
  return { title, kind, deadline, size, parts, requirements: [...new Set(requirements)].slice(0, 8), source: fromBrief.length >= 2 ? "brief" : "frame" };
}

export const framePlan = kind => ({ title: "", kind, deadline: "", size: 0, parts: (FRAME[kind] || FRAME["Tiểu luận"]).map(([t, o]) => ({ title: t, expectedOutput: o })), requirements: [], source: "frame" });
export const finalOf = kind => FINAL[kind] || FINAL.default;

/**
 * Kế hoạch → việc nháp để tạo nhóm. Các phần CHƯA CÓ NGƯỜI NHẬN (assigneeId "") để thành viên tự chọn qua link mời;
 * phần người tạo chọn (mine) giao luôn cho người tạo. Việc ghép bài cuối giao người tạo, chờ mọi phần xong.
 * Hạn phần = ~75% quãng tới hạn an toàn (còn thời gian ghép), ghép bài = hạn an toàn.
 */
// Dự án đề tài: lý do + bước bắt đầu của mục được lưu vào mô tả việc để người nhận mở ra là biết làm gì trước
const describePart = p => [p.why && tidy(p.why) && `Vì sao cần làm: ${tidy(p.why)}.`, p.firstStep && tidy(p.firstStep) && `Bắt đầu từ đâu: ${tidy(p.firstStep)}.`].filter(Boolean).join("\n");

export function planToDrafts({ parts, kind, deadline, bufferDays = 2, leaderId, mine = -1, final = null, today = todayStr() }) {
  const safe = addDays(deadline, -(Number(bufferDays) || 0)) > today ? addDays(deadline, -(Number(bufferDays) || 0)) : deadline;
  const span = Math.max(daysBetween(today, safe), 1);
  const partDue = addDays(today, Math.max(1, Math.min(span - 1, Math.round(span * 0.75))));
  const list = parts.map((p, i) => ({ ...p, i })).filter(p => tidy(p.title)); // giữ chỉ số gốc để "phần tôi làm" không lệch khi có dòng trống
  const drafts = list.map((p, k) => ({
    key: k, title: tidy(p.title), expectedOutput: tidy(p.expectedOutput) || "Phần bài viết hoàn chỉnh, có nguồn trích dẫn", description: describePart(p), assigneeId: p.i === mine ? leaderId : "",
    dueDate: partDue, checkpointDate: midpoint(today, partDue), priority: "medium", dependsOnIndex: [], selfClaim: p.i === mine
  }));
  const [ft, fo] = final || finalOf(kind);
  drafts.push({ key: list.length, title: ft, expectedOutput: fo, assigneeId: leaderId, dueDate: safe, checkpointDate: "", priority: "high", dependsOnIndex: list.map((_, i) => i), final: true });
  return drafts;
}
