// Đo lường theo nhóm: chỉ ghi loại hành động, mã nhóm, người làm và thời điểm – không ghi nội dung bài.
// Mỗi sự kiện: { type, pid, uid, at, tid?, lateH? }
export const EVENT_TYPES = ["group_created", "member_joined", "task_assigned", "task_opened", "handoff", "approved", "changes_requested", "active", "late_handled", "rescue_opened", "rescue_supported", "handover_accepted", "rescue_resolved"];

const DAY = 86400000;
const ms = iso => new Date(iso).getTime();
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
const median = list => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Số giờ việc đã trễ tính từ cuối ngày hạn (dueDate dạng YYYY-MM-DD, giờ máy người dùng)
export function lateHours(dueDate, now = Date.now()) {
  if (!dueDate) return 0;
  const end = new Date(`${dueDate}T23:59:59`).getTime();
  return now > end ? Math.round((now - end) / 3600000) : 0;
}

// Tính 5 chỉ số cho khoảng `days` ngày gần nhất. Trả null cho chỉ số chưa đủ dữ liệu (không bịa số).
export function groupMetrics(events, now = Date.now(), days = 30) {
  const since = now - days * DAY;
  const inWin = events.filter(e => ms(e.at) >= since && ms(e.at) <= now);
  const by = (list, type) => list.filter(e => e.type === type);

  // 1. Tạo nhóm thành công: nhóm tạo trong kỳ, đến nay có ≥1 người khác tham gia và ≥1 việc được giao
  const created = [...new Set(by(inWin, "group_created").map(e => e.pid))];
  const joined = new Set(by(events, "member_joined").map(e => e.pid));
  const assignedGroups = new Set(by(events, "task_assigned").map(e => e.pid));
  const activated = created.filter(p => joined.has(p) && assignedGroups.has(p));

  // 2. Nhóm có ≥2 người hoạt động: trong các nhóm có hoạt động trong kỳ
  const people = {};
  inWin.forEach(e => { (people[e.pid] ||= new Set()).add(e.uid); });
  const activeGroups = Object.keys(people);
  const collab = activeGroups.filter(p => people[p].size >= 2);

  // 3. Nhiệm vụ được bàn giao: việc giao trong kỳ, đến nay đã có bài nộp
  const assigned = [...new Set(by(inWin, "task_assigned").map(e => `${e.pid}/${e.tid}`))];
  const handed = new Set(by(events, "handoff").map(e => `${e.pid}/${e.tid}`));
  const delivered = assigned.filter(k => handed.has(k));

  // 4. Quay lại sau 7 ngày: nhóm có hoạt động 8–14 ngày trước, tuần này còn quay lại
  const between = (a, b) => new Set(events.filter(e => ms(e.at) > now - b * DAY && ms(e.at) <= now - a * DAY).map(e => e.pid));
  const lastWeek = [...between(7, 14)];
  const thisWeek = between(0, 7);
  const returned = lastWeek.filter(p => thisWeek.has(p));

  // 5. Thời gian xử lý việc trễ: lần xử lý đầu tiên của mỗi việc trễ (giờ, trung vị)
  const firstLate = {};
  by(inWin, "late_handled").sort((a, b) => ms(a.at) - ms(b.at)).forEach(e => { const k = `${e.pid}/${e.tid}`; if (!(k in firstLate)) firstLate[k] = Number(e.lateH) || 0; });
  const lateList = Object.values(firstLate);

  return {
    days,
    activation: { value: pct(activated.length, created.length), num: activated.length, den: created.length },
    collaboration: { value: pct(collab.length, activeGroups.length), num: collab.length, den: activeGroups.length },
    delivery: { value: pct(delivered.length, assigned.length), num: delivered.length, den: assigned.length },
    retention: { value: pct(returned.length, lastWeek.length), num: returned.length, den: lastWeek.length },
    lateFix: { hours: median(lateList), count: lateList.length }
  };
}

// Bảng theo từng nhóm: người hoạt động 7 ngày, việc giao / đã nộp trong kỳ, lần hoạt động cuối
export function perGroup(events, now = Date.now(), days = 30) {
  const since = now - days * DAY;
  const rows = {};
  events.forEach(e => {
    const r = (rows[e.pid] ||= { pid: e.pid, week: new Set(), assigned: new Set(), handed: new Set(), last: "" });
    const t = ms(e.at);
    if (t > now - 7 * DAY && t <= now) r.week.add(e.uid);
    if (t >= since && e.type === "task_assigned") r.assigned.add(e.tid);
    if (e.type === "handoff") r.handed.add(e.tid);
    if (e.at > r.last) r.last = e.at;
  });
  return Object.values(rows).map(r => ({
    pid: r.pid, activeWeek: r.week.size, assigned: r.assigned.size,
    handed: [...r.assigned].filter(t => r.handed.has(t)).length, last: r.last
  })).sort((a, b) => b.last.localeCompare(a.last));
}

// Ghi "đang hoạt động" tối đa 1 lần / người / nhóm / ngày
export function activeKey(pid, uid, now = new Date()) {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `onta_act_${pid}_${uid}_${d}`;
}

// ================= Bảng điều khiển hệ thống (4 mục) =================
const inRange = (iso, from, to) => { const t = new Date(iso).getTime(); return t >= from && t <= to; };

/** DAU / MAU: số người có ít nhất một hành động trong 1 ngày / 30 ngày. Nhóm hoạt động 7 ngày. */
export function activity(events, now = Date.now()) {
  const users = d => new Set(events.filter(e => inRange(e.at, now - d * DAY, now)).map(e => e.uid)).size;
  const groups = d => new Set(events.filter(e => inRange(e.at, now - d * DAY, now)).map(e => e.pid)).size;
  const dau = users(1), mau = users(30);
  return { dau, wau: users(7), mau, stickiness: mau ? Math.round((dau / mau) * 100) : null, activeGroups7: groups(7), activeGroups30: groups(30) };
}

/**
 * Chỉ số trọng tâm: trong các nhóm BẮT ĐẦU hoạt động trong kỳ (sự kiện đầu tiên), bao nhiêu nhóm có
 * ít nhất một nhiệm vụ được bàn giao VÀ được xử lý (duyệt hoặc yêu cầu sửa) trong 7 ngày đầu.
 */
export function northStar(events, now = Date.now(), days = 30) {
  const first = {};
  events.forEach(e => { if (!first[e.pid] || e.at < first[e.pid]) first[e.pid] = e.at; });
  const since = now - days * DAY;
  const started = Object.entries(first).filter(([, at]) => new Date(at).getTime() >= since);
  const ok = started.filter(([pid, at]) => {
    const end = new Date(at).getTime() + 7 * DAY;
    const handed = new Set(events.filter(e => e.pid === pid && e.type === "handoff" && new Date(e.at).getTime() <= end).map(e => e.tid));
    return events.some(e => e.pid === pid && ["approved", "changes_requested"].includes(e.type) && handed.has(e.tid) && new Date(e.at).getTime() <= end);
  });
  const ready = started.filter(([, at]) => new Date(at).getTime() + 7 * DAY <= now);
  return { value: started.length ? Math.round((ok.length / started.length) * 100) : null, num: ok.length, den: started.length, waiting: started.length - ready.length };
}

/** Phễu hành vi theo NHÓM (đơn vị trả phí của ONTA). Bước 1 là số tài khoản đăng ký. */
export function funnel(events, { users = [], paidGroups = [] } = {}, now = Date.now(), days = 30) {
  const since = now - days * DAY;
  const win = events.filter(e => inRange(e.at, since, now));
  const pidsBy = (...types) => new Set(win.filter(e => types.includes(e.type)).map(e => e.pid));
  const created = pidsBy("group_created", "member_joined", "task_assigned", "active");
  const joined = pidsBy("member_joined");
  const assigned = pidsBy("task_assigned");
  const opened = pidsBy("task_opened");
  const handed = pidsBy("handoff");
  const reviewed = pidsBy("approved", "changes_requested");
  const firstAt = {};
  events.forEach(e => { if (!firstAt[e.pid] || e.at < firstAt[e.pid]) firstAt[e.pid] = e.at; });
  const back = new Set([...reviewed].filter(pid => events.some(e => e.pid === pid && new Date(e.at).getTime() > new Date(firstAt[pid]).getTime() + 7 * DAY)));
  paidGroups.forEach(pid => { if (reviewed.has(pid)) back.add(pid); });
  const signups = users.filter(u => u.createdAt && new Date(u.createdAt).getTime() >= since).length;
  const steps = [
    ["Đăng ký tài khoản", signups, "tài khoản mới"],
    ["Tạo hoặc tham gia nhóm", created.size, "nhóm"],
    ["Có thành viên tham gia", joined.size, "nhóm"],
    ["Nhận hoặc giao nhiệm vụ", assigned.size, "nhóm"],
    ["Mở và thực hiện nhiệm vụ", opened.size, "nhóm"],
    ["Bàn giao kết quả", handed.size, "nhóm"],
    ["Duyệt hoặc yêu cầu sửa", reviewed.size, "nhóm"],
    ["Quay lại sau 7 ngày hoặc nâng cấp", back.size, "nhóm"]
  ].map(([label, n, unit], i, all) => ({ label, n, unit, rate: i > 1 && all[i - 1][1] ? Math.round((n / all[i - 1][1]) * 100) : null }));
  // Điểm nghẽn: bước (từ bước 3) giảm nhiều nhất so với bước trước
  const drops = steps.slice(3).map((s, i) => ({ s, drop: (steps[i + 2].n || 0) - s.n })).sort((a, b) => b.drop - a.drop);
  // Khoảng cách được giao → bàn giao (theo việc)
  const tAssigned = new Set(win.filter(e => e.type === "task_assigned").map(e => `${e.pid}/${e.tid}`));
  const tHanded = new Set(events.filter(e => e.type === "handoff").map(e => `${e.pid}/${e.tid}`));
  const gap = { assigned: tAssigned.size, handed: [...tAssigned].filter(k => tHanded.has(k)).length };
  return { steps, bottleneck: drops[0]?.drop > 0 ? drops[0].s.label : null, gap };
}

/** Hiệu quả sản phẩm: hoàn thành nhiệm vụ, Rescue được giải quyết, thời gian đến khi có hỗ trợ. */
export function productHealth(events, now = Date.now(), days = 30) {
  const since = now - days * DAY;
  const win = events.filter(e => inRange(e.at, since, now));
  const key = e => `${e.pid}/${e.tid}`;
  const assigned = new Set(win.filter(e => e.type === "task_assigned").map(key));
  const approved = new Set(events.filter(e => e.type === "approved").map(key));
  const opened = new Set(win.filter(e => e.type === "rescue_opened").map(key));
  const resolved = new Set(events.filter(e => e.type === "rescue_resolved").map(key));
  const firstOf = type => { const m = {}; events.filter(e => e.type === type).forEach(e => { const k = key(e); if (!m[k] || e.at < m[k]) m[k] = e.at; }); return m; };
  const o = firstOf("rescue_opened"), s = firstOf("rescue_supported");
  const hrs = [...opened].filter(k => s[k]).map(k => (new Date(s[k]) - new Date(o[k])) / 3600000).filter(h => h >= 0).sort((a, b) => a - b);
  const med = hrs.length ? (hrs.length % 2 ? hrs[(hrs.length - 1) / 2] : (hrs[hrs.length / 2 - 1] + hrs[hrs.length / 2]) / 2) : null;
  const handover = events.filter(e => e.type === "handover_accepted" && inRange(e.at, since, now)).length;
  return {
    completion: { value: assigned.size ? Math.round(([...assigned].filter(k => approved.has(k)).length / assigned.size) * 100) : null, num: [...assigned].filter(k => approved.has(k)).length, den: assigned.size },
    rescue: { value: opened.size ? Math.round(([...opened].filter(k => resolved.has(k)).length / opened.size) * 100) : null, num: [...opened].filter(k => resolved.has(k)).length, den: opened.size },
    supportHours: med, handoverAccepted: handover
  };
}

/** Kinh doanh: nhóm theo gói, tỷ lệ trả phí, MRR dự kiến theo gói còn hiệu lực (chưa có thanh toán thật). */
export function business(groups = [], plans = {}, effectivePlan, prices = { plus: 39000, pro: Math.round(139000 / 4) }, today) {
  const eff = groups.map(g => ({ g, p: effectivePlan(plans[g.bid], today), raw: plans[g.bid] }));
  const plus = eff.filter(x => x.p.tier === "plus").length, pro = eff.filter(x => x.p.tier === "pro").length;
  const expired = eff.filter(x => x.raw && x.raw.tier && x.raw.tier !== "free" && x.p.tier === "free").length;
  return { total: groups.length, free: groups.length - plus - pro, plus, pro, paidRate: groups.length ? Math.round(((plus + pro) / groups.length) * 100) : null, mrr: plus * prices.plus + pro * prices.pro, expired };
}
