// Trang làm phần việc (Việc của tôi → một việc): dàn ý phần việc, bước quy trình, gợi ý bắt đầu,
// tự kiểm tra trước khi nộp và đối chiếu với dữ liệu nhóm. Toàn bộ chạy bằng quy tắc (không phải AI), có test.
import { countWords } from "./richDoc.js";

const strip = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
/** Chuẩn hoá tiêu đề để so khớp: bỏ số thứ tự đầu dòng, dấu, ký tự thừa. */
export const normTitle = s => strip(s).toLowerCase().replace(/^\s*(?:(?:phan|chuong|muc)\s+)?(?:\d+(?:\.\d+)*[.)\-:–]?|[ivxlc]+[.)\-:–])\s+/i, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Các tiêu đề trong nội dung (mini-markdown) kèm số từ phía dưới mỗi tiêu đề. */
export function headingsOf(text) {
  const out = [];
  let cur = null;
  String(text || "").split("\n").forEach(line => {
    const m = line.match(/^(#{1,6})\s+(.*)$/);
    if (m) { cur = { level: m[1].length, title: m[2].replace(/[*~_]/g, "").trim(), words: 0, index: out.length }; out.push(cur); }
    else if (cur) cur.words += countWords(line);
  });
  return out;
}

/** Mỗi mục dàn ý: đã có tiêu đề trong bài chưa (vị trí tiêu đề), bên dưới đã viết bao nhiêu từ. */
export function outlineStatus(items, text) {
  const heads = headingsOf(text);
  const used = new Set();
  return (items || []).map(it => {
    const key = normTitle(it.title);
    const h = key ? heads.find(x => !used.has(x.index) && (normTitle(x.title) === key || (key.length > 3 && normTitle(x.title).includes(key)) || (normTitle(x.title).length > 3 && key.includes(normTitle(x.title))))) : null;
    if (h) used.add(h.index);
    const words = h ? h.words : 0;
    return { ...it, at: h ? h.index : -1, words, state: !h ? "missing" : words >= 30 ? "done" : words > 0 ? "started" : "empty" };
  });
}

/** Số hiệu mục: Pro theo số phần trong bài chung (2.1, 2.2…), còn lại 1, 2, 3. */
export const itemNo = (partNo, i) => (partNo ? `${partNo}.${i + 1}` : `${i + 1}`);

/** HTML tiêu đề của một mục dàn ý để chèn vào bài (h3 = Heading 2 trong trình soạn thảo). */
export const headingHtml = (no, title) => `<h3>${String(`${no}. ${title}`).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]))}</h3><p><br></p>`;

// Bước của quy trình: Plus 4 bước – Hiểu yêu cầu · Làm bài · Kiểm tra trước khi nộp · Nộp kết quả;
// Pro – Hiểu yêu cầu · Làm bài · Đối chiếu với bài chung · Gửi để duyệt.
export const STEPS = {
  free: ["Hiểu yêu cầu", "Làm bài", "Kiểm tra", "Nộp kết quả"],
  plus: ["Hiểu yêu cầu", "Làm bài", "Kiểm tra trước khi nộp", "Nộp kết quả"],
  pro: ["Hiểu yêu cầu", "Làm bài", "Đối chiếu với bài chung", "Gửi để duyệt"]
};
/** Bước hiện tại (0..3) theo trạng thái việc và lần kiểm tra gần nhất. */
export function stepOf(task, { words = 0, checkedOk = false } = {}) {
  const st = task?.status;
  if (st === "submitted" || st === "approved") return 3;
  if (checkedOk) return 2;
  if (words > 0 || ["doing", "changes", "help"].includes(st)) return 1;
  return 0;
}

/** Gợi ý bắt đầu theo dữ liệu phần việc (quy tắc, không phải AI): luôn chỉ ra đúng một việc nên làm tiếp. */
export function startTip({ task = {}, outline = [], words = 0, sources = 0, lastChange = "" }) {
  if (task.status === "approved") return "Phần này đã được duyệt. Nếu nhóm trưởng mở lại, bạn sửa tiếp ngay trong Bàn làm bài.";
  if (task.status === "submitted") return "Bài đã gửi, đang chờ nhóm trưởng duyệt. Trong lúc chờ, bạn có thể xem lại nguồn tham khảo.";
  if (task.status === "changes" && lastChange) return `Nhóm trưởng yêu cầu sửa: “${lastChange}”. Sửa đúng chỗ này trước, rồi gửi lại.`;
  const next = outline.find(x => x.state !== "done");
  if (!words) {
    if (next) return `Bắt đầu với mục “${next.title}”: viết 2–3 câu trả lời thẳng câu hỏi của mục${next.hint ? ` (${next.hint.replace(/[.?]$/, "")})` : ""}, chưa cần hay, sửa sau.`;
    if (task.expectedOutput) return `Đầu ra cần nộp là “${task.expectedOutput}”. Viết 1 câu nói rõ phần này trả lời điều gì, rồi chia thành 2–3 ý chính.`;
    return "Viết 1 câu nói rõ phần này trả lời điều gì, rồi chia thành 2–3 ý chính. Chưa rõ yêu cầu thì hỏi nhóm trưởng ở ô Trao đổi với nhóm.";
  }
  if (next) return next.state === "missing" ? `Bài chưa có mục “${next.title}”. Bấm vào mục này ở cột Dàn ý để thêm tiêu đề rồi viết tiếp.` : `Mục “${next.title}” mới có ${next.words} từ. Bổ sung dẫn chứng hoặc ví dụ cho mục này.`;
  if (!sources) return "Các mục đã có nội dung. Thêm ít nhất một nguồn tham khảo và ghi trích dẫn cho số liệu.";
  return "Các mục đã có nội dung và nguồn. Bấm “Kiểm tra lại” để rà lần cuối trước khi nộp.";
}

const has = (text, s) => { const a = strip(text).toLowerCase(), b = strip(s).toLowerCase().trim(); return b.length > 1 && a.includes(b); };
const YEAR = /\b(19[89]\d|20[0-4]\d)\b/g;
/**
 * Đối chiếu phần đang viết với dữ liệu nhóm đã thống nhất (Sổ số liệu chung) và năm số liệu ở các phần khác.
 * Chỉ báo "cần xem lại", không kết luận số nào sai. tone: ok | warn | info.
 */
export function crossCheck({ text = "", taskId = "", facts = [], others = [] }) {
  const out = [];
  facts.forEach(f => {
    const name = String(f.name || "").trim(), value = String(f.value ?? "").trim();
    if (!name) return;
    const linked = (f.taskIds || []).includes(taskId);
    const named = has(text, name);
    if (named && value && has(text, value)) out.push({ tone: "ok", title: `${name}: ${value}`, detail: "Đúng giá trị nhóm đã thống nhất." });
    else if (named && value) out.push({ tone: "warn", title: `Kiểm tra “${name}”`, detail: `Nhóm thống nhất: ${value}${f.source ? ` (nguồn: ${f.source})` : ""}. Bài có nhắc tới nhưng chưa thấy đúng giá trị này.` });
    else if (linked) out.push({ tone: "info", title: `Chưa dùng “${name}”`, detail: `Nhóm trưởng gắn số liệu này cho phần của bạn: ${value || "—"}.` });
  });
  const mine = [...new Set(String(text).match(YEAR) || [])];
  if (mine.length) {
    const theirs = new Map();
    others.forEach(o => (String(o.text || "").match(YEAR) || []).forEach(y => { if (!theirs.has(y)) theirs.set(y, o.title); }));
    const newest = [...theirs.keys()].sort().pop();
    const myNewest = mine.sort().pop();
    if (newest && myNewest && Number(newest) - Number(myNewest) >= 2) out.push({ tone: "warn", title: "Năm số liệu cũ hơn các phần khác", detail: `Phần này dùng số liệu tới năm ${myNewest}, trong khi “${theirs.get(newest)}” đã dùng năm ${newest}. Xem lại để cả bài thống nhất mốc thời gian.` });
  }
  return out;
}

/** Danh sách tự kiểm tra trước khi nộp (Plus) / gửi duyệt (Pro), từ kết quả quy tắc. */
export function readyList({ outline = [], items: merged = null, words = 0, docUrl = "", sources = 0, criteria = [], answeredOf = () => true, cross = [], pro = false, minWords = 80, changes = null }) {
  const items = [];
  if (merged?.length) {
    // F07: đầu mục xong khi bài có đủ nội dung HOẶC người làm tự xác nhận (làm trên Google Docs)
    const left = merged.filter(x => x.final !== "done");
    const wait = left.filter(x => x.final === "waiting");
    items.push({ ok: !left.length, key: "items", label: pro ? "Các mục trong bộ khung đã xong." : "Các đầu mục đã xong.", detail: left.length ? `Chưa xong: ${left.map(x => x.title + (x.final === "waiting" ? " (đang chờ đầu vào)" : "")).join("; ")}` : "", wait: wait.length });
  } else if (outline.length) {
    const miss = outline.filter(x => x.state === "missing" || x.state === "empty");
    items.push({ ok: !miss.length, label: pro ? "Nội dung đúng theo bộ khung." : "Đã viết đủ các mục trong dàn ý.", detail: miss.length ? `Còn trống: ${miss.map(x => x.title).join("; ")}` : "" });
  }
  const linked = Boolean(String(docUrl || "").trim());
  items.push({ ok: words >= minWords || linked, key: "deliverable", label: "Có sản phẩm để bàn giao.", detail: words >= minWords ? `${words} từ trong Bàn làm bài` : linked ? `Bàn giao bằng ${toolOf(docUrl)} đã liên kết` : `Mới có ${words} từ (tối thiểu ${minWords}) và chưa gắn link tài liệu.` });
  if (changes) items.push({ ok: Boolean(changes.fixed), key: "changes", label: "Đã sửa theo yêu cầu của nhóm trưởng.", detail: changes.fixed ? "" : `“${String(changes.comment || "").slice(0, 160)}” – sửa xong thì cập nhật bài rồi nộp lại.` });
  criteria.forEach(c => items.push({ ok: answeredOf(c), label: c, detail: answeredOf(c) ? "" : "Chưa thấy nội dung về yêu cầu này trong bài.", req: true }));
  if (pro) { const w = cross.filter(x => x.tone === "warn"); items.push({ ok: !w.length, label: "Sử dụng thuật ngữ và dữ liệu đã thống nhất.", detail: w.length ? w.map(x => x.title).join("; ") : "" }); }
  items.push({ ok: sources > 0, label: "Có nguồn tham khảo và dẫn chứng.", detail: sources ? `${sources} nguồn` : "Chưa có nguồn nào." });
  return items;
}

// ===================== F07 – Bàn làm bài 4 bước: đầu mục, kết nối tài liệu ngoài, bàn giao =====================
// Sinh viên có thể làm trên Google Docs / Word / Canva: ONTA quản lý quá trình làm bài, không bắt viết trong ONTA.

/** Trạng thái đầu mục do người làm tự đánh dấu (lưu ở bản nháp: draft.itemState[id]). */
export const ITEM_STATES = {
  todo: { label: "Chưa làm", tone: "idle" },
  doing: { label: "Đang làm", tone: "doing" },
  waiting: { label: "Chờ đầu vào", tone: "warn" },
  done: { label: "Đã xong", tone: "ok" }
};

/**
 * Gộp trạng thái tự nhận biết trong Bàn làm bài (mục có tiêu đề và đủ 30 từ) với trạng thái người làm tự đánh dấu
 * (dùng khi làm bài trên Google Docs). Không bắt làm tuần tự; “Chờ đầu vào” không chặn các mục khác.
 */
export function mergeItems(status = [], marks = {}) {
  return status.map(x => {
    const m = marks?.[x.id] || null;
    const final = m?.state === "done" || x.state === "done" ? "done"
      : m?.state === "waiting" ? "waiting"
        : m?.state === "doing" || x.state === "started" ? "doing" : "todo";
    return { ...x, mark: m, final, manual: Boolean(m?.state === "done" && x.state !== "done") };
  });
}

const HOSTS = [
  [/docs\.google\.com\/document/i, "Google Docs"], [/docs\.google\.com\/spreadsheets/i, "Google Sheets"],
  [/docs\.google\.com\/presentation/i, "Google Slides"], [/drive\.google\.com/i, "Google Drive"],
  [/canva\.com/i, "Canva"], [/(onedrive\.live\.com|sharepoint\.com|1drv\.ms|office\.com)/i, "Word / Office online"],
  [/notion\.(so|site)/i, "Notion"], [/figma\.com/i, "Figma"]
];
/** Tên công cụ của link tài liệu (để hiện “Google Docs · Đã liên kết”). */
export const toolOf = url => (HOSTS.find(([re]) => re.test(String(url || ""))) || [null, "Tài liệu ngoài"])[1];

/**
 * ONTA đọc được nội dung bài tới đâu – AI chỉ được đánh giá khi có nội dung thật, không dựa vào tên file hay đường dẫn.
 * state: onta (viết trong ONTA) | copy (bản sao từ file tải lên) | link (chỉ có link, chưa đọc được) | none.
 */
export function contentAccess({ words = 0, docUrl = "", contentFrom = null } = {}) {
  if (words > 0 && contentFrom?.kind === "file") return { state: "copy", ok: true, label: "Đã có bản sao nội dung", detail: `Bản sao từ file “${contentFrom.name}”. Nếu bạn sửa tiếp trên ${docUrl ? toolOf(docUrl) : "file gốc"}, bản sao trong ONTA không tự cập nhật – tải lại bản mới trước khi kiểm tra.` };
  if (words > 0) return { state: "onta", ok: true, label: docUrl ? "Đã có nội dung trong ONTA" : "Viết trực tiếp trong ONTA", detail: docUrl ? `ONTA kiểm tra phần nội dung đang có trong Bàn làm bài, không đọc trực tiếp ${toolOf(docUrl)}.` : "ONTA đọc được bài để kiểm tra." };
  if (docUrl) return { state: "link", ok: false, label: "Chưa đọc được nội dung", detail: `Bạn vẫn làm bài và bàn giao bằng ${toolOf(docUrl)} bình thường. Muốn ONTA kiểm tra nội dung (checklist, AI), hãy dán phần cần kiểm tra vào Bàn làm bài hoặc tải bản Word (.docx).` };
  return { state: "none", ok: false, label: "Chưa có bài", detail: "Viết trực tiếp ở Bàn làm bài, hoặc gắn link tài liệu bạn đang làm (Google Docs, Word online, Canva…)." };
}

/**
 * Bước 1 – Hiểu yêu cầu: những thông tin còn thiếu để làm đúng, và các phần việc phải chờ.
 * Trả về { missing: [{key, text}], waits: [{id, title, status}] } – chỉ dựa vào dữ liệu thật của việc.
 */
export function understandGaps({ task = {}, outline = [], criteria = [], deps = [] } = {}) {
  const missing = [];
  if (!String(task.expectedOutput || "").trim()) missing.push({ key: "output", text: "Chưa ghi đầu ra cần bàn giao" });
  if (!outline.length && !criteria.length) missing.push({ key: "scope", text: "Chưa có đề mục hoặc yêu cầu bắt buộc – chưa rõ cần làm những khía cạnh nào" });
  const noOut = outline.filter(x => !String(x.output || "").trim());
  if (outline.length && noOut.length === outline.length) missing.push({ key: "itemOutput", text: "Các đề mục chưa ghi đầu ra cụ thể" });
  if (!task.dueDate) missing.push({ key: "due", text: "Chưa có hạn nộp" });
  const waits = deps.filter(d => d && !["approved", "submitted"].includes(d.status)).map(d => ({ id: d.id, title: d.title, status: d.status }));
  return { missing, waits };
}

/** Có sản phẩm để bàn giao chưa: bài trong ONTA đủ dài, hoặc đã gắn link tài liệu đang làm. */
export const hasDeliverable = ({ words = 0, docUrl = "", minWords = 80 } = {}) => words >= minWords || Boolean(String(docUrl || "").trim());

/** Ảnh chụp trạng thái từng đầu mục lúc nộp – lưu cùng bản nộp để nhóm trưởng duyệt theo từng mục. */
export const handoffItems = items => items.map(x => ({ id: x.id || "", title: String(x.title || "").slice(0, 160), state: x.final, ...(x.mark?.note ? { note: String(x.mark.note).slice(0, 200) } : {}) }));
