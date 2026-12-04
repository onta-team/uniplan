import { draftImpact } from "./sharedF10.js";
// Hàm thuần cho Thư viện học tập, Sửa tài liệu (Plus) và Kiểm soát thay đổi (Pro) – chạy bằng thuật toán, không AI, có test.

export const MAX_DOC_CHARS = 200000; // Firestore giới hạn 1 MiB/document

const stripMarks = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
const words = s => String(s || "").normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+(?:[.,][\p{N}]+)*/gu) || [];
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---------- Thư viện: tìm đoạn trong tài liệu ----------
const STOP = new Set(("là và của có những các một gì nào thế như cho trong được với khi thì bao nhiêu sao tại vì bằng ra vào "
  + "này đó đây kia ở về từ theo để mà nên cũng đã đang sẽ rất hãy nhé không ai đâu hay hoặc").split(" "));
// Bỏ dấu thì nhiều từ phổ biến trùng từ có nghĩa (vì/vị, có/cỏ), nên khi gõ không dấu chỉ bỏ những từ không thể nhầm
const STOP_PLAIN = new Set("la va cua nhung cac mot gi nao nhu cho trong duoc voi khi thi bao nhieu".split(" "));

/** Chia tài liệu thành các đoạn để trích dẫn: giữ nguyên đoạn văn, đoạn quá dài thì cắt theo câu. */
export function chunkText(text, max = 700) {
  const out = [];
  for (const para of String(text || "").split(/\n\s*\n|\r?\n/).map(p => p.trim()).filter(Boolean)) {
    if (para.length <= max) { out.push(para); continue; }
    let cur = "";
    for (const s of para.match(/[^.!?…]+[.!?…]*\s*/g) || [para]) {
      if (cur && cur.length + s.length > max) { out.push(cur.trim()); cur = ""; }
      cur += s;
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out;
}

/** Từ khoá của câu hỏi (bỏ từ phổ biến). Gõ có dấu thì khớp đúng dấu (lãi ≠ lại), gõ không dấu thì khớp mọi dấu. */
export function queryTerms(q) {
  return [...new Set(words(q).filter(w => w.length > 1 && !STOP.has(w) && !STOP_PLAIN.has(w)))];
}

/**
 * Tìm đoạn liên quan (BM25, cộng điểm khi đúng cụm từ).
 * Tiếng Việt mỗi từ thường 2 âm tiết, nên một âm tiết trùng ("hàng" trong "khách hàng") chưa phải bằng chứng:
 * đoạn phải chứa từ 2/3 từ khoá, hoặc từ một nửa kèm 2 từ khoá đứng liền nhau. Không đủ thì found = false, không đoán.
 */
export function searchLibrary(docs, query, { limit = 5, topic = "" } = {}) {
  const terms = queryTerms(query);
  if (!terms.length) return { terms, found: false, hits: [] };
  const passages = docs.filter(d => !topic || d.topic === topic).flatMap(d => chunkText(d.text).map((text, i) => {
    const raw = words(text);
    const tokens = raw.map(stripMarks);
    const tf = {};
    raw.forEach((w, n) => { for (const k of new Set([w, tokens[n]])) tf[k] = (tf[k] || 0) + 1; });
    return { doc: d, index: i + 1, text, tf, len: tokens.length || 1, joined: ` ${tokens.join(" ")} ` };
  }));
  if (!passages.length) return { terms, found: false, hits: [] };
  const avg = passages.reduce((a, p) => a + p.len, 0) / passages.length;
  const df = Object.fromEntries(terms.map(t => [t, passages.filter(p => p.tf[t]).length]));
  const k1 = 1.4, b = 0.75, half = Math.ceil(terms.length / 2), strong = Math.ceil(terms.length * 2 / 3);
  const plain = terms.map(stripMarks);
  const phrase = ` ${words(query).map(stripMarks).join(" ")} `;
  const hits = passages.map(p => {
    const matched = terms.filter(t => p.tf[t]);
    const pairs = plain.slice(1).filter((t, i) => p.joined.includes(` ${plain[i]} ${t} `)).length;
    if (matched.length < strong && !(matched.length >= half && pairs)) return null;
    let score = 1.5 * pairs;
    for (const t of matched) {
      const idf = Math.log(1 + (passages.length - df[t] + 0.5) / (df[t] + 0.5));
      score += idf * (p.tf[t] * (k1 + 1)) / (p.tf[t] + k1 * (1 - b + b * p.len / avg));
    }
    if (phrase.trim() && p.joined.includes(phrase)) score += 3;
    return { docId: p.doc.id, title: p.doc.title, source: p.doc.source || "", topic: p.doc.topic || "", index: p.index, text: p.text, score, matched, coverage: matched.length / terms.length };
  }).filter(Boolean).sort((x, y) => y.score - x.score).slice(0, limit);
  return { terms, found: hits.length > 0, hits };
}

/** Tách đoạn thành phần thường / phần trúng từ khoá để tô đậm trên giao diện. */
export function highlightParts(text, terms) {
  const set = new Set(terms);
  return String(text).split(/([\p{L}\p{N}]+)/u).filter(Boolean).map(t => {
    const w = t.normalize("NFC").toLowerCase();
    return { t, on: set.has(w) || set.has(stripMarks(w)) };
  });
}

// ---------- Sửa tài liệu ----------
const ABBR = { ko: "không", k0: "không", hok: "không", khg: "không", dc: "được", "đc": "được", vs: "với", ntn: "như thế nào", mn: "mọi người", mng: "mọi người", bth: "bình thường", sv: "sinh viên", gv: "giảng viên", vd: "ví dụ", tks: "cảm ơn" };
const SPOKEN = ["kiểu như", "nói chung là", "đại loại là", "thì là mà", "vân vân và mây mây", "hơi bị"];
const DOUBLE_OK = new Set(["từ", "dần", "đâu", "nhau"]);
const NO_CAP_AFTER = /(?:^|\s)(?:v\.v|tr|TS|ThS|PGS|GS|TP|Tp|Q|P|vd|VD|Mr|Ms|St)\.$/;
const LONG_SENTENCE = 45;
const LONG_PARA = 180;

export const ISSUE_KIND = {
  spacing: { label: "Khoảng trắng, dấu câu", tone: "fix" },
  abbr: { label: "Viết tắt", tone: "fix" },
  repeat: { label: "Lặp từ", tone: "fix" },
  capital: { label: "Viết hoa đầu câu", tone: "fix" },
  ending: { label: "Thiếu dấu kết câu", tone: "fix" },
  spoken: { label: "Văn nói", tone: "review" },
  long: { label: "Câu, đoạn quá dài", tone: "review" },
  bracket: { label: "Thiếu dấu đóng", tone: "review" },
  duplicate: { label: "Câu trùng lặp", tone: "review" }
};

// Chỉ hết câu khi dấu câu đứng trước khoảng trắng hoặc cuối dòng (3.5, shop.example.com không phải hết câu)
const sentencesIn = (text, base) => {
  const out = [];
  const re = /.+?(?:[.!?…]+(?=\s|$)|$)/g;
  let m;
  while ((m = re.exec(text))) {
    const lead = m[0].length - m[0].trimStart().length;
    const body = m[0].trim();
    if (body) out.push({ text: body, start: base + m.index + lead, end: base + m.index + lead + body.length });
  }
  return out;
};

/** Rà tài liệu. `fix` = chuỗi thay thế (bấm chấp nhận được); fix = null = chỉ gợi ý, người viết tự quyết. Không đoạn nào tự sửa. */
export function reviewDocument(input) {
  const text = String(input || "");
  const found = [];
  const add = (kind, start, end, why, fix = null) => found.push({ kind, start, end, original: text.slice(start, end), why, fix });
  const scan = (re, fn) => { let m; re.lastIndex = 0; while ((m = re.exec(text))) fn(m); };

  scan(/[^\S\n]{2,}/g, m => { if (m.index && text[m.index - 1] !== "\n") add("spacing", m.index, m.index + m[0].length, "Thừa khoảng trắng.", " "); });
  scan(/[^\S\n]+([,.;:!?…])/g, m => add("spacing", m.index, m.index + m[0].length, "Không để khoảng trắng trước dấu câu.", m[1]));
  scan(/(\p{L})([,;:])(?=\p{L})/gu, m => add("spacing", m.index + 1, m.index + 2, "Cần khoảng trắng sau dấu câu.", `${m[2]} `));
  scan(/(\p{Ll}{2,})\.(?=\p{Lu})/gu, m => add("spacing", m.index + m[1].length, m.index + m[1].length + 1, "Cần khoảng trắng sau dấu chấm.", ". "));

  scan(/(?<![\p{L}\p{N}@/.-])[\p{L}\p{N}]+(?![\p{L}\p{N}@/-])/gu, m => {
    const low = m[0].toLowerCase();
    if (!ABBR[low]) return;
    const full = ABBR[low];
    add("abbr", m.index, m.index + m[0].length, `“${m[0]}” là viết tắt khi nhắn tin, bài nộp nên viết đủ.`, m[0][0] === m[0][0].toUpperCase() && m[0][0] !== m[0][0].toLowerCase() ? full[0].toUpperCase() + full.slice(1) : full);
  });
  scan(/(?<![\p{L}\p{N}])([\p{L}]+)[^\S\n]+\1(?![\p{L}\p{N}])/giu, m => {
    if (DOUBLE_OK.has(m[1].toLowerCase())) return;
    add("repeat", m.index, m.index + m[0].length, `Từ “${m[1]}” bị lặp liên tiếp.`, m[1]);
  });
  for (const p of SPOKEN) scan(new RegExp(`(?<![\\p{L}])${escapeRe(p)}(?![\\p{L}])`, "giu"), m => add("spoken", m.index, m.index + m[0].length, `“${m[0]}” là văn nói, nên thay bằng cách viết trang trọng hơn.`));

  const seen = new Map();
  let offset = 0;
  for (const raw of text.split("\n")) {
    const para = raw.trimEnd();
    const lead = para.length - para.trimStart().length;
    const body = para.trim();
    const base = offset + lead;
    offset += raw.length + 1;
    if (!body) continue;
    const wc = words(body).length;
    const isHeading = wc < 12 && !/[.!?…:;]$/.test(body);
    if (!isHeading && /^\p{Ll}/u.test(body)) add("capital", base, base + 1, "Đoạn văn nên bắt đầu bằng chữ viết hoa.", body[0].toUpperCase());
    if (!isHeading && !/[.!?…:;)"”]$/.test(body)) add("ending", base + body.length - 1, base + body.length, "Đoạn văn chưa có dấu kết câu.", `${body[body.length - 1]}.`);
    if (wc > LONG_PARA) add("long", base, base + Math.min(body.length, 60), `Đoạn dài ${wc} từ, nên chia nhỏ để dễ đọc.`);
    for (const [open, close] of [["(", ")"], ["“", "”"], ["[", "]"]]) {
      if (body.split(open).length !== body.split(close).length) {
        const at = body.includes(open) ? body.indexOf(open) : body.indexOf(close);
        if (at >= 0) add("bracket", base + at, base + at + 1, `Đoạn này có “${open}” và “${close}” không khớp.`);
      }
    }
    const sents = sentencesIn(para.trimStart(), base);
    sents.forEach((s, i) => {
      const n = words(s.text).length;
      if (n > LONG_SENTENCE) add("long", s.start, s.start + Math.min(s.text.length, 60), `Câu dài ${n} từ, nên tách thành 2–3 câu.`);
      if (n >= 6) {
        const key = words(s.text).map(stripMarks).join(" ");
        if (seen.has(key)) add("duplicate", s.start, s.end, `Câu này trùng với câu ở trước (“${seen.get(key).slice(0, 40)}…”) – hay gặp khi ghép bài nhiều người.`);
        else seen.set(key, s.text);
      }
      const before = i ? sents[i - 1].text : "";
      if (i && /^\p{Ll}/u.test(s.text) && /[.!?…]$/.test(before) && !NO_CAP_AFTER.test(before)) add("capital", s.start, s.start + 1, "Chữ đầu câu nên viết hoa.", s.text[0].toUpperCase());
    });
  }

  // Lỗi có thể chồng nhau: ưu tiên lỗi sửa được và bắt đầu sớm, bỏ phần chồng lấn
  const fixable = found.filter(i => i.fix !== null).sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = [];
  for (const i of fixable) if (!kept.some(k => i.start < k.end && k.start < i.end)) kept.push(i);
  const notes = found.filter(i => i.fix === null);
  return [...kept, ...notes].sort((a, b) => a.start - b.start || a.end - b.end).map((i, n) => ({ ...i, id: `i${n}` }));
}

/** Áp các đề xuất đã chấp nhận, đi từ cuối lên đầu để vị trí không lệch. Trả bản mới, không đổi bản gốc. */
export function applyFixes(text, issues, acceptedIds) {
  const on = new Set(acceptedIds);
  return issues.filter(i => on.has(i.id) && i.fix !== null).sort((a, b) => b.start - a.start)
    .reduce((s, i) => s.slice(0, i.start) + i.fix + s.slice(i.end), String(text));
}

// ---------- Kiểm soát thay đổi ----------
const hasValue = (hay, value) => {
  const v = String(value || "").trim();
  if (v.length < 2) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(v)}(?![\\p{L}\\p{N}])`, "iu").test(String(hay || ""));
};

/**
 * Giá trị cũ của một số liệu còn nằm ở đâu: việc được gắn với số liệu, nội dung việc, ghi chú bài nộp, tài liệu trong Thư viện.
 * Tìm đúng chuỗi giá trị cũ – không phát hiện được khi bài ở file ngoài ONTA nên việc được gắn tay vẫn luôn tính.
 */
export function findImpacted({ fact, oldValue, tasks, docs = [], drafts = {} }) {
  const linked = new Set(fact.taskIds || []);
  const open = tasks.filter(t => !t.deferred);
  const fromDrafts = Object.fromEntries(draftImpact(fact, oldValue, drafts).map(x => [x.taskId, x.why])); // F10: bài đang viết trong Bàn làm bài
  const inTasks = open.map(t => {
    const where = [];
    if (linked.has(t.id)) where.push("đã gắn với số liệu này");
    (fromDrafts[t.id] || []).forEach(w => where.push(w));
    if (hasValue(`${t.title}\n${t.description || ""}\n${t.expectedOutput || ""}`, oldValue)) where.push("nội dung việc còn số cũ");
    if ((t.handoffs || []).some(h => hasValue(h.note, oldValue))) where.push("ghi chú bài nộp còn số cũ");
    return where.length ? { task: t, where } : null;
  }).filter(Boolean);
  const inDocs = docs.filter(d => hasValue(d.text, oldValue)).map(d => ({ docId: d.id, title: d.title }));
  return { tasks: inTasks, docs: inDocs };
}

/** Tình trạng một số liệu: các việc cập nhật còn mở sau lần thay đổi gần nhất. */
export function factStatus(fact, tasks, isDone) {
  const byId = Object.fromEntries(tasks.map(t => [t.id, t]));
  const updates = fact.updates || [];
  const pending = updates.filter(u => { const t = byId[u.taskId]; return t && !isDone(t); });
  return { pending, total: updates.length, clean: !pending.length };
}
