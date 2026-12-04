// F10 – Dữ liệu & tài liệu dùng chung theo chương/mục (gói Pro).
// Mỗi phần chỉ thấy số liệu / tài liệu gắn với nó (không đổ cả kho vào mọi phần). Chèn số liệu vào bài thì lưu
// mã + phiên bản đã dùng (draft.factUses) để khi nhóm đổi số liệu, ONTA biết chính xác phần nào cần xem lại.
// F10 không tự sửa bài: chỉ chỉ ra chỗ có thể bị ảnh hưởng; F09 đối chiếu lại.

const byCreated = (a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || ""));

/** Mã ổn định cho số liệu chung theo thứ tự tạo: D001, D002… */
export function factCodes(facts = []) {
  return Object.fromEntries([...facts].sort(byCreated).map((f, i) => [f.id, `D${String(i + 1).padStart(3, "0")}`]));
}

/** Phiên bản hiện tại = số lần đã chốt giá trị (lần tạo là phiên bản 1). */
export const factVersion = f => Math.max(1, (f?.history || []).length);

/** Số liệu của một phần: gắn trực tiếp hoặc phần này đã dùng; còn lại là “của nhóm”. */
export function factsForTask(facts = [], taskId = "", uses = {}) {
  const linked = facts.filter(f => (f.taskIds || []).includes(taskId) || uses?.[f.id]);
  const others = facts.filter(f => !linked.includes(f));
  return { linked, others };
}

/** Phần này dùng số liệu ở phiên bản nào: current | outdated | unused. */
export function factUseState(fact, uses = {}) {
  const u = uses?.[fact.id];
  if (!u) return { state: "unused" };
  const v = factVersion(fact);
  return u.v >= v ? { state: "current", v } : { state: "outdated", used: u.v, v, old: u.shown };
}

/** Ghi nhận một lần chèn số liệu vào bài: giữ mã, phiên bản, giá trị hiển thị. */
export const recordUse = (uses = {}, fact, at = new Date().toISOString()) => ({ ...uses, [fact.id]: { v: factVersion(fact), shown: String(fact.value ?? "").slice(0, 120), at } });

/** Tài liệu chung gắn với phần này (materials[].taskIds) và phần còn lại. */
export function materialsForTask(materials = [], taskId = "") {
  const mine = materials.filter(m => (m.taskIds || []).includes(taskId));
  return { mine, others: materials.filter(m => !mine.includes(m)) };
}

/** Gắn / bỏ gắn một tài liệu với một phần (trả về danh sách mới). */
export const toggleMaterial = (materials = [], materialId, taskId) => materials.map(m => (m.id !== materialId ? m : { ...m, taskIds: (m.taskIds || []).includes(taskId) ? m.taskIds.filter(x => x !== taskId) : [...(m.taskIds || []), taskId] }));

const hasValue = (text, v) => { const s = String(v ?? "").trim(); return s.length >= 2 && String(text || "").toLowerCase().includes(s.toLowerCase()); };

/**
 * Bài đang viết bị ảnh hưởng khi đổi một số liệu: phần đã chèn số liệu này (factUses) hoặc bài còn chứa giá trị cũ.
 * drafts: { [taskId]: draft }. Trả về [{ taskId, why }] – dùng cùng findImpacted của Kiểm soát thay đổi.
 */
export function draftImpact(fact, oldValue, drafts = {}) {
  return Object.entries(drafts).map(([taskId, d]) => {
    const why = [];
    if (d?.factUses?.[fact.id]) why.push(`đã chèn ${fact.name} (phiên bản ${d.factUses[fact.id].v})`);
    if (hasValue(d?.text, oldValue)) why.push("bài đang viết còn số cũ");
    return why.length ? { taskId, why } : null;
  }).filter(Boolean);
}
