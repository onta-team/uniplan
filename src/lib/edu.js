// ONTA Educator – phần tính toán dùng chung cho trang giảng viên, trang sinh viên, bản demo và máy chủ (api/edu.js).
// Không import gì từ trình duyệt để máy chủ và kiểm thử chạy được.
import { isoDate } from "./v4Nudge.js";

const DAY = 86400000;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // bỏ I, O, 0, 1 cho khỏi nhầm
export const classCode = (n = 6) => Array.from({ length: n }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
export const isCode = v => /^[A-Z0-9]{6}$/.test(String(v || "").trim().toUpperCase());
const cut = (v, n) => String(v ?? "").trim().slice(0, n);

/** Chỉ nhận đường dẫn https (không có tài khoản nhúng trong link). */
export function safeUrl(v) {
  try { const u = new URL(String(v || "").trim()); return u.protocol === "https:" && !u.username && !u.password ? u.href.slice(0, 1000) : ""; } catch { return ""; }
}

// ---------- Tiến độ nhóm ----------
const strip = html => String(html || "").replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\n{3,}/g, "\n\n").trim();

/** Nội dung nhóm V4 (projects/{pid}/v4/state.work) → việc, CHỈ những gì giảng viên được xem. Không có quỹ, đấu thầu, phần nháp. */
export function tasksFromWork(work) {
  let w = work;
  if (typeof w === "string") { try { w = JSON.parse(w); } catch { return []; } }
  const list = Array.isArray(w?.extra) ? w.extra : [];
  return list.map((t, i) => {
    if (!t || t.deleted) return null;
    const out = { name: cut(t.name || "Nhiệm vụ", 160), owner: cut(t.owner, 80), date: cut(t.date, 20), status: ["done", "pending", "doing", "risk", "rescue"].includes(t.status) ? t.status : "todo" };
    // Bài làm: chỉ khi nhóm đã nghiệm thu, và đúng bản đã nghiệm thu
    if (out.status === "done") {
      const rec = (t.v27?.records || []).find(r => r?.kind === "approved"), sec = (w.sections || []).find(x => x?.taskIndex === i);
      const text = strip(rec?.html || rec?.body || sec?.html || "");
      if (text) out.text = text.slice(0, 4000);
    }
    return out;
  }).filter(Boolean);
}

/** Tình trạng một việc: done | review | late | risk | normal. */
export function taskKind(t, today) {
  if (t.status === "done") return "done";
  if (t.status === "pending") return "review";
  const d = isoDate(t.date, today), left = d ? Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY) : null;
  if (left !== null && left < 0) return "late";
  if (["risk", "rescue"].includes(t.status) || (left !== null && left <= 1)) return "risk";
  return "normal";
}

/** Tổng hợp tiến độ của một nhóm từ danh sách việc. */
export function progressOf({ tasks = [], members = [], leader = "", today, at = "" }) {
  const list = tasks.map(t => ({ ...t, date: isoDate(t.date, today) || "", kind: taskKind(t, today) }));
  const n = k => list.filter(t => t.kind === k).length, done = n("done"), late = n("late"), risk = n("risk"), review = n("review"), total = list.length;
  const names = [...new Set([leader, ...members, ...list.map(t => t.owner)].filter(Boolean))];
  return {
    total, done, late, risk, review, pct: total ? Math.round(done / total * 100) : null,
    kind: !total ? "empty" : done === total ? "done" : late ? "late" : risk ? "risk" : "normal",
    members: names.map(name => { const a = list.filter(t => t.owner === name); return { name, lead: name === leader, total: a.length, done: a.filter(t => t.kind === "done").length, late: a.filter(t => t.kind === "late").length, risk: a.filter(t => t.kind === "risk").length }; }),
    tasks: list, at
  };
}

export const KIND = {
  late: { label: "Quá hạn", tone: "bad", rank: 0 }, risk: { label: "Có nguy cơ", tone: "warn", rank: 1 }, normal: { label: "Đang thực hiện", tone: "info", rank: 2 },
  empty: { label: "Chưa giao việc", tone: "mute", rank: 3 }, done: { label: "Đã duyệt hết", tone: "ok", rank: 4 }, wait: { label: "Chờ liên kết", tone: "mute", rank: 5 }, review: { label: "Chờ duyệt", tone: "info", rank: 2 }
};
/** Câu ngắn giải thích tình trạng nhóm. */
export function statusText(p) {
  if (!p) return "Đang tải tiến độ";
  if (p.late) return `${p.late} việc quá hạn`;
  if (p.risk) return `${p.risk} việc có nguy cơ trễ`;
  return p.kind === "empty" ? "Nhóm chưa giao việc" : p.kind === "done" ? "Đã duyệt hết việc" : p.review ? `${p.review} việc chờ duyệt` : "Đúng tiến độ";
}

// ---------- Lớp, nhóm trong lớp ----------
/** Danh sách nhóm của lớp = nhóm đã liên kết + nhóm giảng viên nhập sẵn mà chưa liên kết. */
export function classGroups(cls, links = [], progress = {}) {
  const on = links.filter(l => l.status === "approved"), used = new Set(on.map(l => l.rid).filter(Boolean)), roster = cls?.roster || [];
  const rows = on.map(l => { const slot = roster.find(r => r.id === l.rid), p = progress[l.pid] || null; return { key: l.pid, pid: l.pid, cid: cls.id, linked: true, name: slot?.name || l.groupName, sub: slot && l.groupName !== cls.name ? l.groupName : "", leader: l.leaderName || slot?.leader || "", p, kind: p?.kind || "normal", link: l }; });
  const wait = roster.filter(r => !used.has(r.id)).map(r => ({ key: r.id, rid: r.id, cid: cls.id, linked: false, name: r.name, sub: "", leader: r.leader || "", p: null, kind: "wait" }));
  return sortGroups([...rows, ...wait]);
}
export const sortGroups = rows => [...rows].sort((a, b) => KIND[a.kind].rank - KIND[b.kind].rank || a.name.localeCompare(b.name, "vi", { numeric: true }));
export const needsCare = r => r.linked && Boolean(r.p && (r.p.late || r.p.risk));

/** Dán danh sách nhóm (mỗi dòng một nhóm, "tên ; nhóm trưởng" hoặc hai cột từ Excel). Bỏ dòng trùng tên. */
export function parseRoster(text, current = [], makeId = i => `r${Date.now().toString(36)}${i}`) {
  const seen = new Set(current.map(r => r.name.toLowerCase())), out = [];
  String(text || "").split(/\r?\n/).forEach((line, i) => {
    const [name, leader = ""] = line.split(/\t|;/).map(x => x.trim());
    if (!name || seen.has(name.toLowerCase()) || current.length + out.length >= 100) return;
    seen.add(name.toLowerCase());
    out.push({ id: makeId(i), name: name.slice(0, 80), leader: leader.slice(0, 80) });
  });
  return out;
}
export const numberedGroups = n => Array.from({ length: Math.max(1, Math.min(100, Math.floor(n) || 1)) }, (_, i) => `Nhóm ${String(i + 1).padStart(2, "0")}`).join("\n");

// ---------- Đề bài ----------
export const FORMATS = ["Báo cáo nhóm", "Thuyết trình", "Đồ án / Dự án", "Bài nghiên cứu", "Khác"];
export const rubricSum = rows => Math.round((rows || []).reduce((n, r) => n + (Number(r.weight) || 0), 0) * 100) / 100;

/** Kiểm tra đề bài. Trả về { errors: {ô: câu}, value } ; value đã cắt gọn và bỏ dòng trống. */
export function checkAssign(a, publish) {
  const errors = {}, rows = (list, keys) => (list || []).map(r => Object.fromEntries(keys.map(k => [k, cut(r?.[k], k === "desc" ? 400 : k === "url" ? 1000 : 160)]))).filter(r => keys.some(k => r[k]));
  const v = {
    title: cut(a.title, 160), text: cut(a.text, 6000), due: /^\d{4}-\d{2}-\d{2}$/.test(a.due || "") ? a.due : "", format: FORMATS.includes(a.format) ? a.format : FORMATS[0],
    outputs: cut(a.outputs, 2000), rubricNote: cut(a.rubricNote, 2000), criteria: rows(a.criteria, ["name", "weight", "desc"]), milestones: rows(a.milestones, ["name", "date"]), resources: rows(a.resources, ["name", "url"]),
    to: a.to === "all" || !Array.isArray(a.to) ? "all" : [...new Set(a.to)]
  };
  if (!v.title) errors.title = "Nhập tên đề bài.";
  if (publish && !v.text) errors.text = "Nhập yêu cầu để nhóm biết cần làm gì.";
  if (publish && !v.due) errors.due = "Chọn hạn nộp.";
  if (v.criteria.some(r => !r.name || !(Number(r.weight) > 0) || Number(r.weight) > 100)) errors.criteria = "Mỗi tiêu chí cần có tên và trọng số từ 1 đến 100.";
  else if (publish && v.criteria.length && rubricSum(v.criteria) !== 100) errors.criteria = `Tổng trọng số đang là ${rubricSum(v.criteria)}%, cần đủ 100%.`;
  if (v.milestones.some(r => !r.name || !/^\d{4}-\d{2}-\d{2}$/.test(r.date))) errors.milestones = "Mỗi mốc cần có tên và ngày.";
  else if (v.due && v.milestones.some(r => r.date > v.due)) errors.milestones = "Mốc bàn giao không được sau hạn nộp.";
  if (v.resources.some(r => !r.name || !safeUrl(r.url))) errors.resources = "Mỗi tài liệu cần có tên và đường dẫn https.";
  if (publish && v.to !== "all" && !v.to.length) errors.to = "Chọn ít nhất một nhóm nhận đề.";
  v.criteria = v.criteria.map(r => ({ ...r, weight: Number(r.weight) }));
  v.resources = v.resources.map(r => ({ ...r, url: safeUrl(r.url) }));
  v.milestones.sort((x, y) => x.date.localeCompare(y.date));
  return { errors, value: v };
}
/** Nhóm này có nhận đề không (to = "all" hoặc danh sách pid / mã nhóm nhập sẵn). */
export const receives = (a, link) => a.state === "published" && (a.to === "all" || (a.to || []).some(k => k === link.pid || (link.rid && k === link.rid)));
/** Phần của đề gửi sang cho nhóm sinh viên. */
export const assignForGroup = a => ({ kind: "assign", aid: a.id, title: a.title, text: a.text, due: a.due, format: a.format || "", outputs: a.outputs || "", criteria: a.criteria || [], milestones: a.milestones || [], resources: a.resources || [], rubricNote: a.rubricNote || "", rev: a.rev || 1, at: a.publishedAt || a.updatedAt || "" });

// ---------- Bài gửi xin góp ý ----------
export const SUB = { missing: { label: "Chưa gửi", tone: "mute" }, received: { label: "Chờ nhận xét", tone: "warn" }, revision: { label: "Cần chỉnh sửa", tone: "bad" }, reviewed: { label: "Đã nhận xét", tone: "ok" } };
/** Ngày gửi (giờ Việt Nam) so với hạn: true = trễ, false = đúng hạn, null = đề không có hạn. */
export function isLate(at, due) {
  if (!due || !at) return null;
  return new Date(Date.parse(at) + 7 * 3600000).toISOString().slice(0, 10) > due;
}
const byAt = (a, b) => String(a.at || "").localeCompare(String(b.at || ""));
export const subsOf = (items, aid) => items.filter(i => i.kind === "sub" && (!aid || i.aid === aid)).sort(byAt);
/** Một dòng cho mỗi cặp nhóm × đề bài, kể cả nhóm chưa gửi. */
export function reviewRows(cls, groups, assigns, itemsByPid) {
  return assigns.filter(a => a.state === "published").flatMap(a => groups.filter(g => a.to === "all" || (a.to || []).some(k => k === g.pid || k === g.rid || (g.link?.rid && k === g.link.rid))).map(g => {
    const versions = g.linked ? subsOf(itemsByPid[g.pid] || [], a.id) : [], last = versions.at(-1) || null;
    return { key: `${cls.id}|${a.id}|${g.key}`, cls, a, g, versions, last, status: last ? last.status || "received" : "missing" };
  }));
}
/** Trao đổi đang chờ ai: "teacher" | "group" | "" (đã đóng). */
export function waitingFor(note) {
  if (note.closed) return "";
  const last = (note.replies || []).at(-1);
  return (last ? last.from : note.from) === "teacher" ? "group" : "teacher";
}

/** Điểm tin của lớp: vài câu dựng từ dữ liệu, không đánh giá sinh viên. */
export function digest(rows, review, notes) {
  const on = rows.filter(r => r.linked), care = on.filter(needsCare), ok = on.filter(r => r.p && !needsCare(r) && r.kind !== "empty"), empty = on.filter(r => r.kind === "empty"), wait = rows.filter(r => !r.linked);
  const lines = [];
  if (ok.length) lines.push({ tone: "ok", text: `${ok.length} nhóm đang đúng tiến độ.` });
  if (care.length) lines.push({ tone: "bad", text: `${care.length} nhóm cần quan tâm: ${care.slice(0, 3).map(r => `${r.name} (${statusText(r.p)})`).join(", ")}${care.length > 3 ? "…" : ""}.` });
  if (empty.length) lines.push({ tone: "mute", text: `${empty.length} nhóm chưa giao việc cho thành viên.` });
  if (wait.length) lines.push({ tone: "mute", text: `${wait.length} nhóm chưa nhập mã lớp.` });
  const need = review.filter(r => r.status === "received").length, ask = notes.filter(n => waitingFor(n) === "teacher").length;
  if (need) lines.push({ tone: "warn", text: `${need} bài đang chờ bạn nhận xét.` });
  if (ask) lines.push({ tone: "warn", text: `${ask} trao đổi đang chờ bạn trả lời.` });
  return lines;
}

/** Tin mới cho nhóm sinh viên (chưa xem trên máy này). seen: { [id]: dấu } */
export function studentNews(items, seen = {}) {
  const out = [];
  for (const i of items) {
    if (i.kind === "assign" && seen[i.id] !== String(i.rev || 1)) out.push({ id: i.id, mark: String(i.rev || 1), tab: "assign", title: (i.rev || 1) > 1 ? "Giảng viên cập nhật đề bài" : "Giảng viên giao đề bài mới", detail: i.title, at: i.at });
    if (i.kind === "sub" && ["revision", "reviewed"].includes(i.status) && seen[i.id] !== String(i.reviewAt || "")) out.push({ id: i.id, mark: String(i.reviewAt || ""), tab: "sent", title: i.status === "revision" ? "Giảng viên yêu cầu chỉnh sửa" : "Giảng viên đã nhận xét bài", detail: i.title, at: i.reviewAt });
    if (i.kind === "note") {
      const n = (i.replies || []).filter(r => r.from === "teacher").length + (i.from === "teacher" ? 1 : 0);
      if (n && seen[i.id] !== String(n)) out.push({ id: i.id, mark: String(n), tab: "talk", title: "Giảng viên góp ý cho nhóm", detail: i.target || "Cả bài", at: (i.replies || []).at(-1)?.at || i.at });
    }
  }
  return out.sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
}
