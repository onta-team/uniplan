// F08 – AI Planning & Cổng chốt Bộ khung chung (gói Pro).
// Mỗi phần trong kế hoạch thành một việc thật có sẵn đầu mục F07 (cần làm · đầu ra · tài liệu đầu vào), hạn, mốc nháp, phụ thuộc.
// Mã yêu cầu (R01…) và khoá phần (C1…) chỉ dùng nội bộ để nối dữ liệu – giao diện không hiện.
// 5 công đoạn: (1) trích xuất yêu cầu từ đề bài, (2) phân tích rubric, (3) dàn ý tổng có liên kết đầu vào → đầu ra,
// (4) việc + mốc nháp, (5) cả nhóm xác nhận bộ khung. AI chỉ ĐỀ XUẤT; mọi kế hoạch (AI hay quy tắc) đều đi qua
// validatePlan() – kiểm tra bằng logic lập trình trước khi nhóm trưởng tạo việc thật.
// Không AI (bản dùng thử, AI lỗi, hết lượt): rulePlan() dựng kế hoạch bằng quy tắc cố định từ chính đề bài.
import { parseBrief, detectDeadline } from "./briefPlan.js";
import { addDays, daysBetween, todayStr } from "./date.js";

const norm = s => String(s || "").normalize("NFC");
const low = s => norm(s).toLowerCase();
const fold = s => low(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");
const tidy = s => norm(s).replace(/\s+/g, " ").replace(/^[\s,;:.\-–•]+|[\s,;:.]+$/g, "").trim();
const words = s => fold(s).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w));
const STOP = new Set(["cua", "cho", "va", "cac", "voi", "trong", "theo", "mot", "nhung", "duoc", "phan", "tich", "bao", "cao", "gom", "the", "and", "for", "nhom"]);

export const REQ_TYPES = {
  goal: "Mục tiêu",
  content: "Nội dung bắt buộc",
  method: "Phương pháp",
  format: "Quy cách",
  evidence: "Căn cứ"
};

const cap1 = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const sentences = text => norm(text).replace(/\r/g, "").split(/(?<=[.!?;])\s+|\n+/).map(tidy).filter(s => s.length > 2);

/** Tách danh sách nội dung viết liền trong câu: “Báo cáo gồm phân tích thị trường, khách hàng, đối thủ… và đánh giá hiệu quả.” */
export function listedContents(text) {
  for (const s of sentences(text)) {
    const m = s.match(/(?:bao gồm|gồm có|gồm|các nội dung|các phần|nội dung chính)\s*:?\s*(.+)$/i);
    if (!m) continue;
    const items = m[1].split(/,|;|\s+và\s+|\s+cùng\s+/i).map(x => tidy(x.replace(/^(các|phần|nội dung)\s+/i, ""))).filter(x => x.length >= 3 && x.split(" ").length <= 9);
    if (items.length >= 2) {
      // “phân tích thị trường, khách hàng, đối thủ” → mục sau thiếu động từ thì mượn động từ của mục đầu
      const verb = (items[0].match(/^(phân tích|xây dựng|đánh giá|nghiên cứu|đề xuất|lập|tính toán)\s+/i) || [])[1];
      return items.map((x, i) => (i > 0 && verb && !/^(phân tích|xây dựng|đánh giá|nghiên cứu|đề xuất|lập|tính toán|kế hoạch|chiến lược)/i.test(x) ? `${verb} ${x}` : x))
        .map(x => x.charAt(0).toUpperCase() + x.slice(1)).slice(0, 10);
    }
  }
  return [];
}

/**
 * Công đoạn 1 – Trích xuất yêu cầu từ đề bài (quy tắc). Chỉ ghi những gì đề bài CÓ; thông tin không có → “chưa rõ”,
 * không tự bổ sung (VD không tự nói “khảo sát 200 người” khi đề không ghi số).
 */
export function extractRequirements(brief, today = todayStr()) {
  const text = norm(brief);
  const t = low(text);
  const parsed = parseBrief(text, today);
  const listed = listedContents(text);
  const contents = listed.length >= 2 ? listed : parsed.source === "brief" ? parsed.parts.map(p => p.title) : [];
  const ss = sentences(text);
  const goal = tidy((ss.find(s => !/^(yêu cầu|lưu ý|hạn|deadline)/i.test(s)) || parsed.title || "").replace(/^(đề bài|đề tài|chủ đề|yêu cầu)\s*[:\-–]\s*/i, "")).slice(0, 200);
  const reqs = [];
  const add = (type, text, mandatory = true) => { const x = tidy(text); if (x && !reqs.some(r => low(r.text) === low(x))) reqs.push({ id: `R${String(reqs.length + 1).padStart(2, "0")}`, type, text: x.slice(0, 200), mandatory }); };
  const goalText = cap1(tidy(goal.replace(/^(?:đề tài|đề bài|đồ án|bài tập|tiểu luận)[^–:-]{0,40}[–:-]\s*/i, "")) || goal);
  if (goalText) add("goal", goalText);
  contents.forEach(c => add("content", c));
  // Câu yêu cầu gộp nhiều vế (“Yêu cầu có dữ liệu khảo sát, nguồn tham khảo và báo cáo không quá 30 trang”) → tách từng vế rồi mới phân loại
  const clauses = ss.flatMap(s => {
    const m = s.match(/^(?:yêu cầu|cần|phải|lưu ý|bắt buộc)\s*(?:có|phải có|là)?\s*:?\s*(.+)$/i);
    return m ? m[1].split(/,|;|\s+và\s+/i).map(tidy).filter(x => x.length >= 3) : [s];
  });
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const METHOD = /khảo sát|phỏng vấn|điều tra|thực nghiệm|dữ liệu sơ cấp|bảng hỏi|survey/i;
  const FORMAT = /\d+\s*(trang|slide|phút|từ)\b|font|cỡ chữ|giãn dòng|times new roman|a4|định dạng/i;
  const EVID = /nguồn tham khảo|tài liệu tham khảo|trích dẫn|dẫn nguồn|apa|harvard|ieee|tài liệu học thuật/i;
  const isListed = s => listed.length >= 2 && /gồm/i.test(s);
  clauses.filter(s => METHOD.test(s) && !isListed(s)).slice(0, 2).forEach(s => add("method", /^(sử dụng|dùng|thực hiện|tiến hành|có)\b/i.test(s) ? cap(s.replace(/^có\s+/i, "Sử dụng ")) : `Sử dụng ${s.charAt(0).toLowerCase()}${s.slice(1)}`));
  clauses.filter(s => FORMAT.test(s) && !METHOD.test(s)).slice(0, 3).forEach(s => add("format", cap(s)));
  clauses.filter(s => EVID.test(s) && !METHOD.test(s) && !FORMAT.test(s)).slice(0, 2).forEach(s => add("evidence", /^(có|ghi|dẫn|trích)/i.test(s) ? cap(s) : `Có ${s}`));
  // Câu nhắc nhiều loại cùng lúc (“Yêu cầu có dữ liệu khảo sát, nguồn tham khảo và không quá 30 trang”) → tách thêm
  if (!reqs.some(r => r.type === "method") && /khảo sát/.test(t)) add("method", "Sử dụng dữ liệu khảo sát");
  if (!reqs.some(r => r.type === "evidence") && /nguồn tham khảo|trích dẫn/.test(t)) add("evidence", "Có nguồn tham khảo");
  const unclear = [];
  if (/khảo sát|survey/.test(t) && !/\d+\s*(người|mẫu|phiếu|sinh viên|khách hàng|đáp viên)/.test(t)) unclear.push("Số lượng người cần khảo sát");
  if (/nguồn|trích dẫn|tham khảo/.test(t) && !/apa|harvard|ieee|chicago|mla/.test(t)) unclear.push("Chuẩn trích dẫn (APA, Harvard…)");
  if (/đối thủ/.test(t) && !/\d+\s*đối thủ|(hai|ba|bốn|năm)\s+đối thủ/.test(t)) unclear.push("Số lượng đối thủ cần phân tích");
  if (/doanh nghiệp/.test(t) && !/công ty\s+[A-ZĐ]|doanh nghiệp\s+[A-ZĐ]/.test(text)) unclear.push("Doanh nghiệp cụ thể (nhóm tự chọn hay giảng viên chỉ định)");
  const deadline = detectDeadline(text, today);
  if (!deadline) unclear.push("Hạn nộp");
  return { goal: goalText, requirements: reqs, unclear, deadline, kind: parsed.kind, size: parsed.size, contents };
}

/** Công đoạn 2 – Rubric: “Chiến lược marketing 30%”, “Trình bày và dẫn nguồn: 20%”, “25% – Kế hoạch tài chính”. */
export function parseRubric(text) {
  const out = [];
  for (const line of norm(text).split(/\n|;/)) {
    const l = tidy(line);
    if (!l) continue;
    let m = l.match(/^(.+?)\s*[:\-–(]?\s*(\d{1,3}(?:[.,]\d+)?)\s*%\s*\)?$/) || null;
    let name, w;
    if (m) { name = m[1]; w = m[2]; } else if ((m = l.match(/^(\d{1,3}(?:[.,]\d+)?)\s*%\s*[:\-–]?\s*(.+)$/))) { name = m[2]; w = m[1]; } else continue;
    const weight = Number(String(w).replace(",", "."));
    name = tidy(name.replace(/^[-•*\d.)\s]+/, ""));
    if (name && weight > 0 && weight <= 100) out.push({ name: name.slice(0, 100), weight });
  }
  const total = out.reduce((s, x) => s + x.weight, 0);
  return { items: out, total, ok: !out.length || Math.abs(total - 100) < 0.6 };
}

// Phân loại chương để suy ra quan hệ đầu vào → đầu ra (khi không có AI)
const KIND_RE = [
  ["final", /kết luận|tổng kết|tổng hợp|ghép bài|hoàn thiện|duyệt/],
  ["finance", /tài chính|ngân sách|chi phí|doanh thu|lợi nhuận|kpi|hiệu quả|chỉ tiêu|dòng tiền|kiểm thử|thử nghiệm|báo cáo kết quả/],
  ["strategy", /chiến lược|marketing|giải pháp|đề xuất|kế hoạch|sản phẩm|thiết kế|truyền thông|kinh doanh/],
  ["research", /hiện trạng|thực trạng|tổng quan|thị trường|khách hàng|người dùng|đối thủ|cạnh tranh|khảo sát|nghiên cứu|lý thuyết|bối cảnh|môi trường|swot|pest/]
];
export const kindOf = title => { const t = low(title); if (/kế hoạch tài chính/.test(t)) return "finance"; return (KIND_RE.find(([, re]) => re.test(t)) || ["research"])[0]; };

const OUT_RE = [
  [/khách hàng|người dùng/, "Phân khúc và chân dung khách hàng"], [/thị trường/, "Quy mô và xu hướng thị trường"],
  [/đối thủ|cạnh tranh/, "Lợi thế cạnh tranh so với đối thủ"], [/hiện trạng|thực trạng|tổng quan|bối cảnh/, "Vấn đề cần giải quyết"],
  [/marketing|truyền thông/, "Kế hoạch marketing"], [/chiến lược|kinh doanh/, "Chiến lược đã chốt"], [/giải pháp|đề xuất/, "Danh sách giải pháp có căn cứ"],
  [/hiệu quả|kpi|chỉ tiêu/, "Chỉ tiêu đánh giá (KPI)"], [/tài chính|ngân sách|chi phí|doanh thu/, "Ngân sách và chỉ tiêu tài chính"],
  [/khảo sát/, "Bảng tổng hợp khảo sát"], [/lý thuyết/, "Khung lý thuyết sử dụng"], [/kết luận|tổng kết/, "Nhận định cuối cùng"], [/tổng hợp|ghép bài|hoàn thiện/, "Bản báo cáo hoàn chỉnh đúng quy cách"]
];
const outputOf = title => (OUT_RE.find(([re]) => re.test(low(title))) || [null, `Kết quả phần “${title}”`])[1];
const overlap = (a, b) => { const A = new Set(words(a)); return words(b).filter(w => A.has(w)).length; };

/**
 * Công đoạn 3 + 4 bằng quy tắc: dàn ý tổng có phụ thuộc (nghiên cứu → chiến lược → tài chính → tổng hợp), lịch trong N ngày,
 * mốc nháp, ưu tiên theo rubric (trọng số điểm ≠ khối lượng – chỉ dùng để xếp ưu tiên).
 */
export function rulePlan({ brief = "", rubricText = "", deadline = "", today = todayStr() } = {}) {
  const ex = extractRequirements(brief, today);
  const due = deadline || ex.deadline;
  const days = due ? Math.max(daysBetween(today, due), 3) : 14;
  const rubric = parseRubric(rubricText);
  const contentReqs = ex.requirements.filter(r => r.type === "content");
  let titles = contentReqs.map(r => r.text);
  if (titles.length < 2) titles = parseBrief(brief, today).parts.map(p => p.title);
  const chapters = titles.slice(0, 9).map((title, i) => ({ key: `C${i + 1}`, title, kind: kindOf(title), requirementIds: contentReqs[i] && contentReqs[i].text === title ? [contentReqs[i].id] : [] }));
  if (!chapters.some(c => c.kind === "final")) chapters.push({ key: `C${chapters.length + 1}`, title: "Tổng hợp, ghép bài & duyệt", kind: "final", requirementIds: [], added: true });
  const keysOf = k => chapters.filter(c => c.kind === k).map(c => c.key);
  const research = keysOf("research"), strategy = keysOf("strategy"), finance = keysOf("finance");
  for (const c of chapters) {
    c.dependsOn = c.kind === "strategy" ? research : c.kind === "finance" ? (strategy.length ? strategy : research) : c.kind === "final" ? chapters.filter(x => x.kind !== "final").map(x => x.key) : [];
    c.dependsOn = c.dependsOn.filter(k => k !== c.key);
  }
  // Phương pháp (khảo sát) → chương khách hàng / thị trường / khảo sát; quy cách + căn cứ → chương tổng hợp
  const methodIds = ex.requirements.filter(r => r.type === "method").map(r => r.id);
  const target = chapters.filter(c => /khách hàng|thị trường|khảo sát|người dùng/.test(low(c.title)));
  (target.length ? target : chapters.filter(c => c.kind === "research").slice(0, 1)).forEach(c => c.requirementIds.push(...methodIds));
  const fin = chapters.find(c => c.kind === "final");
  fin.requirementIds.push(...ex.requirements.filter(r => ["format", "evidence"].includes(r.type)).map(r => r.id));
  for (const c of chapters) {
    const deps = c.dependsOn.map(k => chapters.find(x => x.key === k));
    c.inputs = c.kind === "final" ? "Bản đã duyệt của các chương trước"
      : deps.length ? `Kết quả: ${deps.map(d => d.title).join("; ")}`
        : c.requirementIds.some(id => methodIds.includes(id)) ? "Dữ liệu khảo sát của nhóm, nghiên cứu liên quan" : "Tài liệu, số liệu thứ cấp có nguồn";
    c.outputs = outputOf(c.title);
    c.expectedOutputs = [c.outputs];
    const w = rubric.items.map(r => ({ r, s: overlap(r.name, c.title) })).sort((a, b) => b.s - a.s)[0];
    c.weight = w && w.s > 0 ? w.r.weight : c.kind === "final" ? (rubric.items.find(r => /trình bày|dẫn nguồn|hình thức/.test(low(r.name)))?.weight || 0) : 0;
    c.priority = c.weight >= 25 ? "high" : c.weight > 0 && c.weight < 15 ? "low" : "medium";
  }
  scheduleLevels(chapters, days);
  const unclear = deadline ? ex.unclear.filter(u => u !== "Hạn nộp") : ex.unclear; // nhóm trưởng đã chọn hạn ở ô ngày
  return finish({ goal: ex.goal, requirements: ex.requirements, unclear, rubric: rubric.items, rubricOk: rubric.ok, rubricTotal: rubric.total, chapters, days, deadline: due, source: "rules" });
}

/** Xếp lịch theo tầng phụ thuộc: tầng 0 (nghiên cứu) bắt đầu ngày 1, tầng sau bắt đầu sau khi tầng trước xong; tổng hợp cuối cùng. */
export function scheduleLevels(chapters, days) {
  const level = {};
  const depth = (c, seen = new Set()) => {
    if (level[c.key] !== undefined) return level[c.key];
    if (seen.has(c.key)) return 0;
    seen.add(c.key);
    const ds = (c.dependsOn || []).map(k => chapters.find(x => x.key === k)).filter(Boolean);
    return (level[c.key] = ds.length ? 1 + Math.max(...ds.map(d => depth(d, seen))) : 0);
  };
  chapters.forEach(c => depth(c));
  const max = Math.max(0, ...Object.values(level));
  const finalDays = Math.max(1, Math.round(days * 0.15));
  const body = Math.max(max, days - finalDays);
  const bodyLevels = chapters.some(c => c.kind === "final" && level[c.key] === max) ? max : max + 1;
  const share = i => (bodyLevels <= 1 ? 1 : i === 0 ? 0.45 : 0.55 / (bodyLevels - 1));
  let start = 1;
  const span = [];
  for (let i = 0; i < bodyLevels; i++) { const len = Math.max(1, Math.round(body * share(i))); const end = i === bodyLevels - 1 ? body : Math.min(body, start + len - 1); span.push([start, Math.max(start, end)]); start = Math.min(body, end + 1); }
  for (const c of chapters) {
    const isLastFinal = c.kind === "final" && level[c.key] === max && bodyLevels === max;
    let [s, e] = isLastFinal ? [Math.min(days, body + 1), days] : span[Math.min(level[c.key], span.length - 1)];
    if (e <= s && s > 1) s -= 1; // lịch ngắn: cần ít nhất 2 ngày để có mốc nháp trước hạn (lùi ngày bắt đầu, gối đầu với tầng trước)
    c.startDay = s;
    c.deadlineDay = Math.max(s, e, Math.min(2, days));
    c.draftDay = c.deadlineDay > s ? s + Math.max(0, Math.floor((c.deadlineDay - s) * 0.6)) : s;
    if (c.draftDay >= c.deadlineDay) c.draftDay = Math.max(1, c.deadlineDay - 1);
    c.lane = level[c.key] === 0 ? "research" : "follow";
  }
  return chapters;
}

/** Nối feedsInto (ngược của dependsOn) để mỗi người biết ai đang chờ kết quả của mình. */
function finish(plan) {
  for (const c of plan.chapters) c.feedsInto = plan.chapters.filter(x => (x.dependsOn || []).includes(c.key)).map(x => x.key);
  return plan;
}

const ntitle = s => fold(s).replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Kiểm tra kế hoạch bằng logic lập trình (áp dụng cho cả kế hoạch AI trả về): sửa chỗ sửa được, báo chỗ cần người quyết.
 * - Không việc nào kết thúc sau hạn dự án; mốc nháp phải trước hạn chính thức.
 * - Không phụ thuộc vòng tròn; phụ thuộc trỏ tới việc không tồn tại bị bỏ.
 * - Không trùng việc; mọi yêu cầu bắt buộc (nội dung, phương pháp) có ít nhất một việc phụ trách.
 * - Việc tiếp nối không kết thúc trước việc nó cần đầu vào.
 * Trả về { plan, issues:[{level:"error"|"warn"|"fixed", code, text}], ok }.
 */
export function validatePlan(input) {
  const plan = JSON.parse(JSON.stringify(input || {}));
  const issues = [];
  const days = Math.max(1, Number(plan.days) || 14);
  plan.days = days;
  let chapters = (plan.chapters || []).filter(c => tidy(c.title));
  // Trùng việc
  const seen = new Map();
  chapters = chapters.filter(c => {
    const k = ntitle(c.title);
    if (seen.has(k)) { issues.push({ level: "fixed", code: "duplicate", text: `Bỏ việc trùng “${c.title}”.` }); const keep = seen.get(k); keep.requirementIds = [...new Set([...(keep.requirementIds || []), ...(c.requirementIds || [])])]; return false; }
    seen.set(k, c); return true;
  });
  chapters.forEach((c, i) => { c.key = c.key && /^[A-Za-z0-9_-]{1,12}$/.test(c.key) ? c.key : `C${i + 1}`; });
  const keys = new Set(chapters.map(c => c.key));
  for (const c of chapters) {
    const bad = (c.dependsOn || []).filter(k => !keys.has(k) || k === c.key);
    if (bad.length) issues.push({ level: "fixed", code: "bad_dep", text: `“${c.title}”: bỏ phụ thuộc không hợp lệ.` });
    c.dependsOn = [...new Set((c.dependsOn || []).filter(k => keys.has(k) && k !== c.key))];
    c.requirementIds = [...new Set(c.requirementIds || [])];
  }
  // Vòng tròn: DFS, gặp cạnh quay lại thì bỏ cạnh đó
  const byKey = Object.fromEntries(chapters.map(c => [c.key, c]));
  const state = {};
  const visit = c => {
    state[c.key] = 1;
    for (const k of [...c.dependsOn]) {
      if (state[k] === 1) { c.dependsOn = c.dependsOn.filter(x => x !== k); issues.push({ level: "error", code: "cycle", text: `Phụ thuộc vòng tròn giữa “${c.title}” và “${byKey[k].title}” – đã bỏ một chiều, nhóm trưởng kiểm tra lại thứ tự.` }); }
      else if (!state[k]) visit(byKey[k]);
    }
    state[c.key] = 2;
  };
  chapters.forEach(c => { if (!state[c.key]) visit(c); });
  // Lịch
  for (const c of chapters) {
    let dl = Math.round(Number(c.deadlineDay) || days), dr = Math.round(Number(c.draftDay) || 0), st = Math.round(Number(c.startDay) || 1);
    if (dl > days) { issues.push({ level: "fixed", code: "after_deadline", text: `“${c.title}” kết thúc sau hạn nộp – đưa về ngày ${days}.` }); dl = days; }
    if (dl < 2) dl = Math.min(2, days); // ít nhất 2 ngày: còn chỗ cho mốc nháp trước hạn
    if (st < 1 || st > dl) st = 1;
    if (!dr || dr >= dl) { if (dr) issues.push({ level: "fixed", code: "draft_after_due", text: `Mốc nháp của “${c.title}” không trước hạn chính thức – dời lên.` }); dr = Math.max(st, dl - Math.max(1, Math.round((dl - st) * 0.4))); if (dr >= dl) dr = Math.max(1, dl - 1); }
    if (dr < st) st = dr; // mốc nháp không thể trước ngày bắt đầu
    Object.assign(c, { startDay: st, draftDay: dr, deadlineDay: dl });
  }
  for (const c of chapters) for (const k of c.dependsOn) {
    const d = byKey[k];
    if (d && c.deadlineDay <= d.deadlineDay) issues.push({ level: "warn", code: "dep_timing", text: `“${c.title}” cần kết quả của “${d.title}” nhưng hạn không sau hạn của phần đó (ngày ${c.deadlineDay} ≤ ${d.deadlineDay}).` });
    else if (d && c.draftDay < d.draftDay) issues.push({ level: "warn", code: "dep_draft", text: `Mốc nháp “${c.title}” (ngày ${c.draftDay}) sớm hơn mốc nháp phần nó cần “${d.title}” (ngày ${d.draftDay}).` });
  }
  if (chapters.some(c => c.draftDay === c.deadlineDay)) issues.push({ level: "warn", code: "short", text: "Có việc chỉ còn 1 ngày, không đủ chỗ cho mốc nháp – cân nhắc lùi hạn hoặc gộp việc." });
  // Bao phủ yêu cầu bắt buộc
  const covered = new Set(chapters.flatMap(c => c.requirementIds));
  for (const r of plan.requirements || []) if (r.mandatory !== false && ["content", "method"].includes(r.type) && !covered.has(r.id)) issues.push({ level: "error", code: "uncovered", text: `“${r.text}” chưa có phần nào phụ trách.`, reqId: r.id });
  if (!chapters.length) issues.push({ level: "error", code: "empty", text: "Kế hoạch chưa có việc nào." });
  plan.chapters = chapters;
  finish(plan);
  return { plan, issues, ok: !issues.some(i => i.level === "error") };
}

/** Đổi kế hoạch đã xác nhận thành dữ liệu việc thật (F07): hạn, mốc nháp, đầu ra, yêu cầu, đầu vào / chuyển tiếp, phụ thuộc. */
export function planToTasks(plan, { today = todayStr(), assign = {} } = {}) {
  const reqById = Object.fromEntries((plan.requirements || []).map(r => [r.id, r]));
  const titleOf = k => plan.chapters.find(c => c.key === k)?.title || k;
  return plan.chapters.map((c, i) => ({
    key: c.key,
    order: i,
    title: tidy(c.title).slice(0, 120),
    assigneeId: assign[c.key] || "",
    dueDate: addDays(today, c.deadlineDay),
    checkpointDate: addDays(today, c.draftDay),
    priority: c.priority || "medium",
    expectedOutput: (c.expectedOutputs?.length ? c.expectedOutputs : [c.outputs]).filter(Boolean).join("; ").slice(0, 300),
    description: [c.content, c.inputs && `Đầu vào cần: ${c.inputs}`, c.feedsInto?.length && `Kết quả chuyển cho: ${c.feedsInto.map(titleOf).join("; ")}`].filter(Boolean).join("\n").slice(0, 900),
    criteria: (c.requirementIds || []).map(id => reqById[id]).filter(r => r && r.type !== "goal").map(r => r.text).slice(0, 8),
    outline: itemsFor(c, plan, i),
    dependsOnKeys: c.dependsOn || [],
    hours: Math.max(2, Math.min(12, (c.deadlineDay - (c.startDay || 1) + 1) * 1.5))
  }));
}

/** Bộ khung chung lưu ở project.frame – nguồn để thành viên xác nhận trước khi làm và để F09/F11 dùng sau. */
export function frameOf(plan, taskIds, { by = "", at = new Date().toISOString() } = {}) {
  return {
    v: at, by, at,
    goal: plan.goal || "",
    requirements: (plan.requirements || []).map(r => ({ id: r.id, type: r.type, text: r.text })),
    unclear: plan.unclear || [],
    rubric: plan.rubric || [],
    chapters: plan.chapters.map(c => ({ v: at, key: c.key, taskId: taskIds[c.key] || "", title: c.title, inputs: c.inputs || "", outputs: c.outputs || "", dependsOn: c.dependsOn || [], feedsInto: c.feedsInto || [], requirementIds: c.requirementIds || [] }))
  };
}

/** Phần của một việc trong bộ khung: mình cần chờ ai, ai đang chờ mình. */
export function myFrame(frame, taskId, tasks = []) {
  if (!frame?.chapters?.length) return null;
  const me = frame.chapters.find(c => c.taskId === taskId);
  if (!me) return null;
  const at = k => { const c = frame.chapters.find(x => x.key === k); const t = c && tasks.find(x => x.id === c.taskId); return c ? { key: k, title: c.title, outputs: c.outputs, taskId: c.taskId, assigneeId: t?.assigneeId || "", status: t?.status || "" } : null; };
  return { me, waitFor: me.dependsOn.map(at).filter(Boolean), waitingOnMe: me.feedsInto.map(at).filter(Boolean) };
}

/** Tình trạng xác nhận của cả nhóm (đọc từ bản nháp từng việc: draft.frameAck). */
export function ackStatus(frame, drafts = {}, tasks = []) {
  if (!frame?.chapters?.length) return { rows: [], done: 0, total: 0, changes: 0 };
  const rows = frame.chapters.filter(c => c.taskId).map(c => {
    const a = drafts[c.taskId]?.frameAck;
    const cur = a && a.v === (c.v || frame.v) ? a : null;
    return { key: c.key, title: c.title, taskId: c.taskId, assigneeId: tasks.find(t => t.id === c.taskId)?.assigneeId || "", state: cur?.state || "pending", note: cur?.note || "", at: cur?.at || "" };
  });
  const assigned = rows.filter(r => r.assigneeId); // phần chưa có người nhận không tính vào tổng cần xác nhận
  return { rows, done: assigned.filter(r => r.state === "ok").length, total: assigned.length, changes: rows.filter(r => r.state === "change").length };
}

/**
 * Đầu mục F07 của một phần (lưu vào task.outline): AI đưa sẵn items thì dùng; không thì mỗi nội dung / phương pháp bắt buộc
 * của phần là một đầu mục. Đầu mục cuối mang đầu ra chuyển tiếp của phần, đầu mục đầu mang tài liệu đầu vào cần.
 */
export function itemsFor(c, plan = {}, n = 0) {
  const reqs = (c.requirementIds || []).map(id => (plan.requirements || []).find(r => r.id === id)).filter(r => r && r.type !== "goal");
  let list = (c.items || []).filter(x => tidy(x?.title)).map(x => ({ title: tidy(x.title), output: tidy(x.output || "") }));
  if (!list.length) {
    const base = c.kind === "final" ? "Ghép các phần đã duyệt thành một bài" : c.content ? tidy(c.content).slice(0, 160) : c.title;
    list = [{ title: base, output: "" }, ...reqs.filter(r => ntitle(r.text) !== ntitle(c.title)).map(r => ({ title: r.text, output: "" }))];
  }
  list = list.slice(0, 6);
  const last = list.length - 1;
  return list.map((x, i) => ({
    id: `pl${n + 1}_${i + 1}`,
    title: x.title.slice(0, 160),
    hint: "",
    output: (x.output || (i === last ? c.outputs || "" : "")).slice(0, 160),
    input: i === 0 && c.inputs ? String(c.inputs).slice(0, 300) : ""
  }));
}

/** Phiên bản bộ khung mà một việc cần xác nhận – nhóm trưởng điều chỉnh phần nào thì chỉ người làm phần đó xác nhận lại. */
export const chapterV = (frame, taskId) => { const c = frame?.chapters?.find(x => x.taskId === taskId); return c ? c.v || frame.v : ""; };

/** Đã xác nhận đúng phiên bản hiện tại chưa. */
export const frameAcked = (frame, taskId, draft) => { const v = chapterV(frame, taskId); return Boolean(v && draft?.frameAck?.v === v && draft.frameAck.state === "ok"); };

/** Nhóm trưởng đã điều chỉnh một phần theo đề nghị → gửi lại cho đúng người làm phần đó. */
export const bumpChapter = (frame, taskId, at = new Date().toISOString()) => ({ ...frame, chapters: frame.chapters.map(c => (c.taskId === taskId ? { ...c, v: at } : c)) });

/** Đổi ngày thứ N của kế hoạch ↔ ngày lịch (ngày N = hôm nay + N, như planToTasks). */
export const dayToDate = (today, n) => addDays(today, Math.max(1, Number(n) || 1));
export const dateToDay = (today, d) => Math.max(1, daysBetween(today, d));
