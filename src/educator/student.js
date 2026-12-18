// Phía sinh viên: nối trang "Giảng viên" trong khung V4 với máy chủ.
import { useEffect, useRef, useState } from "react";
import { isCode, safeUrl, subsOf } from "../lib/edu.js";
import { nowIso } from "../lib/utils.js";
import { fileProblem, saveBlob } from "../lib/fileStore.js";

/** { pid: { links: [...], items: { cid: [...] } } } của các nhóm mình đang ở. */
export function useStudentEdu(backend, pids) {
  const [data, setData] = useState({}), subs = useRef({}), key = [...pids].sort().join(",");
  const patch = (pid, fn) => setData(d => ({ ...d, [pid]: fn(d[pid] || { links: [], items: {} }) }));
  useEffect(() => {
    if (!backend?.eduWatchMyLinks) return;
    const ids = new Set(key ? key.split(",") : []);
    for (const pid of ids) {
      if (subs.current[pid]) continue;
      const s = subs.current[pid] = { items: {} };
      s.off = backend.eduWatchMyLinks(pid, links => {
        patch(pid, x => ({ ...x, links }));
        const ok = new Set(links.filter(l => l.status === "approved").map(l => l.cid));
        for (const cid of Object.keys(s.items)) if (!ok.has(cid)) { s.items[cid](); delete s.items[cid]; patch(pid, x => { const items = { ...x.items }; delete items[cid]; return { ...x, items }; }); }
        for (const cid of ok) if (!s.items[cid]) s.items[cid] = backend.eduWatchItems(cid, pid, list => patch(pid, x => ({ ...x, items: { ...x.items, [cid]: list } })), () => {});
      });
    }
    for (const pid of Object.keys(subs.current)) if (!ids.has(pid)) { stop(subs.current[pid]); delete subs.current[pid]; setData(d => { const n = { ...d }; delete n[pid]; return n; }); }
  }, [backend, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { Object.values(subs.current).forEach(stop); subs.current = {}; }, []);
  return data;
}
const stop = s => { s.off?.(); Object.values(s.items).forEach(f => f()); };

const DONE = { join: "Đã gửi yêu cầu. Chờ giảng viên nhận nhóm vào lớp.", leave: "Đã rời lớp.", sub: "Đã gửi bài cho giảng viên.", ask: "Đã gửi câu hỏi cho giảng viên.", reply: "Đã gửi trả lời." };

/** Một thao tác từ khung. project: { id, name, memberIds }, user: { id, name }. Trả về thứ gửi lại cho khung. */
export async function runStudentEdu(backend, m, { project, user, lead, data }) {
  if (m.op === "find") { try { return { eduFound: isCode(m.code) ? await backend.eduFindClass(m.code) : null }; } catch (e) { return { eduResult: { ok: false, op: "find", text: e?.message || "Chưa tìm được lớp. Hãy thử lại." } }; } }
  const { op, cid } = m, fail = text => ({ eduResult: { ok: false, op, text } });
  if (op === "dl") {
    if (!project) return fail("Bạn không ở trong nhóm này.");
    try { const r = await backend.eduDownloadFile(cid, project.id, String(m.id || "")); saveBlob(r.blob, r.name); return { eduResult: { ok: true, op, text: "Đang tải file xuống." } }; }
    catch (e) { return fail(e?.message || "Chưa tải được file. Hãy thử lại."); }
  }
  if (!project || !lead) return fail("Chỉ nhóm trưởng thực hiện được thao tác này.");
  const pid = project.id, by = user.id, byName = String(user.name || "").slice(0, 80), at = nowIso(), items = data?.items?.[cid] || [], str = (v, n) => String(v || "").trim().slice(0, n);
  try {
    if (op === "join") {
      const found = await backend.eduFindClass(m.code);
      if (!found || found.archived) return fail("Không tìm thấy lớp, hoặc lớp đã kết thúc.");
      if ((data?.links || []).some(l => l.cid === found.cid)) return fail("Nhóm đã gửi yêu cầu vào lớp này.");
      await backend.eduRequestLink(found, project, user, str(m.rid, 40)); backend.eduNotify(found.cid, pid, "link");
    } else if (op === "leave") await backend.eduLeaveClass(cid, pid);
    else if (op === "sub") {
      const a = items.find(i => i.kind === "assign" && i.aid === m.aid), file = typeof Blob !== "undefined" && m.file instanceof Blob ? m.file : null, url = file ? "" : safeUrl(m.url), title = str(m.title, 160);
      if (!a || !title || (!url && !file)) return fail("Chọn đề bài, đặt tên phần bài và chọn file bài làm.");
      if (file && fileProblem(file)) return fail(fileProblem(file));
      const f = file ? await backend.eduUploadFile(cid, pid, file, by) : null;
      await backend.eduPutItem(cid, pid, "", { kind: "sub", aid: a.aid, aTitle: a.title, due: a.due || "", title, url, ...(f ? { file: f } : {}), message: str(m.message, 2000), version: subsOf(items, a.aid).length + 1, status: "received", by, byName, at }); backend.eduNotify(cid, pid, "sub");
    } else if (op === "ask") {
      if (!str(m.text, 4000)) return fail("Nhập câu hỏi cho giảng viên.");
      await backend.eduPutItem(cid, pid, "", { kind: "note", from: "group", by, byName, aid: "", target: str(m.target, 160), text: str(m.text, 4000), at, replies: [] }); backend.eduNotify(cid, pid, "reply");
    } else if (op === "reply") {
      if (!str(m.text, 4000) || !items.some(i => i.id === m.id && i.kind === "note")) return fail("Không gửi được câu trả lời này.");
      await backend.eduReply(cid, pid, m.id, { from: "group", by, byName, text: str(m.text, 4000), at }); backend.eduNotify(cid, pid, "reply");
    } else return fail("Thao tác không hợp lệ.");
    return { eduResult: { ok: true, op, text: DONE[op] } };
  } catch (e) { return fail(e?.message || "Chưa lưu được. Hãy thử lại."); }
}
