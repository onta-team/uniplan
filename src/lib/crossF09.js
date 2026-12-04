// F09 – Đối chiếu phần việc với bộ khung chung và bài của thành viên khác (gói Pro). Quy tắc cố định, không phải AI:
//   conflict  – cùng một chỉ tiêu (cùng tên, cùng kỳ, cùng đơn vị) nhưng hai phần ghi hai giá trị khác nhau
//   stale     – bài còn dùng giá trị CŨ của số liệu chung đã được cập nhật
//   duplicate – một đoạn văn gần như trùng với đoạn trong phần khác (so theo cụm 5 từ, không theo từ khoá)
//   link      – phần này cần kết quả của phần khác (bộ khung F08) nhưng chưa thấy nhắc tới kết luận của phần đó
//   scope     – mục tiêu chung nói một phạm vi (VD Việt Nam) nhưng bài phân tích phạm vi khác mà không giải thích
// Mỗi cảnh báo có bằng chứng ở cả hai phía; nhiều trường hợp KHÔNG phải lỗi (giá hiện tại ≠ giá dự kiến) được bỏ qua.

const norm = s => String(s || "").normalize("NFC");
const fold = s => norm(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");
const sentencesOf = text => norm(text).replace(/\r/g, "").split(/(?<=[.!?;])\s+|\n+/).map(s => s.trim()).filter(Boolean);
const STOP = new Set("la cua cho va cac voi trong theo mot nhung duoc nay do thi se da dang co khong ve tu den tai khi neu hay hoac nhu bang moi so phan chuong bai".split(" "));
const wordsOf = s => fold(s).split(/[^a-z0-9]+/).filter(w => w.length > 1 && !STOP.has(w));
const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };

// ---------- Số liệu có ngữ cảnh ----------
const QUAL = [["du kien", "dự kiến"], ["hien tai", "hiện tại"], ["muc tieu", "mục tiêu"], ["thuc te", "thực tế"], ["trung binh", "trung bình"], ["toi da", "tối đa"], ["toi thieu", "tối thiểu"], ["doi thu", "đối thủ"]];
const END = "(?![\\p{L}\\d])"; // ranh giới chữ đúng với tiếng Việt (\\b không hiểu “đ”, “ổ”…)
const U = src => new RegExp(`^(?:${src})${END}`, "iu");
const UNIT = [
  [U("triệu(?:\\s*(?:đồng|đ))?"), "vnd", 1e6], [U("tỷ(?:\\s*(?:đồng|đ))?"), "vnd", 1e9], [U("đồng|vnđ|vnd|đ"), "vnd"], [/^%/, "%"],
  [U("người|đáp viên|sinh viên|khách hàng"), "người"], [U("sản phẩm|đơn hàng|đơn"), "sp"], [U("tuổi"), "tuổi"]
];
const NUM = /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)(?:\s*[–-]\s*(\d+))?\s*(triệu(?:\s*(?:đồng|đ))?|tỷ(?:\s*(?:đồng|đ))?|đồng|vnđ|vnd|đ|%|người|đáp viên|sinh viên|khách hàng|sản phẩm|đơn hàng|đơn|tuổi)?(?![\p{L}\d])/giu;
const toNumber = s => Number(String(s).replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."));

/** Tách các số liệu kèm nhãn (chữ đứng trước con số trong cùng câu), kỳ (tháng/năm) và từ phân biệt (dự kiến / hiện tại…). */
export function claimsOf(text) {
  const out = [];
  for (const s of sentencesOf(text)) {
    let m;
    NUM.lastIndex = 0;
    while ((m = NUM.exec(s))) {
      const unitTxt = m[3] || "";
      if (!unitTxt) continue; // chỉ lấy số có đơn vị → tránh nhầm số thứ tự, số năm
      const u = UNIT.find(([re]) => re.test(unitTxt));
      if (!u) continue;
      const before = s.slice(0, m.index);
      const seg = (before.replace(/[\s:–-]*(?:là|đạt|khoảng|ở mức|bằng|còn|chỉ|từ)?[\s:–-]*$/i, "").split(/[,;(]|\.\s/).pop()) || before;
      const label = wordsOf(seg).slice(-6);
      if (label.length < 2) continue;
      const f = fold(before.slice(-80));
      const qual = QUAL.filter(([k]) => f.includes(k)).map(([, v]) => v);
      const period = (f.match(/(thang|quy|nam)\s*\d{1,4}/g) || []).join(" ");
      const lo = toNumber(m[1]) * (u[2] || 1), hi = m[2] ? Number(m[2]) * (u[2] || 1) : null;
      out.push({ label, qual, period, unit: u[1], value: hi ? `${lo}-${hi}` : String(lo), shown: m[0].trim(), sentence: s.slice(0, 220) });
    }
  }
  return out;
}

const overlap = (a, b) => { const A = new Set(a), B = new Set(b); const n = [...A].filter(x => B.has(x)).length; return n / Math.max(1, Math.min(A.size, B.size)); };
const sameKind = (a, b) => a.unit === b.unit && a.period === b.period && a.qual.join() === b.qual.join() && overlap(a.label, b.label) >= 0.67;

// ---------- Trùng đoạn ----------
const shingles = (text, n = 5) => { const w = fold(text).split(/[^a-z0-9]+/).filter(Boolean); const set = new Set(); for (let i = 0; i + n <= w.length; i++) set.add(w.slice(i, i + n).join(" ")); return set; };
const paragraphs = text => norm(text).split(/\n{1,}/).map(p => p.trim()).filter(p => p.split(/\s+/).length >= 25);

// ---------- Phạm vi ----------
const PLACES = [["viet nam", "Việt Nam"], ["ha noi", "Hà Nội"], ["tp.hcm", "TP.HCM"], ["ho chi minh", "TP.HCM"], ["hoa ky", "Hoa Kỳ"], [" my ", "Mỹ"], ["trung quoc", "Trung Quốc"], ["nhat ban", "Nhật Bản"], ["han quoc", "Hàn Quốc"], ["thai lan", "Thái Lan"], ["singapore", "Singapore"], ["chau au", "châu Âu"], ["indonesia", "Indonesia"]];
const placesIn = text => { const f = ` ${fold(text)} `; return PLACES.map(([k, v]) => [v, f.split(k).length - 1]).filter(([, n]) => n > 0); };

/**
 * Đối chiếu một phần với các phần khác.
 * me: { taskId, title, text }, others: [{ taskId, title, text, who, updatedAt }], facts: Sổ số liệu chung (có history),
 * frame: project.frame (F08) – để biết phần này cần kết quả của phần nào và mục tiêu chung.
 * Trả về danh sách cảnh báo { key, type, title, detail, evidence:[{part, who, shown, snippet, updatedAt, mine}], basis, otherTaskId }.
 */
export function crossIssues({ me = {}, others = [], facts = [], frame = null } = {}) {
  const out = [];
  const mineClaims = claimsOf(me.text);
  // A. Lệch số liệu giữa các phần (cùng chỉ tiêu, cùng kỳ, cùng đơn vị, cùng loại “dự kiến / hiện tại”)
  for (const o of others) {
    const theirs = claimsOf(o.text);
    for (const a of mineClaims) {
      const b = theirs.find(x => sameKind(a, x) && x.value !== a.value);
      if (!b) continue;
      const name = a.sentence.slice(0, a.sentence.indexOf(a.shown)).replace(/[:\s–-]+$/, "").split(/[,;.]/).pop().trim() || a.label.join(" ");
      const key = `conflict:${hash(a.label.join(" ") + a.qual + a.period)}:${o.taskId}`;
      if (out.some(x => x.key === key)) continue;
      const fact = facts.find(f => overlap(wordsOf(f.name), a.label) >= 0.67);
      out.push({
        key, type: "conflict", otherTaskId: o.taskId,
        title: `Lệch số liệu: ${name.slice(0, 60)}`,
        detail: "Hai phần ghi hai giá trị khác nhau cho cùng một chỉ tiêu (cùng kỳ, cùng đơn vị).",
        basis: fact ? `Số liệu chung đã chốt: ${fact.name} = ${fact.value}` : "Nhóm chưa chốt số này trong dữ liệu chung – thống nhất rồi ghi vào Sổ số liệu.",
        evidence: [{ part: me.title, shown: a.shown, snippet: a.sentence, mine: true }, { part: o.title, who: o.who, shown: b.shown, snippet: b.sentence, updatedAt: o.updatedAt }]
      });
    }
  }
  // E. Còn dùng giá trị cũ của số liệu chung
  for (const f of facts) {
    const olds = (f.history || []).slice(0, -1).map(h => String(h.value || "").trim()).filter(v => v && v !== String(f.value).trim());
    const nameHit = wordsOf(f.name).length && fold(me.text).includes(fold(f.name).slice(0, 40));
    const old = olds.find(v => nameHit && fold(me.text).includes(fold(v)));
    if (old && !fold(me.text).includes(fold(String(f.value)))) {
      const s = sentencesOf(me.text).find(x => fold(x).includes(fold(old))) || "";
      out.push({ key: `stale:${hash(f.name + old)}`, type: "stale", title: `Đang dùng giá trị cũ: ${f.name}`, detail: `Nhóm đã cập nhật ${f.name} từ ${old} thành ${f.value}.`, basis: `Sổ số liệu chung${f.source ? ` · nguồn: ${f.source}` : ""}`, evidence: [{ part: me.title, shown: old, snippet: s.slice(0, 220), mine: true }] });
    }
  }
  // B. Trùng đoạn (≥ 50% cụm 5 từ của một đoạn ≥ 25 từ xuất hiện ở phần khác)
  const myParas = paragraphs(me.text);
  for (const o of others) {
    const theirs = shingles(o.text);
    if (!theirs.size) continue;
    for (const p of myParas) {
      const sh = shingles(p);
      const hit = [...sh].filter(x => theirs.has(x)).length / Math.max(1, sh.size);
      if (hit < 0.5) continue;
      const otherPara = paragraphs(o.text).map(q => ({ q, s: [...shingles(q)].filter(x => sh.has(x)).length })).sort((x, y) => y.s - x.s)[0]?.q || "";
      out.push({ key: `dup:${hash(p.slice(0, 80))}:${o.taskId}`, type: "duplicate", otherTaskId: o.taskId, title: `Trùng nội dung với “${o.title}”`, detail: `Khoảng ${Math.round(hit * 100)}% đoạn này trùng với một đoạn ở phần kia – kiểm tra xem hai phần có đang làm trùng nhiệm vụ không.`, basis: "So khớp từng cụm 5 từ liên tiếp, không so theo từ khoá.", evidence: [{ part: me.title, snippet: p.slice(0, 220), mine: true }, { part: o.title, who: o.who, snippet: otherPara.slice(0, 220), updatedAt: o.updatedAt }] });
      break;
    }
  }
  // C. Thiếu mạch liên kết với phần mình cần đầu vào (bộ khung F08)
  const meCh = frame?.chapters?.find(c => c.taskId === me.taskId);
  if (meCh && String(me.text).split(/\s+/).length >= 80) {
    for (const k of meCh.dependsOn || []) {
      const dep = frame.chapters.find(c => c.key === k);
      const o = others.find(x => x.taskId === dep?.taskId);
      if (!o || String(o.text).split(/\s+/).length < 80) continue;
      const concl = sentencesOf(o.text).filter(s => /cho thấy|kết luận|ưu tiên|chủ yếu|đa số|phần lớn|quan trọng nhất|nhận thấy/i.test(s));
      if (!concl.length) continue;
      // Ý chính của kết luận: cụm ngay sau “ưu tiên / quan trọng nhất / chủ yếu…” (VD “ưu tiên độ bền” → “độ bền”)
      const mine = fold(me.text);
      const focus = concl.map(s => (s.match(/(?:ưu tiên|quan tâm nhất (?:tới|đến)|quan trọng nhất là|chủ yếu là|chủ yếu|đa số chọn|phần lớn chọn)\s+([^,.;]{2,40})/i) || [])[1]).filter(Boolean)
        .map(x => fold(x).split(/\s+/).filter(w => !STOP.has(w)).slice(0, 2).join(" ")).filter(x => x.length >= 3);
      const GENERIC = new Set(["khach hang", "san pham", "ket qua", "khao sat", "cho thay", "doanh nghiep", "thi truong", "nguoi dung"]);
      const bigrams = s => { const w = fold(s).split(/[^a-z0-9]+/).filter(x => x && !STOP.has(x)); return w.slice(1).map((x, i) => `${w[i]} ${x}`).filter(b => !GENERIC.has(b)); };
      const linked = focus.length ? focus.some(f => mine.includes(f)) : concl.some(s => bigrams(s).filter(b => mine.includes(b)).length >= 2);
      if (!linked) out.push({ key: `link:${k}`, type: "link", otherTaskId: o.taskId, title: `Chưa liên kết với kết quả “${dep.title}”`, detail: `Phần này cần đầu vào từ “${dep.title}”, nhưng chưa thấy nhắc tới kết luận của phần đó.`, basis: "Bộ khung chung: phần này dùng kết quả của phần kia.", evidence: [{ part: dep.title, who: o.who, snippet: concl[0].slice(0, 220), updatedAt: o.updatedAt }] });
    }
  }
  // D. Lệch phạm vi so với mục tiêu chung
  if (frame?.goal && String(me.text).split(/\s+/).length >= 60) {
    const goalPlaces = placesIn(frame.goal).map(([p]) => p);
    const mine = placesIn(me.text);
    const foreign = mine.filter(([p, n]) => goalPlaces.length && !goalPlaces.includes(p) && n >= 2);
    const explained = /so sánh|tham khảo|bài học|kinh nghiệm/i.test(me.text);
    if (foreign.length && !explained) out.push({ key: `scope:${foreign.map(([p]) => p).join()}`, type: "scope", title: "Có thể lệch phạm vi", detail: `Mục tiêu chung là ${goalPlaces.join(", ")}, nhưng phần này phân tích ${foreign.map(([p]) => p).join(", ")} mà chưa nói lý do.`, basis: `Mục tiêu chung: ${frame.goal}`, evidence: [{ part: me.title, snippet: (sentencesOf(me.text).find(s => fold(s).includes(fold(foreign[0][0]))) || "").slice(0, 220), mine: true }] });
  }
  return out;
}

export const ISSUE_LABEL = { conflict: "Lệch số liệu", stale: "Số liệu cũ", duplicate: "Trùng nội dung", link: "Thiếu liên kết", scope: "Lệch phạm vi" };

/**
 * Ghép cảnh báo đang có với quyết định đã lưu (draft.crossReview): bác bỏ thì ẩn (vẫn xem lại được);
 * đã gửi yêu cầu sửa mà nay không còn phát hiện → “đã xử lý” (chỉ đóng khi kiểm tra lại không còn, không đóng vì có bản mới).
 */
export function reviewState(issues, review = {}) {
  const now = new Set(issues.map(i => i.key));
  const open = issues.filter(i => review[i.key]?.state !== "dismissed").map(i => ({ ...i, sent: review[i.key]?.state === "sent" ? review[i.key] : null }));
  const dismissed = issues.filter(i => review[i.key]?.state === "dismissed").map(i => ({ ...i, note: review[i.key].note || "" }));
  const fixed = Object.entries(review).filter(([k, v]) => v.state === "sent" && !now.has(k)).map(([k, v]) => ({ key: k, title: v.title || "Cảnh báo", at: v.at }));
  return { open, dismissed, fixed };
}
