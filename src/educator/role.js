// Tư cách người dùng chọn ở màn đăng nhập / đăng ký Education: "student" | "teacher".
// Chỉ để dẫn đúng đường; quyền giảng viên do hồ sơ educators/{uid} đã được admin duyệt quyết định (firestore.rules).
const PICK = "onta_auth_role", GOING = "onta_auth_going", FORM = "onta_edu_form", MODE = "onta_edu_mode_";
const get = (s, k) => { try { return s.getItem(k); } catch { return null; } };
const put = (s, k, v) => { try { if (v === null) s.removeItem(k); else s.setItem(k, v); } catch { /* trình duyệt chặn lưu trữ */ } };

export const lastPick = () => (get(localStorage, PICK) === "teacher" ? "teacher" : "student");
export const savePick = r => put(localStorage, PICK, r);

/** Nhớ lựa chọn cho lần vào app ngay sau khi bấm Đăng nhập / Tạo tài khoản. */
export const setGoing = r => put(sessionStorage, GOING, r);
export const goingTeacher = () => get(sessionStorage, GOING) === "teacher";
export const clearGoing = () => put(sessionStorage, GOING, null);

/** Hồ sơ điền ở màn đăng ký, gửi đi ngay khi tài khoản vừa tạo xong (đúng email đó). */
export const saveForm = f => put(sessionStorage, FORM, f ? JSON.stringify(f) : null);
export function takeForm(email) {
  try { const f = JSON.parse(get(sessionStorage, FORM) || "null"); put(sessionStorage, FORM, null); return f && f.email.trim().toLowerCase() === String(email || "").toLowerCase() ? f : null; } catch { return null; }
}

/** Giảng viên đang xem trang nào: mặc định trang giảng viên, có thể chuyển sang trang sinh viên. */
export const readMode = uid => (get(localStorage, MODE + uid) === "student" ? "student" : "teacher");
export const writeMode = (uid, m) => put(localStorage, MODE + uid, m);
