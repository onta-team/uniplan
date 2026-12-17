// Gộp nội dung nhóm V4 khi nhiều người sửa cùng lúc (gộp 3 chiều: bản gốc chung, bản của mình, bản trên máy chủ).
// Dùng ở backend (trong transaction) và được onta-demo-v4.4/build.mjs --main chèn vào public/v4.html. Không import gì ở đây.
const v4Eq = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const v4Obj = x => x !== null && typeof x === "object" && !Array.isArray(x);

function v4Merge(b, l, t, key = "") {
  if (v4Eq(l, t) || v4Eq(l, b)) return t;
  if (v4Eq(t, b)) return l;
  if (Array.isArray(l) && Array.isArray(t)) return v4MergeList(Array.isArray(b) ? b : [], l, t, key);
  if (v4Obj(l) && v4Obj(t)) return v4MergeObj(v4Obj(b) ? b : {}, l, t);
  // Số dư quỹ: cộng dồn cả hai thay đổi; đồng hồ hồ sơ: lấy giờ mới nhất
  if (typeof l === "number" && typeof t === "number") {
    if (key === "balance") return l + t - (typeof b === "number" ? b : 0);
    if (key === "now") return Math.max(l, t);
  }
  return l; // cùng một ô bị sửa hai bên: người lưu sau được giữ
}

function v4MergeObj(b, l, t) {
  const out = {}, has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  for (const k of new Set([...Object.keys(t), ...Object.keys(l)])) {
    if (!has(l, k)) { if (!has(b, k) || !v4Eq(b[k], t[k])) out[k] = t[k]; continue; }
    if (!has(t, k)) { if (!has(b, k) || !v4Eq(b[k], l[k])) out[k] = l[k]; continue; }
    out[k] = v4Merge(b[k], l[k], t[k], k);
  }
  // Hai người sửa cùng một phần bài: giữ bản của người kia trong Lịch sử phiên bản, không mất chữ nào
  if (typeof l.html === "string" && typeof t.html === "string" && Array.isArray(out.versions) && !v4Eq(l.html, t.html) && !v4Eq(l.html, b.html) && !v4Eq(t.html, b.html) && t.html.trim() && !out.versions.some(v => v?.html === t.html))
    out.versions = [{ html: t.html, at: t.saved || "", author: t.author || "Bản sửa cùng lúc" }, ...out.versions];
  return out;
}

function v4MergeList(b, l, t, key) {
  const n = b.length, dup = (a, x) => a.some(y => v4Eq(x, y));
  // Nhiệm vụ: vị trí là mã của việc nên không đổi chỗ, chỉ nối thêm
  if (key === "extra" && l.length >= n && t.length >= n) {
    const tail = t.slice(n);
    return [...b.map((x, i) => v4Merge(x, l[i], t[i])), ...tail, ...l.slice(n).filter(x => !dup(tail, x))];
  }
  const ids = a => a.every(x => v4Obj(x) && x.id != null) && new Set(a.map(x => x.id)).size === a.length;
  if (ids(b) && ids(l) && ids(t)) {
    const B = new Map(b.map(x => [x.id, x])), L = new Map(l.map(x => [x.id, x])), T = new Map(t.map(x => [x.id, x]));
    let next = Math.max(0, ...[...l, ...t].map(x => (typeof x.id === "number" ? x.id : 0))) + 1;
    const front = [], mid = [], back = [], firstOld = l.findIndex(x => B.has(x.id));
    for (const x of t) {
      const mine = L.get(x.id), base = B.get(x.id);
      // Mã số do từng máy tự đánh: trùng mã nhưng là hai mục khác nhau thì giữ cả hai
      if (mine && !base && typeof x.id === "number" && !v4Eq(mine, x)) mid.push(x);
      else if (mine) mid.push(v4Merge(base, mine, x));
      else if (!base || !v4Eq(base, x)) mid.push(x);
    }
    l.forEach((x, i) => {
      const theirs = T.get(x.id), base = B.get(x.id);
      let add = null;
      if (theirs) { if (!base && typeof x.id === "number" && !v4Eq(theirs, x)) add = { ...x, id: next++ }; }
      else if (!base || !v4Eq(base, x)) add = x;
      if (add) (i < firstOld ? front : back).push(add);
    });
    return [...front, ...mid, ...back];
  }
  // Danh sách chỉ thêm ở đầu (nhật ký) hoặc chỉ nối ở cuối
  const ends = a => a.length >= n && v4Eq(a.slice(a.length - n), b), starts = a => a.length >= n && v4Eq(a.slice(0, n), b);
  if (n && ends(l) && ends(t)) { const h = t.slice(0, t.length - n); return [...l.slice(0, l.length - n).filter(x => !dup(h, x)), ...h, ...b]; }
  if (starts(l) && starts(t)) { const h = t.slice(n); return [...b, ...h, ...l.slice(n).filter(x => !dup(h, x))]; }
  if (l.length === n && t.length === n) return b.map((x, i) => v4Merge(x, l[i], t[i]));
  return [...t.filter(x => dup(l, x) || !dup(b, x)), ...l.filter(x => !dup(b, x) && !dup(t, x))];
}

/** Gộp cả nhóm. base / mine / theirs: { work, gm } là chuỗi JSON. Trả về { work, gm } dạng chuỗi JSON. */
export function mergeV4(base, mine, theirs) {
  const read = v => { try { return JSON.parse(v || "null"); } catch { return null; } };
  const one = k => {
    if (mine[k] === theirs[k] || mine[k] === base?.[k]) return theirs[k];
    if (theirs[k] === base?.[k]) return mine[k];
    const b = read(base?.[k]), l = read(mine[k]), t = read(theirs[k]);
    if (!l) return theirs[k];
    if (!t) return mine[k];
    if (k === "work") {
      // Hai người cùng giao việc mới: việc của mình xếp sau, dời phần bài đi theo đúng việc
      const n = b?.extra?.length || 0, added = (t.extra || []).slice(n), own = (l.extra || []).slice(n);
      const shift = added.filter(x => !own.some(y => v4Eq(x, y))).length;
      if (shift && own.length && own.every(x => !added.some(y => v4Eq(x, y)))) for (const s of l.sections || []) if (s.taskIndex >= n) { if (s.id === "task-" + s.taskIndex) s.id = "task-" + (s.taskIndex + shift); s.taskIndex += shift; }
    }
    return JSON.stringify(v4Merge(b, l, t));
  };
  return { work: one("work"), gm: one("gm") };
}

/** Mã bản lưu nằm trong trường dev: "<mã tab>:<số bản>" (bản cũ không có số → 0). */
export const v4Rev = dev => Number(String(dev || "").split(":")[1]) || 0;

/** Bản sẽ ghi lên máy chủ: cur = bản đang có (null nếu chưa có), data = { work, gm, dev, base }. */
export function v4Next(cur, data, nowMs) {
  const same = !cur || !data.base || (cur.work === data.base.work && cur.gm === data.base.gm);
  const m = same ? { work: data.work, gm: data.gm } : mergeV4(data.base, data, cur);
  return { ...m, rev: Math.max(v4Rev(cur?.dev) + 1, nowMs) };
}
