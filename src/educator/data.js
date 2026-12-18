// Dữ liệu trang giảng viên: lớp → nhóm đã liên kết → đề bài, bài gửi, trao đổi, tiến độ.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { assignForGroup, classGroups, receives, reviewRows, waitingFor } from "../lib/edu.js";
import { nowIso } from "../lib/utils.js";
import { saveBlob } from "../lib/fileStore.js";

/** Theo dõi nhiều bản ghi cùng lúc; tự thêm / bỏ khi danh sách khoá đổi. */
function useMany(keys, watch) {
  const [map, setMap] = useState({});
  const subs = useRef({}), key = [...keys].sort().join(",");
  useEffect(() => {
    const ids = new Set(key ? key.split(",") : []);
    for (const id of ids) if (!subs.current[id]) subs.current[id] = watch(id, v => setMap(m => ({ ...m, [id]: v }))) || (() => {});
    for (const id of Object.keys(subs.current)) if (!ids.has(id)) { subs.current[id](); delete subs.current[id]; setMap(m => { const n = { ...m }; delete n[id]; return n; }); }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { Object.values(subs.current).forEach(f => f()); subs.current = {}; }, []);
  return map;
}

export function useEducatorData() {
  const { backend, user, educator, notify } = useApp();
  const [classes, setClasses] = useState(null), [progress, setProgress] = useState({}), [progressErr, setProgressErr] = useState("");
  useEffect(() => backend.eduWatchClasses(user.id, setClasses, () => setClasses([])), [backend, user.id]);
  const ids = (classes || []).map(c => c.id), none = () => {};
  const links = useMany(ids, (cid, cb) => backend.eduWatchLinks(cid, cb, none));
  const assigns = useMany(ids, (cid, cb) => backend.eduWatchAssigns(cid, cb, none));
  const pairs = ids.flatMap(cid => (links[cid] || []).filter(l => l.status === "approved").map(l => `${cid}|${l.pid}`));
  const items = useMany(pairs, (k, cb) => { const [cid, pid] = k.split("|"); return backend.eduWatchItems(cid, pid, cb, none); });

  // Tiến độ do máy chủ đọc: lấy ngay khi có nhóm mới, sau đó 2 phút một lần và mỗi khi quay lại trang
  const pairKey = pairs.join(",");
  const refresh = useCallback(async () => {
    const list = pairKey ? pairKey.split(",").map(k => { const [cid, pid] = k.split("|"); return { cid, pid }; }) : [];
    try { const d = await backend.eduProgress(list); setProgress(d); setProgressErr(""); } catch (e) { setProgressErr(e.message || "Chưa lấy được tiến độ."); }
  }, [backend, pairKey]);
  useEffect(() => {
    refresh();
    const t = setInterval(() => { if (!document.hidden) refresh(); }, backend.mode === "demo" ? 4000 : 120000), on = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", on);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", on); };
  }, [refresh, backend]);

  const list = useMemo(() => (classes || []).map(cls => {
    const ls = links[cls.id] || [], groups = classGroups(cls, ls, progress), as = assigns[cls.id] || [];
    const byPid = Object.fromEntries(ls.map(l => [l.pid, items[`${cls.id}|${l.pid}`] || []]));
    const notes = groups.filter(g => g.linked).flatMap(g => (byPid[g.pid] || []).filter(i => i.kind === "note").map(n => ({ ...n, cls, g }))).sort((a, b) => String((b.replies || []).at(-1)?.at || b.at).localeCompare(String((a.replies || []).at(-1)?.at || a.at)));
    return { cls, links: ls, pending: ls.filter(l => l.status === "pending"), groups, assigns: as, items: byPid, review: reviewRows(cls, groups, as, byPid), notes };
  }), [classes, links, assigns, items, progress]);

  const go = async (fn, ok) => { try { const r = await fn(); if (ok) notify(ok, "success"); return r ?? true; } catch (e) { notify(e?.message || "Chưa lưu được. Hãy thử lại.", "error"); return false; } };
  const tell = (cid, pid, kind) => backend.eduNotify(cid, pid, kind);
  const acts = {
    download: (cid, pid, f) => go(async () => { const r = await backend.eduDownloadFile(cid, pid, f.id); saveBlob(r.blob, r.name); }),
    createClass: d => go(() => backend.eduCreateClass(user, { ...d, teacherName: educator.name, school: educator.school })),
    updateClass: (cls, patch, ok) => go(() => backend.eduUpdateClass(cls, patch), ok),
    approve: (x, link, rid) => go(async () => {
      const cid = x.cls.id, next = { ...link, rid };
      await backend.eduPatchLink(cid, link.pid, { status: "approved", rid, approvedAt: nowIso() });
      // Nhóm vào sau vẫn nhận được các đề đã giao cho lớp
      await Promise.all(x.assigns.filter(a => receives(a, next)).map(a => backend.eduPutItem(cid, link.pid, `a_${a.id}`, assignForGroup(a))));
      tell(cid, link.pid, "linked");
    }, "Đã nhận nhóm vào lớp."),
    setSlot: (x, link, rid) => go(() => backend.eduPatchLink(x.cls.id, link.pid, { rid }), "Đã đổi tên nhóm trong lớp."),
    unlink: (cid, pid, ok) => go(() => backend.eduDeleteLink(cid, pid), ok),
    saveAssign: (x, id, value, publish) => go(async () => {
      const old = x.assigns.find(a => a.id === id), now = nowIso(), cid = x.cls.id;
      const data = { ...value, state: publish ? "published" : "draft", rev: (old?.rev || 0) + (publish ? 1 : 0), createdAt: old?.createdAt || now, updatedAt: now, ...(publish ? { publishedAt: old?.publishedAt || now } : {}) };
      const aid = await backend.eduSaveAssign(cid, id, data);
      if (publish) await Promise.all(x.links.filter(l => l.status === "approved").map(async l => {
        if (receives(data, l)) { await backend.eduPutItem(cid, l.pid, `a_${aid}`, assignForGroup({ ...data, id: aid })); tell(cid, l.pid, "assign"); }
        else if ((x.items[l.pid] || []).some(i => i.id === `a_${aid}`)) await backend.eduDeleteItem(cid, l.pid, `a_${aid}`);
      }));
      return aid;
    }, publish ? "Đã gửi đề cho nhóm." : "Đã lưu nháp."),
    recall: (x, a) => go(async () => {
      await backend.eduSaveAssign(x.cls.id, a.id, { state: "draft", updatedAt: nowIso() });
      await Promise.all(x.links.filter(l => (x.items[l.pid] || []).some(i => i.id === `a_${a.id}`)).map(l => backend.eduDeleteItem(x.cls.id, l.pid, `a_${a.id}`)));
    }, "Đã thu hồi đề về bản nháp."),
    removeAssign: (x, a) => go(() => backend.eduDeleteAssign(x.cls.id, a.id), "Đã xoá bản nháp."),
    note: (cid, pid, d) => go(async () => { await backend.eduPutItem(cid, pid, "", { kind: "note", from: "teacher", by: user.id, byName: educator.name, aid: d.aid || "", target: d.target || "", text: d.text, at: nowIso(), replies: [] }); tell(cid, pid, "note"); }, "Đã gửi góp ý cho nhóm."),
    reply: (n, text) => go(async () => { await backend.eduReply(n.cls.id, n.g.pid, n.id, { from: "teacher", by: user.id, byName: educator.name, text, at: nowIso() }, { closed: false }); tell(n.cls.id, n.g.pid, "note"); }, "Đã gửi trả lời."),
    close: n => go(() => backend.eduPatchItem(n.cls.id, n.g.pid, n.id, { closed: !n.closed }), n.closed ? "Đã mở lại trao đổi." : "Đã đóng trao đổi."),
    review: (r, status, d) => go(async () => { await backend.eduPatchItem(r.cls.id, r.g.pid, r.last.id, { status, part: d.part || "", feedback: d.feedback, reviewAt: nowIso(), reviewByName: educator.name }); tell(r.cls.id, r.g.pid, "review"); }, status === "revision" ? "Đã gửi yêu cầu chỉnh sửa." : "Đã gửi nhận xét.")
  };
  return { loading: classes === null, list, acts, refresh, progressErr, askCount: list.reduce((n, x) => n + x.notes.filter(m => waitingFor(m) === "teacher").length, 0) };
}
