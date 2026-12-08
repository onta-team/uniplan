// V4 – Rescue Market: cứu tiến độ bằng đấu thầu trong nhóm, quỹ nhóm ghi sổ và chuyển tỷ trọng đóng góp.
// Hàm thuần, không phụ thuộc trình duyệt. Dữ liệu thật lưu ở:
//   projects/{pid}/rescue/{taskId}  – hồ sơ cứu của một nhiệm vụ (một hồ sơ đang mở / nhiệm vụ)
//   projects/{pid}/fund/main        – quy chế quỹ + sổ thu chi (chỉ nhóm trưởng ghi)
//   projects/{pid}/meetings/{id}    – cuộc họp nhóm
// ONTA KHÔNG giữ tiền: quỹ chỉ là sổ ghi chép, nhóm tự chuyển tiền ngoài ONTA rồi nhóm trưởng xác nhận.
import { detectRisk } from "./rescueFlow.js";

export const REWARDS = [50000, 60000, 75000];
export const ROUNDS = REWARDS.length;
export const REPUTATION_BASE = 80;
export const FAULT_PENALTY = 15;
export const RESCUE_BONUS = 3;

/** Các bước trên thanh trạng thái (đúng thứ tự V4). */
export const STAGES = {
  risk: { label: "Có nguy cơ trễ", tone: "red", note: "Chưa có cập nhật theo mốc kiểm tra. Hệ thống phát hiện nguy cơ." },
  remind1: { label: "Đã nhắc lần 1", tone: "red", note: "Đã gửi yêu cầu cập nhật lần 1, đang chờ phản hồi." },
  remind2: { label: "Đã nhắc lần 2", tone: "red", note: "Hai lần chưa phản hồi. Xác minh nguyên nhân trước khi mở thầu." },
  bidding: { label: "Đang đấu thầu", tone: "warn", note: "Đã mở đấu thầu cho thành viên trong nhóm." },
  working: { label: "Đang cứu tiến độ", tone: "warn", note: "Đã có người cứu, đang thực hiện phần việc còn lại." },
  review: { label: "Chờ nghiệm thu", tone: "warn", note: "Kết quả đã nộp, chờ nhóm trưởng kiểm tra." },
  payout: { label: "Chờ thanh toán", tone: "", note: "Đã nghiệm thu, chờ nhóm xác nhận chi thưởng." },
  done: { label: "Đã hoàn tất", tone: "", note: "Nhiệm vụ đã được cứu thành công." },
  unstaffed: { label: "Thiếu nguồn lực", tone: "red", note: "Không còn phương án nhận việc khả thi. Cần điều phối lại." },
  closed: { label: "Đã đóng", tone: "gray", note: "Hồ sơ đã đóng, nhiệm vụ trở lại bình thường." }
};
export const OPEN_STAGES = ["bidding", "working", "review", "payout"];
export const HOLD_STAGES = ["bidding", "working", "review", "payout"];

export const CAUSES = [
  { id: "fault", label: "Vi phạm cam kết đã xác minh" },
  { id: "other", label: "Phụ thuộc hoặc khó khăn khách quan" },
  { id: "unknown", label: "Chưa xác định được nguyên nhân" }
];

export const ALTERNATIVES = ["Chia nhỏ phần việc", "Hoán đổi và giảm tải", "Giảm phạm vi không bắt buộc", "Xin gia hạn deadline"];

export const DEFAULT_OUTPUTS = t => {
  const out = String(t?.expectedOutput || "").split(/\n|;|•/).map(s => s.trim()).filter(Boolean).slice(0, 5);
  return out.length ? out : ["Hoàn thành phần việc còn lại", "Đối chiếu với yêu cầu đề bài", "Đính kèm nguồn / minh chứng"];
};

const isUrl = s => /^https?:\/\/\S+$/i.test(String(s || "").trim());

/** Số lần nhắc do luồng cứu gửi (task.nudges có rescue: true) và lần nhắc cuối. */
export function rescueNudges(task) {
  return (task?.nudges || []).filter(n => n.rescue);
}

/**
 * Bước hiện tại của một nhiệm vụ trong luồng cứu.
 * Chưa có hồ sơ: risk → remind1 → remind2 (tính từ nhiệm vụ + lời nhắc). Có hồ sơ: theo hồ sơ.
 * Trả null khi nhiệm vụ bình thường.
 */
export function stageOf(task, rcase, today) {
  if (rcase && rcase.stage && rcase.stage !== "closed") return rcase.stage;
  if (!task || task.status === "approved") return null;
  const n = rescueNudges(task).length;
  const risky = detectRisk(task, today);
  if (!risky && !n) return null;
  if (n >= 2) return "remind2";
  if (n === 1) return "remind1";
  return "risk";
}

/** Lời nhắc dùng chung định dạng task.nudges (để thành viên thấy trong Thông báo). */
export function makeRescueNudge(task, by, byName, now, replyHours = 24) {
  const n = rescueNudges(task).length + 1;
  return {
    id: `rn${Date.parse(now) || Date.now()}`, by, byName, at: now, rescue: true,
    replyBy: new Date((Date.parse(now) || Date.now()) + replyHours * 3600000).toISOString(),
    text: `Yêu cầu cập nhật lần ${n} – cứu tiến độ`
  };
}

const ev = (by, byName, now, text) => ({ at: now, by, byName, text });

/** Nhóm trưởng xác minh nguyên nhân và mở đấu thầu vòng 1. Trả hồ sơ mới hoặc { error }. */
export function openAuction(task, { cause, remaining = 60, hours = "", by, byName, now, no = 1, fund, cases = [] }) {
  if (!CAUSES.some(c => c.id === cause)) return { error: "Cần chọn nguyên nhân." };
  const avail = fundSummary(fund, cases).available;
  if (!fundActive(fund) || avail < REWARDS[0]) return { error: "Quỹ chưa đủ hoặc chưa kích hoạt. Có thể dùng phương án cứu không tiền mặt." };
  const rem = Math.max(5, Math.min(100, Math.round(Number(remaining) || 60)));
  return {
    taskId: task.id, no, title: task.title, from: task.assigneeId || "", cause, remaining: rem, hours: String(hours || "").slice(0, 40),
    stage: "bidding", round: 0, reward: REWARDS[0], bids: [], declines: [], receiver: "", receiverName: "",
    outputs: DEFAULT_OUTPUTS(task), checks: DEFAULT_OUTPUTS(task).map(() => false), proof: "", reviewNote: "",
    openedAt: now, by, events: [ev(by, byName, now, `Mở đấu thầu: thưởng ${money(REWARDS[0])}`)]
  };
}

/** Hết vòng không ai đăng ký: tăng thưởng (tối đa 3 vòng, không vượt quỹ khả dụng) hoặc đóng phiên. */
export function raiseRound(rc, { by, byName, now, fund, cases = [] }) {
  if (rc.stage !== "bidding" || (rc.bids || []).length) return null;
  const next = rc.round + 1;
  const avail = fundSummary(fund, cases).available + rc.reward; // phần đang giữ của chính phiên này được tính lại
  if (next >= ROUNDS || avail < REWARDS[next]) {
    return { ...rc, stage: "unstaffed", reward: 0, events: [...rc.events, ev(by, byName, now, "Đóng phiên: không có người nhận, giải phóng tiền thưởng")] };
  }
  return { ...rc, round: next, reward: REWARDS[next], declines: [], events: [...rc.events, ev(by, byName, now, `Mở vòng ${next + 1} – ${money(REWARDS[next])}`)] };
}

/** Thành viên đăng ký nhận (đã tự xác nhận đủ thời gian). Người phụ trách gốc và nhóm trưởng không đăng ký. */
export function placeBid(rc, { uid, name, now, capacity }) {
  if (rc.stage !== "bidding") return { error: "Phiên không còn mở đăng ký." };
  if (uid === rc.from) return { error: "Không nhận thưởng cứu nhiệm vụ của chính mình." };
  if (!capacity) return { error: "Bạn cần xác nhận đủ thời gian thực hiện." };
  if ((rc.bids || []).some(b => b.uid === uid)) return { error: "Bạn đã đăng ký rồi." };
  return { ...rc, bids: [...(rc.bids || []), { uid, name, at: now }], declines: (rc.declines || []).filter(x => x !== uid), events: [...rc.events, ev(uid, name, now, `${name} đăng ký nhận cứu tiến độ`)] };
}

export function declineBid(rc, { uid, name, now }) {
  if (rc.stage !== "bidding" || (rc.declines || []).includes(uid)) return null;
  return { ...rc, declines: [...(rc.declines || []), uid], bids: (rc.bids || []).filter(b => b.uid !== uid), events: [...rc.events, ev(uid, name, now, `${name} báo đang bận`)] };
}

export function pickReceiver(rc, { uid, by, byName, now }) {
  const b = (rc.bids || []).find(x => x.uid === uid);
  if (rc.stage !== "bidding" || !b) return null;
  return { ...rc, stage: "working", receiver: b.uid, receiverName: b.name, events: [...rc.events, ev(by, byName, now, `${b.name} đã được xác nhận bàn giao`)] };
}

export function submitResult(rc, { uid, name, now, checks, proof }) {
  if (rc.stage !== "working" || uid !== rc.receiver) return { error: "Chỉ người cứu mới nộp được." };
  if (!(checks || []).length || !checks.every(Boolean) || !isUrl(proof)) return { error: "Cần đủ đầu ra và đường dẫn minh chứng hợp lệ." };
  return { ...rc, stage: "review", checks, proof: String(proof).trim(), submittedAt: now, events: [...rc.events, ev(uid, name, now, `${name} đã nộp kết quả cứu tiến độ`)] };
}

export function reviewResult(rc, { pass, note, by, byName, now, weight }) {
  if (rc.stage !== "review") return { error: "Chưa có kết quả để nghiệm thu." };
  if (!pass) {
    if (!String(note || "").trim()) return { error: "Nhập lý do yêu cầu sửa." };
    return { ...rc, stage: "working", reviewNote: note.trim(), events: [...rc.events, ev(by, byName, now, `Yêu cầu chỉnh sửa: ${note.trim()}`)] };
  }
  const transfer = transferOf({ ...rc, transfer: null }, weight);
  return { ...rc, stage: "payout", reviewNote: String(note || "").trim(), approvedAt: now, transfer, events: [...rc.events, ev(by, byName, now, `Đã nghiệm thu, chuyển ${String(transfer).replace(".", ",")} điểm % đóng góp`)] };
}

export function confirmPaid(rc, { by, byName, now }) {
  if (rc.stage !== "payout") return null;
  return { ...rc, stage: "done", paid: rc.reward, paidAt: now, events: [...rc.events, ev(by, byName, now, `Đã xác nhận chi thưởng ${money(rc.reward)} cho ${rc.receiverName}`)] };
}

export function closeCase(rc, { by, byName, now, text = "Đóng hồ sơ" }) {
  return { ...rc, stage: "closed", closedAt: now, events: [...(rc.events || []), ev(by, byName, now, text)] };
}

// ---------- Quỹ nhóm ----------
export function fundActive(fund) {
  return Boolean(fund?.consent && fund.deposit > 0 && (fund.paidBy || []).length > 0);
}

/** Tổng quỹ, đang giữ thưởng, khả dụng. cases: danh sách hồ sơ cứu của nhóm. */
export function fundSummary(fund, cases = []) {
  const collected = (fund?.deposit || 0) * (fund?.paidBy || []).length;
  const spent = cases.filter(c => c.stage === "done").reduce((s, c) => s + (c.paid || 0), 0);
  const adj = (fund?.logs || []).filter(l => l.kind === "adjust").reduce((s, l) => s + (l.amount || 0), 0);
  const balance = collected + adj - spent;
  const hold = cases.filter(c => HOLD_STAGES.includes(c.stage)).reduce((s, c) => s + (c.reward || 0), 0);
  return { balance, hold, available: balance - hold, collected, spent };
}

/**
 * Số dư từng người: tiền mỗi người đã đóng trừ phần thưởng đã chi.
 * Thưởng của hồ sơ "vi phạm đã xác minh" trừ vào số dư người vi phạm trước, phần thiếu chia đều người còn lại;
 * hồ sơ khác chia đều mọi người đã đóng.
 */
export function memberBalances(fund, cases, memberIds) {
  const paid = new Set(fund?.paidBy || []);
  const bal = Object.fromEntries(memberIds.map(id => [id, paid.has(id) ? fund.deposit || 0 : null]));
  for (const c of cases.filter(x => x.stage === "done" && x.paid)) {
    const payers = memberIds.filter(id => paid.has(id));
    if (!payers.length) continue;
    let rest = c.paid;
    if (c.cause === "fault" && paid.has(c.from)) { const own = Math.min(bal[c.from], rest); bal[c.from] -= own; rest -= own; }
    const others = c.cause === "fault" ? payers.filter(id => id !== c.from) : payers;
    for (const id of others) bal[id] -= rest / others.length;
  }
  return bal;
}

// ---------- Đóng góp & uy tín ----------
/** Tỷ trọng gốc của một nhiệm vụ: task.weight nếu có, không thì chia đều 100% cho các nhiệm vụ không hoãn. */
export function taskWeights(tasks) {
  const list = tasks.filter(t => !t.deferred);
  const set = list.filter(t => Number(t.weight) > 0);
  const setSum = set.reduce((s, t) => s + Number(t.weight), 0);
  const rest = list.filter(t => !(Number(t.weight) > 0));
  const each = rest.length ? Math.max(0, 100 - setSum) / rest.length : 0;
  return Object.fromEntries(list.map(t => [t.id, Number(t.weight) > 0 ? Number(t.weight) : each]));
}

/** Điểm % chuyển cho người cứu = tỷ trọng nhiệm vụ × phần còn lại (đã lưu lúc nghiệm thu). */
export function transferOf(rc, weight) {
  if (rc.transfer != null) return rc.transfer;
  const w = weight ?? 10;
  return Math.round(w * (rc.remaining ?? 60)) / 100;
}

/**
 * Tỷ trọng mỗi thành viên (tổng 100%): nhiệm vụ tính cho người phụ trách gốc của hồ sơ cứu (rc.from) hoặc người phụ trách hiện tại;
 * hồ sơ đã nghiệm thu chuyển weight × remaining% từ người gốc sang người cứu.
 */
export function contributionShares(tasks, cases, memberIds) {
  const w = taskWeights(tasks);
  const share = Object.fromEntries(memberIds.map(id => [id, 0]));
  const byTask = Object.fromEntries(cases.filter(c => c.stage !== "closed").map(c => [c.taskId, c]));
  for (const t of tasks.filter(x => !x.deferred)) {
    const rc = byTask[t.id];
    const owner = rc?.from || t.assigneeId;
    if (owner === "all") { for (const id of memberIds) share[id] += w[t.id] / memberIds.length; continue; } // việc cả nhóm: chia đều
    if (owner in share) share[owner] += w[t.id];
    else share[""] = (share[""] || 0) + w[t.id]; // chưa giao / người đã rời
    if (rc && ["payout", "done"].includes(rc.stage) && rc.receiver in share) {
      const move = Math.round(w[t.id] * (rc.remaining ?? 60)) / 100;
      if (owner in share) share[owner] -= move;
      share[rc.receiver] += move;
    }
  }
  return share;
}

/** Uy tín cá nhân: 80 gốc, −15 mỗi lần vi phạm đã xác minh (từ khi mở thầu), +3 mỗi lần cứu thành công. Giới hạn 0–100. */
export function reputationOf(uid, cases) {
  const faults = cases.filter(c => c.from === uid && c.cause === "fault" && c.stage !== "closed").length;
  const saves = cases.filter(c => c.receiver === uid && ["payout", "done"].includes(c.stage)).length;
  return Math.max(0, Math.min(100, REPUTATION_BASE - FAULT_PENALTY * faults + RESCUE_BONUS * saves));
}

export const money = n => `${Math.round(n || 0).toLocaleString("vi-VN")}đ`;
