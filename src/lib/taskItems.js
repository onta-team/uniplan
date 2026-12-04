// F07 – Bàn làm bài chuẩn hoá 4 bước & checklist đầu mục (gói Free).
// Đầu mục = một phần việc làm được độc lập: cần làm gì, đầu ra là gì, tài liệu đầu vào (nếu có).
// Trạng thái do người làm tự xác nhận (ONTA không đọc được Google Docs nên không tự đánh "Xong");
// khi viết ngay trong ONTA thì gợi ý Chưa làm / Đang làm theo nội dung dưới tiêu đề mục.
// Toàn bộ chạy bằng quy tắc, không cần AI hay kết nối Google.

export const ITEM_STATE = { todo: "Chưa làm", doing: "Đang làm", wait: "Chờ đầu vào", done: "Xong" };
const STATES = Object.keys(ITEM_STATE);

/**
 * Danh sách đầu mục để hiển thị.
 * outline: đầu mục nhóm trưởng giao (task.outline) hoặc người làm tự chia (draft.outline);
 * checklist: bước nhỏ cũ của việc (task.checklist) – dùng khi chưa có đầu mục để không mất dữ liệu;
 * marks: { [id]: { s, note, at } } người làm tự xác nhận; auto: kết quả outlineStatus theo bài trong ONTA.
 */
export function deskItems({ outline = [], checklist = [], marks = {}, auto = [] } = {}) {
  const base = outline.length
    ? outline.map(o => ({ id: o.id, title: o.title, hint: o.hint || "", output: o.output || "", input: o.input || "" }))
    : checklist.map(c => ({ id: c.id, title: c.text, hint: "", output: "", input: "", legacyDone: c.done }));
  return base.map((it, i) => {
    const a = outline.length ? auto[i] : null;
    const m = marks[it.id];
    const guess = a && (a.state === "started" || a.state === "done") ? "doing" : "todo";
    const state = m && STATES.includes(m.s) ? m.s : it.legacyDone ? "done" : guess;
    return { ...it, state, note: (m && m.s === "wait" && m.note) || "", mine: Boolean(m), at: a ? a.at : -1, words: a ? a.words : 0 };
  });
}

/** Đặt trạng thái một đầu mục, trả về marks mới. */
export function setMark(marks = {}, id, s, note = "") {
  if (!STATES.includes(s)) return marks;
  return { ...marks, [id]: { s, ...(s === "wait" && note.trim() ? { note: note.trim().slice(0, 160) } : {}), at: new Date().toISOString() } };
}

/** Bản phản chiếu sang task.checklist để % tiến độ, nhắc việc, dự báo trễ hạn dùng chung một nguồn. */
export const checklistFrom = items => items.map(i => ({ id: i.id, text: String(i.title).slice(0, 160), done: i.state === "done" }));

/** Đếm theo trạng thái. */
export function itemCounts(items = []) {
  const c = { todo: 0, doing: 0, wait: 0, done: 0, total: items.length };
  items.forEach(i => { c[i.state] = (c[i.state] || 0) + 1; });
  return c;
}

/** Nhận diện công cụ từ link tài liệu đang làm. */
export function toolOf(url = "") {
  const u = String(url).toLowerCase();
  if (/docs\.google\.com\/document/.test(u)) return "Google Docs";
  if (/docs\.google\.com\/spreadsheets/.test(u)) return "Google Sheets";
  if (/docs\.google\.com\/presentation/.test(u)) return "Google Slides";
  if (/drive\.google\.com/.test(u)) return "Google Drive";
  if (/sharepoint\.com|onedrive\.live|1drv\.ms|officeapps\.live/.test(u)) return "Word online";
  if (/canva\.com/.test(u)) return "Canva";
  if (/notion\.(so|site)/.test(u)) return "Notion";
  return "Tài liệu";
}

/**
 * Bước 1 – Hiểu yêu cầu: những gì còn thiếu hoặc phải chờ trước khi làm.
 * deps: các việc mà việc này cần kết quả ({ title, who, status, done }).
 * Trả về [{ key, text, ask }] – ask: câu gửi nhóm trưởng khi bấm "Hỏi nhóm trưởng".
 */
export function beforeStart({ task = {}, items = [], deps = [] } = {}) {
  const out = [];
  if (!String(task.expectedOutput || "").trim()) out.push({ key: "output", text: "Chưa ghi đầu ra cần nộp", ask: "đầu ra cần nộp của phần này là gì" });
  if (!items.length) out.push({ key: "items", text: "Chưa chia đầu mục", ask: "phần này cần làm những đầu mục nào" });
  else {
    const noOut = items.filter(i => !i.output).length;
    if (noOut === items.length && items.length > 1) out.push({ key: "itemout", text: "Các đầu mục chưa ghi đầu ra", ask: "mỗi đầu mục cần nộp kết quả gì" });
  }
  if (!task.dueDate) out.push({ key: "due", text: "Chưa có hạn nộp", ask: "hạn nộp phần này là ngày nào" });
  deps.filter(d => !d.done).forEach(d => out.push({ key: `dep_${d.id}`, text: `Chờ kết quả “${d.title}”${d.who ? ` · ${d.who}` : ""}${d.status ? ` · ${d.status}` : ""}`, dep: true }));
  return out;
}

/**
 * Bước 3 – Kiểm tra trước khi nộp. Không chặn nộp trừ khi chưa có sản phẩm bàn giao.
 * deliverable: { docUrl, words, file } ; lastChange: nội dung nhóm trưởng yêu cầu sửa (nếu có).
 * criteria/answeredOf chỉ dùng khi bài viết trong ONTA (đọc được nội dung).
 */
export function checkBeforeSubmit({ deliverable = {}, items = [], lastChange = "", criteria = [], answeredOf = null, minWords = 80 } = {}) {
  const { docUrl = "", words = 0, file = null } = deliverable;
  const list = [];
  const hasProduct = Boolean(docUrl) || words >= minWords || Boolean(file);
  list.push({
    key: "product", ok: hasProduct, block: !hasProduct, label: "Có sản phẩm bàn giao",
    detail: docUrl ? `${toolOf(docUrl)} đã gắn` : words >= minWords ? `${words} từ trong ONTA` : file ? file.name || "File đính kèm" : words ? `Mới có ${words} từ – gắn link tài liệu hoặc viết thêm` : "Gắn link tài liệu đang làm hoặc viết trong ONTA"
  });
  items.forEach(it => {
    if (it.state === "done") return;
    list.push({ key: `item_${it.id}`, ok: false, label: it.title, detail: it.state === "wait" ? `Chờ đầu vào${it.note ? `: ${it.note}` : ""}` : it.state === "doing" ? "Đang làm – chưa xác nhận xong" : "Chưa làm", item: it.id });
  });
  if (items.length && items.every(i => i.state === "done")) list.push({ key: "items", ok: true, label: "Đã xác nhận xong tất cả đầu mục", detail: `${items.length}/${items.length}` });
  if (lastChange) list.push({ key: "fix", ok: false, label: "Nhóm trưởng yêu cầu sửa", detail: lastChange });
  if (answeredOf && words) criteria.forEach((c, i) => { if (!answeredOf(c)) list.push({ key: `req_${i}`, ok: false, label: "Yêu cầu chưa thấy trong bài", detail: c }); });
  return list;
}

/** Trạng thái từng đầu mục lưu kèm bản nộp – nhóm trưởng thấy đã xong / đang chờ gì. */
export const handoffItems = items => items.map(i => ({ id: i.id, title: String(i.title).slice(0, 160), state: i.state, ...(i.note ? { note: i.note } : {}) }));

/** Bước đang ở (0..3) của quy trình 4 bước. */
export function deskStep({ task = {}, started = false, items = [], hasProduct = false } = {}) {
  if (["submitted", "approved"].includes(task.status)) return 3;
  const c = itemCounts(items);
  if (hasProduct && (!items.length || c.done === c.total)) return 2;
  if (started || c.doing || c.wait || c.done || ["doing", "changes", "help"].includes(task.status)) return 1;
  return 0;
}
