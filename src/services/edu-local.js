// ONTA Educator trong bản demo: cùng các hàm với backend-firebase.js, dữ liệu nằm trong localStorage.
import { classCode, progressOf } from "../lib/edu.js";
import { addDays, todayStr } from "../lib/date.js";
import { uid, nowIso } from "../lib/utils.js";
import { fileToBase64, base64ToBlob, idbPut, idbGet } from "../lib/fileStore.js";

const V4_DAY = "2026-12-10"; // ngày của bản demo V4 (khung giao diện sinh viên)
const NAMES = ["Minh Thư", "Minh Phương", "Ngọc Anh", "Thanh Đa", "Hoài My", "Công Định", "Gia Bảo", "Khánh Linh", "Quốc Huy", "Thảo Vy", "Nhật Nam", "Bảo Trân"];
const WORK = ["Xác định mục tiêu và phạm vi", "Khảo sát khách hàng", "Phân tích đối thủ", "Phân tích thị trường", "Xây dựng chiến lược", "Kế hoạch nội dung", "Dự toán ngân sách", "Bộ chỉ số đo lường", "Thiết kế báo cáo", "Chuẩn bị thuyết trình"];
const TEXT = "Nhóm đã tổng hợp dữ liệu từ phiếu khảo sát và nguồn công khai, nêu rõ phạm vi, cách chọn mẫu và giới hạn của dữ liệu.\n\nKết quả chính: khách hàng ưu tiên sự tiện lợi và phản hồi nhanh; nhóm đề xuất tập trung vào hai kênh có tỷ lệ tương tác cao nhất.";

/** Nhóm mẫu: done việc đã duyệt, late việc quá hạn, risk việc sắp đến hạn, còn lại đang làm. */
function sample(i, name, { total = 10, done = 0, late = 0, risk = 0, review = 0 }) {
  const members = Array.from({ length: 5 }, (_, k) => NAMES[(i * 3 + k) % NAMES.length]);
  const tasks = WORK.slice(0, total).map((t, k) => {
    const s = k < done ? ["done", -6 + (k % 4)] : k < done + late ? ["doing", -1 - (k % 3)] : k < done + late + risk ? ["doing", 1] : k < done + late + risk + review ? ["pending", 2] : ["todo", 4 + (k % 5)];
    return { name: t, owner: members[k % members.length], status: s[0], date: addDays(V4_DAY, s[1]), ...(s[0] === "done" ? { text: TEXT } : {}) };
  });
  return { name, leader: members[0], members, tasks };
}

export function buildEdu() {
  const T = todayStr(), at = (d, h = 9) => `${addDays(T, d)}T0${h}:15:00.000Z`, t1 = "u_hanh", tn = "Cô Thu Hạnh";
  const long = ["Long", "Bình", "An", "Chi", "Dũng", "Giang", "Hà", "Hùng", "Linh", "Minh"];
  const groups = {
    // Nhóm của tài khoản mẫu Long: số liệu được thay bằng dữ liệu thật trong khung V4 ngay khi Long / Bình mở ONTA
    "v4-1": { name: "Marketing TMĐT", leader: "Long", members: long, tasks: [["Xác định vấn đề nghiên cứu", 0, "done", -4], ["Khảo sát hành vi khách hàng", 3, "doing", -1], ["Phân tích đối thủ cạnh tranh", 1, "risk", -2], ["Phân tích thị trường", 2, "doing", 0], ["Xây dựng chiến lược marketing", 4, "todo", 1], ["Kế hoạch truyền thông", 5, "doing", 2], ["Phân tích ngân sách", 6, "todo", 2], ["Thiết kế báo cáo", 7, "todo", 3], ["Tổng hợp tài liệu", 8, "doing", 3], ["Chuẩn bị thuyết trình", 9, "todo", 4]].map(([name, o, status, d]) => ({ name, owner: long[o], status, date: addDays(V4_DAY, d) })) },
    "sg-2": sample(1, "Chiến lược Marketing", { done: 4, risk: 1, review: 1 }),
    "sg-3": sample(2, "Hành vi khách hàng", { done: 2, late: 2, risk: 1 }),
    "sg-4": sample(3, "Kế hoạch truyền thông", { done: 10 }),
    "sg-5": sample(4, "Nghiên cứu thị trường", { done: 7, review: 1 }),
    "sg-6": sample(5, "Phân tích đối thủ", { done: 6, review: 2 }),
    "sg-7": sample(6, "Chiến lược thương hiệu", { done: 5 }),
    "sb-1": sample(7, "Mô hình kinh doanh số", { total: 8, done: 5, review: 1 }),
    "sb-2": sample(8, "Trải nghiệm khách hàng số", { total: 8, done: 2, late: 1 }),
    "sb-3": sample(9, "Thanh toán điện tử", { total: 8 })
  };
  groups["sb-3"].tasks = [];
  const roster = n => Array.from({ length: n }, (_, i) => ({ id: `r${i + 1}`, name: `Nhóm ${String(i + 1).padStart(2, "0")}`, leader: "" }));
  const cls = (id, name, term, code, n) => ({ id, teacherId: t1, teacherName: tn, school: "Đại học Văn Lang", name, term, code, roster: roster(n), archived: false, createdAt: at(-30), updatedAt: at(-30) });
  const classes = { c_mkt: cls("c_mkt", "Marketing TMĐT", "HK1 2026–2027", "MKT8A2", 8), c_dig: cls("c_dig", "Kinh doanh số", "HK1 2026–2027", "BUS2N7", 4) };
  const link = (cid, pid, rid, status = "approved") => ({ status, code: classes[cid].code, rid, groupName: groups[pid].name, leaderName: groups[pid].leader, members: groups[pid].members.length, className: classes[cid].name, term: classes[cid].term, teacherName: tn, by: "", at: at(-20) });
  const links = {
    c_mkt: Object.fromEntries(["v4-1", "sg-2", "sg-3", "sg-4", "sg-5", "sg-6", "sg-7"].map((p, i) => [p, link("c_mkt", p, `r${i + 1}`)])),
    c_dig: { "sb-1": link("c_dig", "sb-1", "r1"), "sb-2": link("c_dig", "sb-2", "r2"), "sb-3": link("c_dig", "sb-3", "r3", "pending") }
  };
  const a1 = { id: "a1", state: "published", to: "all", title: "Báo cáo chiến lược Marketing", text: "Chọn một doanh nghiệp bán hàng trực tuyến và xây dựng chiến lược Marketing cho quý tới.\n\nBài cần có: phân tích thị trường, khách hàng mục tiêu, đối thủ, đề xuất chiến lược và cách đo lường.", due: addDays(T, 10), format: "Báo cáo nhóm", outputs: "Báo cáo Word 15–20 trang và slide trình bày 10 phút.", criteria: [{ name: "Phân tích thị trường và khách hàng", weight: 30, desc: "Có số liệu, có nguồn" }, { name: "Chiến lược đề xuất", weight: 40, desc: "Khả thi, khớp với phân tích" }, { name: "Trình bày và trích dẫn", weight: 30, desc: "Đúng chuẩn APA, không lỗi chính tả" }], milestones: [{ name: "Gửi dàn ý", date: addDays(T, -3) }, { name: "Gửi bản nháp đầy đủ", date: addDays(T, 5) }], resources: [{ name: "Hướng dẫn trích dẫn APA", url: "https://apastyle.apa.org/style-grammar-guidelines" }], rubricNote: "", rev: 1, createdAt: at(-15), publishedAt: at(-15), updatedAt: at(-15) };
  const a2 = { ...a1, id: "a2", title: "Kế hoạch chuyển đổi số cho cửa hàng nhỏ", text: "Khảo sát một cửa hàng nhỏ và đề xuất lộ trình chuyển đổi số trong 6 tháng.", due: addDays(T, 18), milestones: [], resources: [], createdAt: at(-8), publishedAt: at(-8), updatedAt: at(-8) };
  const asItem = a => ({ id: `a_${a.id}`, kind: "assign", aid: a.id, title: a.title, text: a.text, due: a.due, format: a.format, outputs: a.outputs, criteria: a.criteria, milestones: a.milestones, resources: a.resources, rubricNote: "", rev: 1, at: a.publishedAt });
  const sub = (id, g, v, d, title, message, extra = {}) => ({ id, kind: "sub", aid: "a1", aTitle: a1.title, due: a1.due, title, message, url: "https://docs.google.com/document/", version: v, status: "received", by: "", byName: groups[g].leader, at: at(d), ...extra });
  const items = {};
  for (const [cid, a] of [["c_mkt", a1], ["c_dig", a2]]) for (const [pid, l] of Object.entries(links[cid])) if (l.status === "approved") items[`${cid}|${pid}`] = { [`a_${a.id}`]: asItem(a) };
  const add = (pid, ...list) => list.forEach(i => { items[`c_mkt|${pid}`][i.id] = i; });
  add("v4-1", sub("s1", "v4-1", 1, -2, "Chương 1 – Phân tích thị trường", "Nhờ cô xem giúp phần khách hàng mục tiêu đã hợp lý chưa ạ?", { status: "revision", part: "Phần khách hàng mục tiêu", feedback: "Hướng phân tích ổn. Nhóm bổ sung số liệu quy mô thị trường và ghi rõ nguồn, sau đó thu hẹp lại một nhóm khách hàng chính.", reviewAt: at(-1), reviewByName: tn }),
    { id: "n1", kind: "note", from: "teacher", by: t1, byName: tn, aid: "a1", target: "Dàn ý", text: "Phần đối thủ nên so sánh ít nhất ba doanh nghiệp theo cùng một bộ tiêu chí.", at: at(-4), replies: [] });
  add("sg-2", sub("s2", "sg-2", 1, -5, "Bản nháp chương 1–2", "Nhóm xin góp ý về cấu trúc bài ạ.", { status: "reviewed", feedback: "Cấu trúc rõ ràng. Tiếp tục phát triển phần đề xuất.", reviewAt: at(-4), reviewByName: tn }), sub("s3", "sg-2", 2, -1, "Bản nháp chương 3 – Chiến lược", "Phần ngân sách nhóm còn phân vân, nhờ cô xem giúp."));
  add("sg-5", sub("s4", "sg-5", 1, -1, "Bản nháp đầy đủ", "Nhờ cô góp ý tổng thể trước khi nhóm hoàn thiện."));
  add("sg-3", { id: "n2", kind: "note", from: "group", by: "", byName: groups["sg-3"].leader, aid: "a1", target: "Phần khảo sát", text: "Nhóm mới thu được 40 phiếu, như vậy đã đủ để phân tích chưa ạ?", at: at(-1), replies: [] });
  const codes = Object.fromEntries(Object.values(classes).map(c => [c.code, c.id]));
  return { v: 1, today: V4_DAY, educators: { [t1]: { name: tn, school: "Đại học Văn Lang", dept: "Khoa Thương mại", email: "thuhanh@onta.demo", emailVerified: true, status: "approved", at: at(-40) } }, classes, codes, links, assigns: { c_mkt: { a1 }, c_dig: { a2 } }, items, mine: { "v4-1": { c_mkt: 1 } }, groups };
}

/** Gắn các hàm Educator vào backend demo. h: { db(), persist, subscribe, clone, delay } */
export function eduLocal(h) {
  const E = () => { const d = h.db(); if (d.edu?.v !== 1) d.edu = buildEdu(); return d.edu; };
  const vals = o => h.clone(Object.values(o || {})), w = (f, cb) => h.subscribe(f, cb), done = () => { h.persist(); return h.delay(); };
  const box = (cid, pid) => (E().items[`${cid}|${pid}`] ||= {});
  return {
    watchEducator: (id, cb) => w(() => h.clone(E().educators[id] || null), cb),
    async requestEducator(user, d) { E().educators[user.id] = { name: d.name, school: d.school, dept: d.dept || "", email: user.email, emailVerified: false, status: "pending", at: nowIso() }; await done(); },
    adminWatchEducators: cb => w(() => Object.entries(h.clone(E().educators)).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.at.localeCompare(a.at)), cb),
    async adminSetEducator(admin, id, status, reason = "") { Object.assign(E().educators[id], { status, reason, reviewedBy: admin.id, reviewedAt: nowIso() }); await done(); },
    eduWatchClasses: (id, cb) => w(() => vals(E().classes).filter(c => c.teacherId === id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)), cb),
    async eduCreateClass(user, d) {
      const e = E(); if (e.educators[user.id]?.status !== "approved") throw new Error("Tài khoản giảng viên chưa được xác minh.");
      let code; do { code = classCode(); } while (e.codes[code]);
      const id = uid("c"); e.codes[code] = id;
      e.classes[id] = { id, teacherId: user.id, teacherName: d.teacherName, school: d.school || "", name: d.name, term: d.term || "", code, roster: [], archived: false, createdAt: nowIso(), updatedAt: nowIso() };
      await done(); return id;
    },
    async eduUpdateClass(cls, patch) { Object.assign(E().classes[cls.id], h.clone(patch), { updatedAt: nowIso() }); await done(); },
    eduWatchLinks: (cid, cb) => w(() => Object.entries(h.clone(E().links[cid] || {})).map(([pid, l]) => ({ pid, ...l })), cb),
    async eduPatchLink(cid, pid, patch) { Object.assign(E().links[cid][pid], patch); await done(); },
    async eduDeleteLink(cid, pid) { delete E().links[cid]?.[pid]; await done(); },
    eduWatchAssigns: (cid, cb) => w(() => vals(E().assigns[cid]).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), cb),
    async eduSaveAssign(cid, id, data) { const k = id || uid("a"), m = (E().assigns[cid] ||= {}); m[k] = { ...(m[k] || {}), ...h.clone(data), id: k }; await done(); return k; },
    async eduDeleteAssign(cid, id) { delete E().assigns[cid]?.[id]; await done(); },
    eduWatchItems: (cid, pid, cb) => w(() => (E().links[cid]?.[pid]?.status === "approved" ? vals(box(cid, pid)) : []), cb),
    async eduPutItem(cid, pid, id, data) { const k = id || uid("i"); box(cid, pid)[k] = { ...h.clone(data), id: k }; await done(); return k; },
    async eduPatchItem(cid, pid, id, patch) { Object.assign(box(cid, pid)[id], h.clone(patch)); await done(); },
    async eduReply(cid, pid, id, reply, patch = {}) { const n = box(cid, pid)[id]; n.replies = [...(n.replies || []), h.clone(reply)]; Object.assign(n, patch); await done(); },
    async eduDeleteItem(cid, pid, id) { delete box(cid, pid)[id]; await done(); },
    // Bản demo: file giữ trong IndexedDB của trình duyệt
    async eduUploadFile(cid, pid, file, by) { const id = uid("f"), info = { name: file.name || "bai-lam", type: file.type || "application/octet-stream", size: file.size }; await idbPut(`edu/${cid}/${pid}/${id}`, { ...info, by, data: await fileToBase64(file) }); return { id, ...info }; },
    async eduDownloadFile(cid, pid, id) { const f = await idbGet(`edu/${cid}/${pid}/${id}`); if (!f) throw new Error("File không còn trên trình duyệt này. Bản demo chỉ giữ file ở máy đã gửi."); return { name: f.name, blob: base64ToBlob(f.data, f.type) }; },
    async eduProgress(list) { const e = E(); return Object.fromEntries(list.filter(x => e.groups[x.pid]).map(x => { const g = e.groups[x.pid]; return [x.pid, progressOf({ ...h.clone(g), today: e.today, at: g.at || nowIso() })]; })); },
    async eduNotify() { return { ok: false, demo: true }; },
    /** Khung V4 của bản demo gửi sang: nhóm, việc, thành viên hiện có */
    eduDemoGroups(today, groups) {
      const e = E(), next = {}; for (const g of groups) next[g.pid] = { name: g.name, leader: g.leader, members: g.members, tasks: g.tasks, at: "" };
      const cut = o => JSON.stringify(o), old = Object.fromEntries(Object.keys(next).map(k => [k, e.groups[k] && { ...e.groups[k], at: "" }]));
      if (cut(old) === cut(next) && e.today === today) return;
      for (const k of Object.keys(next)) next[k].at = nowIso();
      Object.assign(e.groups, next); e.today = today; h.persist();
    },
    async eduFindClass(code) { const c = E().classes[E().codes[String(code).trim().toUpperCase()]]; await h.delay(); return c ? { cid: c.id, code: c.code, name: c.name, term: c.term, teacherName: c.teacherName, archived: c.archived, slots: c.roster.map(r => ({ id: r.id, name: r.name })) } : null; },
    async eduRequestLink(found, project, user, rid = "") {
      const e = E(); if (e.links[found.cid]?.[project.id]) throw new Error("Nhóm đã gửi yêu cầu vào lớp này.");
      (e.links[found.cid] ||= {})[project.id] = { status: "pending", code: found.code, rid, groupName: project.name, leaderName: user.name, members: (project.memberIds || []).length, className: found.name, term: found.term, teacherName: found.teacherName, by: user.id, at: nowIso() };
      (e.mine[project.id] ||= {})[found.cid] = 1; await done();
    },
    async eduLeaveClass(cid, pid) { const e = E(); delete e.links[cid]?.[pid]; delete e.mine[pid]?.[cid]; await done(); },
    eduWatchMyLinks: (pid, cb) => w(() => Object.keys(E().mine[pid] || {}).filter(cid => E().links[cid]?.[pid]).map(cid => ({ cid, pid, ...h.clone(E().links[cid][pid]) })), cb)
  };
}
