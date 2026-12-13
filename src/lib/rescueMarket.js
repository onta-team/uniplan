// Rescue Market (ONTA Workspace V4) – đấu thầu cứu tiến độ bằng quỹ nội bộ của nhóm.
// Luồng: nhắc 2 lần không phản hồi (hoặc thành viên báo cần điều phối) → nhóm trưởng xác minh nguyên nhân
// → mở thầu 50.000đ → tăng 60.000đ → 75.000đ (tối đa 3 vòng) → chọn người cứu → làm & nộp như việc bình thường
// → duyệt đạt → nhóm trưởng xác nhận đã chi thưởng (chuyển tiền ngoài ONTA).
// Không ai nhận sau 3 vòng: đóng phiên, giải phóng tiền, đề xuất phương án thay thế. Hàm thuần, không phụ thuộc trình duyệt.
// Dữ liệu: quỹ ở project.fund (chỉ nhóm trưởng ghi), phiên thầu ở task.rescue.market (thành viên ghi được để đăng ký).

export const REWARDS = [50000, 60000, 75000];
export const FAULT_PENALTY = 15; // chỉ trừ khi nhóm trưởng xác minh vi phạm cam kết
export const RESCUE_BONUS = 3;
export const BASE_REP = 80;

export const REASONS = [
  { id: "fault", label: "Vi phạm cam kết đã xác minh" },
  { id: "other", label: "Phụ thuộc hoặc khó khăn khách quan" },
  { id: "unknown", label: "Chưa xác định được nguyên nhân" }
];
export const ALTERNATIVES = ["Chia nhỏ phần việc", "Hoán đổi và giảm tải", "Giảm phạm vi không bắt buộc", "Xin gia hạn deadline"];

export const money = n => `${Math.round(n || 0).toLocaleString("vi-VN")}đ`;

// ---------------- Quỹ nhóm ----------------
const EMPTY_FUND = { deposit: 30000, paidIds: [], consent: false, holds: {}, logs: [], payouts: [] };
export const fundOf = project => ({ ...EMPTY_FUND, ...(project?.fund || {}) });
export const fundBalance = f => f.paidIds.length * f.deposit - f.payouts.reduce((s, p) => s + p.amount, 0);
export const fundHeld = f => Object.values(f.holds || {}).reduce((s, v) => s + v, 0);
export const fundAvailable = f => fundBalance(f) - fundHeld(f);
/** Quỹ chỉ hoạt động khi cả nhóm đã đóng và đồng thuận quy chế. */
export const fundActive = (f, memberIds) => f.consent && memberIds.length > 0 && memberIds.every(id => f.paidIds.includes(id));

/** Nhóm trưởng thiết lập quỹ. Không đổi được khi đang giữ tiền thưởng cho một phiên. */
export function setupFund(fund, { deposit, paidIds, consent }, by, now) {
  if (fundHeld(fund) > 0) throw new Error("Đang có phiên đấu thầu giữ tiền – chưa đổi quỹ được");
  if (!(deposit > 0)) throw new Error("Số tiền đóng phải lớn hơn 0");
  const next = { ...fund, deposit, paidIds: [...new Set(paidIds)], consent: Boolean(consent) };
  return { ...next, logs: [{ at: now, by, text: `Cập nhật quỹ: ${next.paidIds.length} người đã đóng ${money(deposit)}`, amount: 0 }, ...fund.logs].slice(0, 50) };
}

const withLog = (f, text, amount, now, by) => ({ ...f, logs: [{ at: now, by, text, amount }, ...f.logs].slice(0, 50) });

export function holdReward(fund, tid, amount, title, by, now) {
  const others = fundHeld(fund) - (fund.holds[tid] || 0);
  if (fundBalance(fund) - others < amount) throw new Error(`Quỹ không đủ ${money(amount)} – có thể dùng phương án cứu không tiền mặt`);
  return withLog({ ...fund, holds: { ...fund.holds, [tid]: amount } }, `Dành riêng ${money(amount)} cho "${title}"`, 0, now, by);
}
export function releaseReward(fund, tid, title, by, now) {
  if (!fund.holds[tid]) return fund;
  const holds = { ...fund.holds }; delete holds[tid];
  return withLog({ ...fund, holds }, `Giải phóng tiền giữ cho "${title}"`, 0, now, by);
}
/** Chi thưởng (sau khi đã duyệt đạt). faultOwner: người vi phạm đã xác minh – trừ phần đóng của họ trước. */
export function payReward(fund, tid, to, title, faultOwner, by, now) {
  const amount = fund.holds[tid];
  if (!amount) throw new Error("Không có khoản thưởng đang giữ cho việc này");
  const holds = { ...fund.holds }; delete holds[tid];
  return withLog({ ...fund, holds, payouts: [...fund.payouts, { tid, to, amount, faultOwner: faultOwner || "", at: now }] }, `Chi thưởng cứu "${title}"`, -amount, now, by);
}

/** Số dư phần đóng của từng người (khấu trừ theo quy chế, làm tròn đến đồng khi hiển thị). */
export function memberBalances(fund, memberIds) {
  const bal = Object.fromEntries(memberIds.map(id => [id, fund.paidIds.includes(id) ? fund.deposit : 0]));
  for (const p of fund.payouts) {
    let rest = p.amount;
    if (p.faultOwner && bal[p.faultOwner] > 0) { const take = Math.min(bal[p.faultOwner], rest); bal[p.faultOwner] -= take; rest -= take; }
    const payers = memberIds.filter(id => bal[id] > 0 && id !== p.faultOwner);
    payers.forEach(id => { bal[id] -= rest / payers.length; });
  }
  return bal;
}

// ---------------- Phiên đấu thầu ----------------
const ACTIVE = s => s && s !== "resolved";
const logOf = (task, by, now, text, state) => [...(task.rescue?.log || []), { by, at: now, state, text }];
export const marketOf = task => task.rescue?.market || null;
export const isOpen = task => marketOf(task)?.status === "open";

/** Số lần nhắc đã hết hạn mà chưa có phản hồi. */
export const unansweredNudges = (task, now = Date.now()) => (task.nudges || []).filter(n => n.replyBy && Date.parse(n.replyBy) < now).length;

/** Mở thầu được khi: thành viên đã báo cần điều phối, hoặc đã nhắc 2 lần không phản hồi. */
export function canOpenMarket(task, state, now = Date.now()) {
  if (marketOf(task) && ["open", "assigned"].includes(marketOf(task).status)) return false;
  if (["handover_wait", "verify_wait", "resolved"].includes(state)) return false;
  return state === "coord" || unansweredNudges(task, now) >= 2;
}

export function openMarket(task, reason, by, now, meta = {}) {
  if (!REASONS.some(r => r.id === reason)) throw new Error("Cần chọn nguyên nhân trước khi mở thầu");
  const prev = task.rescue && ACTIVE(task.rescue.state) ? task.rescue : { openedAt: now, caseNo: meta.caseNo || 0, before: meta.before || null };
  const market = { status: "open", round: 0, reward: REWARDS[0], bids: [], declines: [], reason, fault: reason === "fault", owner: task.assigneeId, openedAt: now, by };
  const text = `Mở đấu thầu: thưởng ${money(REWARDS[0])} (${REASONS.find(r => r.id === reason).label.toLowerCase()})`;
  return { rescue: { ...prev, state: "coord", market, respondedAt: prev.respondedAt || now, log: logOf(task, by, now, text, "coord") } };
}

export function placeBid(task, uid, now) {
  const m = marketOf(task);
  if (m?.status !== "open") throw new Error("Phiên đấu thầu đã đóng");
  if (uid === m.owner) throw new Error("Người phụ trách ban đầu không nhận thưởng cứu việc của chính mình");
  if (m.bids.some(b => b.uid === uid)) return null;
  const market = { ...m, bids: [...m.bids, { uid, at: now, round: m.round }], declines: m.declines.filter(d => d !== uid) };
  return { rescue: { ...task.rescue, market, log: logOf(task, uid, now, "Đăng ký nhận cứu tiến độ", task.rescue.state) } };
}
export function declineBid(task, uid) {
  const m = marketOf(task);
  if (m?.status !== "open" || m.declines.includes(uid)) return null;
  return { rescue: { ...task.rescue, market: { ...m, declines: [...m.declines, uid], bids: m.bids.filter(b => b.uid !== uid) } } };
}

/** Hết vòng không ai đăng ký: tăng thưởng; sau vòng cuối (hoặc quỹ không đủ) → đóng phiên. */
export function raiseReward(task, available, by, now) {
  const m = marketOf(task);
  if (m?.status !== "open") throw new Error("Phiên đấu thầu đã đóng");
  if (m.bids.length) throw new Error("Đã có người đăng ký – hãy chọn người nhận");
  const next = REWARDS[m.round + 1];
  if (!next || available + m.reward < next) {
    const market = { ...m, status: "closed", closedAt: now };
    return { rescue: { ...task.rescue, market, log: logOf(task, by, now, "Đóng phiên: không có người nhận", task.rescue.state) } };
  }
  const market = { ...m, round: m.round + 1, reward: next, declines: [] };
  return { rescue: { ...task.rescue, market, log: logOf(task, by, now, `Mở vòng ${m.round + 2} – ${money(next)}`, task.rescue.state) } };
}

/** Nhóm trưởng chọn người cứu: đổi người phụ trách (người đó đã tự đăng ký = đã đồng ý), giữ toàn bộ bài nộp và lịch sử. */
export function pickWinner(task, uid, by, now) {
  const m = marketOf(task);
  if (m?.status !== "open" || !m.bids.some(b => b.uid === uid)) throw new Error("Người này chưa đăng ký nhận");
  const h = task.rescue?.handover || {};
  const record = { id: `hv${now.replace(/\D/g, "").slice(-10)}`, from: task.assigneeId, to: uid, at: now, by, reason: h.reason || "Đấu thầu cứu tiến độ", done: h.done || "", draftUrl: h.draftUrl || "", missing: h.missing || "", note: `Nhận qua đấu thầu · ${money(m.reward)}` };
  return {
    assigneeId: uid,
    status: task.status === "todo" ? "todo" : "doing",
    handovers: [...(task.handovers || []), record],
    lastUpdateAt: now,
    rescue: { ...task.rescue, state: "fixing", proposal: null, acceptedAt: now, market: { ...m, status: "assigned", winner: uid, assignedAt: now }, log: logOf(task, by, now, "Chọn người cứu qua đấu thầu", "fixing") }
  };
}

/** Chờ chi thưởng: đã duyệt đạt, phiên có người thắng, chưa chi. */
export const awaitingPay = task => marketOf(task)?.status === "assigned" && task.rescue?.result === "verified";
export function markPaid(task, by, now) {
  if (!awaitingPay(task)) throw new Error("Chỉ chi thưởng sau khi kết quả được duyệt đạt");
  const m = marketOf(task);
  return { rescue: { ...task.rescue, market: { ...m, status: "paid", paidAt: now }, log: logOf(task, by, now, `Đã xác nhận chi thưởng ${money(m.reward)}`, task.rescue.state) } };
}

/** Nhãn trạng thái phiên để hiện trên bảng. */
export function marketLabel(task) {
  const m = marketOf(task);
  if (!m) return "";
  if (m.status === "open") return `Đang đấu thầu · vòng ${m.round + 1}/${REWARDS.length}`;
  if (m.status === "closed") return "Thiếu nguồn lực";
  if (m.status === "paid") return "Đã hoàn tất";
  if (awaitingPay(task)) return "Chờ thanh toán";
  return task.rescue?.state === "verify_wait" ? "Chờ nghiệm thu" : "Đang cứu tiến độ";
}

/** Uy tín (chỉ nhóm trưởng và chính chủ tài khoản xem): trừ khi vi phạm đã xác minh, cộng khi cứu thành công. */
export function reputation(tasks, uid) {
  let score = BASE_REP;
  for (const t of tasks) {
    const m = marketOf(t);
    if (!m || !["assigned", "paid"].includes(m.status)) continue;
    if (m.fault && m.owner === uid) score -= FAULT_PENALTY;
    if (m.winner === uid && t.rescue?.result === "verified") score += RESCUE_BONUS;
  }
  return Math.max(0, Math.min(100, score));
}
