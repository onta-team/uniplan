// Nhắc hằng ngày (8:00) cho dữ liệu nhóm của giao diện V4 (projects/{pid}/v4/state).
// Hàm thuần: máy chủ api/daily-nudges.js gọi; kiểm thử ở tests/v4Nudge.test.js.
// Nội dung V4 lưu theo TÊN thành viên → đổi sang uid qua project.members (bỏ giáo viên, bỏ tên trùng).

const clean = n => String(n || "").replace(/\(.*?\)/g, "").trim();
const DAY = 86400000;
/** "2026-12-20" hoặc "20/12" (năm của hôm nay) → "YYYY-MM-DD" | "" */
export function isoDate(v, today) {
  const s = String(v || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = /^(\d{1,2})\/(\d{1,2})$/.exec(s);
  return m ? `${today.slice(0, 4)}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
}
const days = (a, b) => Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / DAY);
const dm = d => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Tên → uid trong nhóm; tên trùng nhau thì không đoán. */
export function nameMap(project) {
  const by = {};
  for (const [uid, m] of Object.entries(project?.members || {})) {
    if (m?.role === "teacher" || !(project.memberIds || Object.keys(project.members)).includes(uid)) continue;
    const n = clean(m?.name);
    if (n) by[n] = by[n] === undefined ? uid : null;
  }
  return by;
}

/**
 * Từ một nhóm V4 → { members: { uid: [item] }, leader: { uid, overdue, waitingReview, rescue } | null, keeper: { uid, deposits } | null }.
 * item: { title, reason, projectName, projectId } (giống email nhắc việc).
 */
export function v4Daily({ project, state, today }) {
  const out = { members: {}, leader: null, keeper: null };
  if (!project || project.dissolvedAt || !state?.work) return out;
  let w;
  try { w = JSON.parse(state.work); } catch { return out; }
  const tasks = Array.isArray(w?.extra) ? w.extra : [];
  const uidOf = nameMap(project);
  let overdue = 0, waitingReview = 0;
  for (const t of tasks) {
    if (!t || t.deleted || t.status === "done") continue;
    if (t.status === "pending") { waitingReview++; continue; }
    const d = isoDate(t.date, today);
    if (!d) continue;
    const left = days(d, today);
    if (left < 0) overdue++;
    if (left > 1) continue;
    const uid = uidOf[clean(t.owner)];
    if (!uid) continue;
    const reason = left < 0 ? `trễ ${-left} ngày (hạn ${dm(d)})` : left === 0 ? "hạn hôm nay" : "hạn ngày mai";
    (out.members[uid] ||= []).push({ title: String(t.name || "Nhiệm vụ").slice(0, 120), reason, projectName: project.name, projectId: project.id, left });
  }
  for (const k of Object.keys(out.members)) out.members[k].sort((a, b) => a.left - b.left);
  const c = w?.rsc?.case;
  const rescue = Boolean(c && w.rsc.ri >= 0 && !["done", "resolved"].includes(c.phase));
  if (project.leaderId && (overdue || waitingReview || rescue)) out.leader = { uid: project.leaderId, overdue, waitingReview, rescue };
  const f = c?.fund, deposits = (f?.requests || []).filter(r => r?.status === "pending");
  const keeperUid = f?.keeper ? uidOf[clean(f.keeper)] : null;
  if (keeperUid && deposits.length) out.keeper = { uid: keeperUid, deposits: deposits.length };
  return out;
}

/** Gom nhiều nhóm → { members: Map uid→items, leaders: Map uid→[{name,note}] } */
export function v4DailyAll(list, today) {
  const members = new Map(), leaders = new Map();
  const add = (map, k, v) => map.set(k, [...(map.get(k) || []), ...v]);
  for (const { project, state } of list) {
    const r = v4Daily({ project, state, today });
    for (const [uid, items] of Object.entries(r.members)) add(members, uid, items);
    if (r.leader) add(leaders, r.leader.uid, [{ name: project.name, note: [r.leader.overdue ? `${r.leader.overdue} việc trễ` : "", r.leader.waitingReview ? `${r.leader.waitingReview} bài chờ duyệt` : "", r.leader.rescue ? "đang cứu tiến độ" : ""].filter(Boolean).join(", ") }]);
    if (r.keeper) add(leaders, r.keeper.uid, [{ name: project.name, note: `${r.keeper.deposits} khoản góp quỹ chờ đối soát` }]);
  }
  return { members, leaders };
}
