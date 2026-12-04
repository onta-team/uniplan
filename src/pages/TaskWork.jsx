// Trang làm phần việc (Việc của tôi → một việc): #/viec/<nhóm>/<việc>
//  Plus cá nhân: Hiểu yêu cầu → Làm bài → Kiểm tra trước khi nộp → Nộp kết quả.
//  Nhóm Pro:     Hiểu yêu cầu → Làm bài → Đối chiếu với bài chung → Gửi để duyệt, có Bộ khung nhóm đã xác nhận.
//  Free:         Hiểu yêu cầu → Làm bài → Kiểm tra → Nộp kết quả; cột trái “Yêu cầu & đề mục”, cột phải “Thông tin nhiệm vụ”
//                (hạn nộp + checklist tự đánh dấu theo bài) – công cụ cơ bản, không có AI / nguồn thư viện / lịch sử phiên bản.
// Dàn ý (các mục 1.1, 1.2… nhóm trưởng giao) nằm ở cột trái của bàn làm bài, không chen vào trong bài.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card, Empty, Avatar } from "../components/ui.jsx";
import DocEditor, { cleanHtml } from "../components/DocEditor.jsx";
import TaskAssist, { Ic, ICON } from "../components/TaskAssist.jsx";
import AckBar from "../components/AckBar.jsx";
import { HandoffTimeline } from "../components/TaskDetail.jsx";
import { FileLink } from "../components/FileLink.jsx";
import { useGroupPlan } from "../spaces/shared.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { CheckInPanel, NudgeButton } from "../components/Rescue.jsx";
import { HandoverSheet } from "../components/RescueCenter.jsx";
import { canWithdraw, canCancelChanges } from "../lib/taskFlow.js";
import { canWorkOn, isDone, memberName, roleOf } from "../lib/task.js";
import { STATUS } from "../lib/constants.js";
import { daysUntil, formatDate, formatDateTime } from "../lib/date.js";
import { isValidUrl, normalizeUrl, uid } from "../lib/utils.js";
import { ACCEPT, fileProblem, sizeText } from "../lib/fileStore.js";
import { htmlOf, packDraft, textToHtml, MAX_HTML } from "../lib/richDoc.js";
import { answered } from "../lib/workDesk.js";
import { isFixTask } from "../lib/delivery.js";
import { FrameGate } from "../components/PlanFrame.jsx";
import { myFrame } from "../lib/planF08.js";
import { crossIssues, reviewState } from "../lib/crossF09.js";
import { STEPS, stepOf, outlineStatus, itemNo, headingHtml, startTip, crossCheck, readyList, mergeItems, ITEM_STATES, toolOf, contentAccess, understandGaps, handoffItems } from "../lib/taskWork.js";
import "./taskwork.css";

const hm = iso => (iso ? new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "");
const ago = iso => {
  if (!iso) return "chưa có";
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return `hôm nay ${hm(iso)}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `hôm qua ${hm(iso)}`;
  return formatDateTime(iso);
};
const VERSION_EVERY = 10 * 60 * 1000;
const ST_TONE = { todo: "idle", doing: "doing", help: "bad", changes: "bad", submitted: "info", approved: "ok" };

export default function TaskWork({ pid, tid }) {
  const { projects, tasksByProject, projectsLoaded } = useApp();
  const project = projects.find(p => p.id === pid);
  const task = (tasksByProject[pid] || []).find(t => t.id === tid);
  if (!project || !task) {
    return <Card><Empty action={<button className="btn btn-soft btn-small" onClick={() => navigate("/tasks")}>← Về Việc của tôi</button>}>{projectsLoaded && project ? "Không tìm thấy việc này – có thể việc đã bị xoá." : projectsLoaded ? "Không tìm thấy nhóm, hoặc bạn không còn là thành viên." : "Đang tải…"}</Empty></Card>;
  }
  return <TaskWorkBody key={task.id} project={project} task={task} tasks={tasksByProject[pid] || []} />;
}

function TaskWorkBody({ project, task, tasks }) {
  const { backend, user, actions, notify, openModal } = useApp();
  const plan = useGroupPlan("project", project.id);
  const tier = plan.tier === "pro" && !plan.personal ? "pro" : plan.tier === "free" ? "free" : "plus";
  const pro = tier === "pro";
  const free = tier === "free";
  const role = roleOf(project, user.id);
  const isLeader = role === "leader";
  const canWork = canWorkOn(project, task, user.id) && role !== "teacher";
  const locked = ["submitted", "approved"].includes(task.status);

  // ---------- Dữ liệu ----------
  const [draft, setDraft] = useState(undefined);
  // F08: nhóm Pro đã chốt bộ khung chung → người làm phải xác nhận (đúng phiên bản) trước khi viết bài
  const frame = pro ? project.frame : null;
  const frameMine = useMemo(() => myFrame(frame, task.id, tasks), [frame, task.id, tasks]);
  const frameGate = Boolean(frameMine && canWork && !locked && draft !== undefined && !(draft?.frameAck?.v === frame.v && draft.frameAck.state === "ok"));
  const canEdit = canWork && !locked && !frameGate;
  const [drafts, setDrafts] = useState({});
  const [facts, setFacts] = useState([]);
  const [docs, setDocs] = useState([]);
  const [comments, setComments] = useState([]);
  const [versions, setVersions] = useState([]);
  useEffect(() => backend.watchDraft(project.id, task.id, d => setDraft(d || null), () => setDraft(null)), [backend, project.id, task.id]);
  useEffect(() => (tier !== "free" ? backend.watchLibrary?.(project.id, l => setDocs(l.filter(d => !d.deletedAt)), () => setDocs([])) : undefined), [backend, project.id, tier]);
  useEffect(() => (pro ? backend.watchDrafts(project.id, setDrafts, () => setDrafts({})) : undefined), [backend, project.id, pro]);
  useEffect(() => (pro ? backend.watchFacts?.(project.id, setFacts, () => setFacts([])) : undefined), [backend, project.id, pro]);
  useEffect(() => (pro ? backend.watchDocComments?.(project.id, setComments) : undefined), [backend, project.id, pro]);
  useEffect(() => backend.watchDraftVersions?.(project.id, task.id, setVersions), [backend, project.id, task.id]);
  useEffect(() => { actions.markOpened?.(project, task); }, [task.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Trình soạn thảo: tự lưu như Bản làm bài chung ----------
  const editorRef = useRef(null);
  const [value, setValue] = useState({ html: "", k: 0 });
  const [html, setHtml] = useState("");
  const [saved, setSaved] = useState("");
  const [selText, setSelText] = useState("");
  const timer = useRef(null);
  const dirty = useRef(null);
  const loaded = useRef(false);
  const started = useRef(false);
  useEffect(() => {
    if (draft === undefined) return;
    const h = htmlOf(draft);
    if (!loaded.current) { loaded.current = true; setValue(v => ({ html: h, k: v.k + 1 })); setHtml(h); return; }
    // Người khác sửa (hoặc mình sửa ở Bản làm bài chung) khi mình không có thay đổi chưa lưu → cập nhật
    if (!dirty.current && h !== editorRef.current?.html()) { setValue(v => ({ html: h, k: v.k + 1 })); setHtml(h); }
  }, [draft]);
  const snapshot = async (h, label) => {
    const p = packDraft(h);
    try { await backend.addDraftVersion?.(project.id, { taskId: task.id, html: p.html, text: p.text, words: p.words, by: user.id, label }); } catch { /* lịch sử là phụ */ }
  };
  const flush = async () => {
    clearTimeout(timer.current);
    const h = dirty.current; dirty.current = null;
    if (h === null) return true;
    const clean = cleanHtml(h);
    if (clean.length > MAX_HTML) { setSaved("Bài quá nặng để lưu – bớt ảnh"); notify("Phần này quá nặng (nhiều ảnh lớn) – xoá bớt ảnh rồi thử lại.", "error"); return false; }
    const p = packDraft(clean);
    try {
      await backend.saveDraft(project.id, task.id, { ...p, by: draft?.by || user.id, updatedBy: user.id });
      setSaved(`Đã lưu lúc ${hm(new Date().toISOString())}`);
      const last = versions[0]?.at;
      if ((!last || Date.now() - new Date(last).getTime() > VERSION_EVERY) && p.words > 0) snapshot(clean, "Tự lưu");
      return true;
    } catch (e) { dirty.current = h; setSaved("Chưa lưu được – kiểm tra mạng"); notify(e?.message || "Không lưu được", "error"); return false; }
  };
  const change = h => {
    dirty.current = h;
    setHtml(h);
    setSaved("Đang lưu…");
    if (task.status === "todo" && !started.current && canWork) { started.current = true; actions.updateTask(project, task, { status: "doing" }, `bắt đầu viết "${task.title}"`, null).catch(() => { started.current = false; }); }
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 900);
  };
  useEffect(() => () => { clearTimeout(timer.current); if (dirty.current !== null) { const p = packDraft(cleanHtml(dirty.current)); backend.saveDraft(project.id, task.id, { ...p, updatedBy: user.id }).catch(() => {}); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const saveDraftPatch = async (patch, ok) => {
    try { await backend.saveDraft(project.id, task.id, { ...patch, updatedBy: user.id }); if (ok) notify(ok, "success"); return true; }
    catch (e) { notify(e?.message || "Không lưu được", "error"); return false; }
  };

  // ---------- Tính toán ----------
  const { text, words } = useMemo(() => packDraft(html), [html]);
  const official = task.outline || [];
  const outlineItems = official.length ? official : draft?.outline || [];
  const status = useMemo(() => outlineStatus(outlineItems, text), [outlineItems, text]);
  const sections = useMemo(() => {
    let order = [];
    try { order = JSON.parse(localStorage.getItem(`onta_studio_${project.id}`) || "[]"); } catch { /* bỏ qua */ }
    return tasks.filter(t => !t.deferred && !isFixTask(t)).sort((a, b) => { const ia = order.indexOf(a.id), ib = order.indexOf(b.id); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || (a.dueDate || "").localeCompare(b.dueDate || ""); });
  }, [tasks, project.id]);
  // Free: đề mục nằm dưới “2. Cấu trúc cần làm” nên đánh số 2.1, 2.2…
  const partNo = pro ? sections.findIndex(t => t.id === task.id) + 1 : free ? 2 : 0;
  const criteria = task.criteria || [];
  const personalReqs = draft?.questions || [];
  const allReqs = [...criteria, ...personalReqs];
  const sources = draft?.sources || [];
  const others = useMemo(() => (pro ? sections.filter(t => t.id !== task.id && drafts[t.id]?.text).map(t => ({ taskId: t.id, title: t.title, text: drafts[t.id].text, who: t.assigneeId && t.assigneeId !== "all" ? memberName(project, t.assigneeId) : "", updatedAt: drafts[t.id].updatedAt || "" })) : []), [pro, sections, drafts, task.id, project]);
  const cross = useMemo(() => (pro ? crossCheck({ text, taskId: task.id, facts, others }) : []), [pro, text, task.id, facts, others]);
  // F09: lệch số liệu, trùng nội dung, thiếu liên kết, lệch phạm vi, số liệu cũ – kèm quyết định đã lưu (gửi yêu cầu sửa / không phải lỗi)
  const issues = useMemo(() => (pro ? crossIssues({ me: { taskId: task.id, title: task.title, text }, others, facts, frame: project.frame }) : []), [pro, task.id, task.title, text, others, facts, project.frame]);
  const crossReview = draft?.crossReview || {};
  const issueState = useMemo(() => reviewState(issues, crossReview), [issues, crossReview]); // eslint-disable-line react-hooks/exhaustive-deps
  const onIssue = async (issue, action, note = "") => {
    if (action === "locate") { const ev = issue.evidence.find(e => e.mine); if (!ev || !editorRef.current?.findText(ev.shown || ev.snippet.slice(0, 40))) notify("Không tìm thấy đoạn này trong bài – có thể đã được sửa.", "info"); return; }
    if (action === "send") {
      const other = tasks.find(t => t.id === issue.otherTaskId);
      if (other) await actions.addTaskComment(project, other, `[Đối chiếu với “${task.title}”] ${issue.title}. ${issue.evidence.map(e => `${e.part}: ${e.shown || `“${e.snippet.slice(0, 80)}…”`}`).join(" · ")}. Nhờ kiểm tra và thống nhất.`).catch(() => {});
      await saveDraftPatch({ crossReview: { ...crossReview, [issue.key]: { state: "sent", title: issue.title, at: new Date().toISOString(), by: user.id } } }, other ? `Đã gửi yêu cầu kiểm tra cho “${other.title}”.` : "Đã ghi nhận.");
      return;
    }
    if (action === "dismiss") await saveDraftPatch({ crossReview: { ...crossReview, [issue.key]: { state: "dismissed", note: note.slice(0, 200), title: issue.title, at: new Date().toISOString(), by: user.id } } }, "Đã đánh dấu không phải lỗi.");
  };
  // F07: trạng thái từng đầu mục = tự nhận biết trong Bàn làm bài + người làm tự đánh dấu (khi làm trên Google Docs)
  const marks = draft?.itemState || {};
  const items = useMemo(() => mergeItems(status, marks), [status, marks]); // eslint-disable-line react-hooks/exhaustive-deps
  const docUrl = draft?.docUrl || "";
  const lastChangeReview = task.status === "changes" ? (task.reviews || []).filter(r => r.decision === "changes").slice(-1)[0] : null;
  const changes = lastChangeReview ? { comment: lastChangeReview.comment, fixed: Boolean(draft?.updatedAt && lastChangeReview.at && draft.updatedAt > lastChangeReview.at) } : null;
  const ready = readyList({ outline: status, items: items.length ? items : null, words, docUrl, sources: sources.length, criteria: allReqs, answeredOf: q => answered(q, text), cross: [...cross, ...issueState.open.map(i => ({ tone: "warn", title: i.title }))], pro, changes });
  const step = stepOf(task, { words: words || (docUrl ? 1 : 0), checkedOk: (words > 0 || Boolean(docUrl)) && ready.every(x => x.ok) });
  const access = contentAccess({ words, docUrl, contentFrom: draft?.contentFrom });
  const deps = (task.dependsOn || []).map(id => tasks.find(t => t.id === id)).filter(Boolean);
  const gaps = understandGaps({ task, outline: outlineItems, criteria, deps });
  const lastReview = (task.reviews || []).slice(-1)[0];
  const lastChange = task.status === "changes" ? (task.reviews || []).filter(r => r.decision === "changes").slice(-1)[0]?.comment : "";
  const tip = startTip({ task, outline: status, words, sources: sources.length, lastChange });
  const due = task.dueDate ? daysUntil(task.dueDate) : null;
  const owner = task.assigneeId === "all" ? "Cả nhóm" : task.assigneeId === user.id ? "Bạn" : task.assigneeId ? memberName(project, task.assigneeId) : "Chưa có người nhận";
  const steps = STEPS[tier];
  const range = status.length ? (status.length > 1 ? `Nội dung ${itemNo(partNo, 0)} – ${itemNo(partNo, status.length - 1)}` : `Nội dung ${itemNo(partNo, 0)}`) : "";

  // ---------- Bước quy trình: bấm để tới đúng chỗ ----------
  const reqRef = useRef(null), deskRef = useRef(null), progRef = useRef(null);
  const flash = el => { if (!el) return; el.scrollIntoView({ behavior: "smooth", block: "start" }); el.classList.add("tw-flash"); setTimeout(() => el.classList.remove("tw-flash"), 1300); };
  const goStep = i => {
    if (i === 0) flash(reqRef.current);
    else if (i === 1) { flash(deskRef.current); setTimeout(() => editorRef.current?.focus(), 350); }
    else if (i === 2) { const el = document.getElementById("ta-check"); if (el) flash(el); else flash(progRef.current); }
    else flash(progRef.current);
  };

  // ---------- Dàn ý (cột trái bàn làm bài) ----------
  const [editOutline, setEditOutline] = useState(null); // null | [{id,title,hint}]
  const [fq, setFq] = useState({ desc: !(task.outline || []).length, struct: true, check: true }); // Free: mở / gập các nhóm ở cột trái và cột phải
  const [propose, setPropose] = useState(null);
  // Free: đề mục do nhóm trưởng đặt (dàn ý cá nhân là công cụ Plus)
  const canEditOutline = official.length || free ? isLeader : (isLeader || canEdit);
  // Bộ khung chính thức (lưu vào việc, thành viên không tự đổi): đã có, hoặc nhóm trưởng đặt cho phần của người khác / nhóm Pro / Free.
  // Còn lại (Plus, người làm tự đặt) là dàn ý cá nhân trong bản nháp.
  const outlineIsOfficial = official.length > 0 || (isLeader && (!canWork || pro || free));
  // F07: người làm tự đánh dấu đầu mục (làm trên Google Docs vẫn theo dõi được); “Chờ đầu vào” không chặn các mục khác
  const [waitFor, setWaitFor] = useState(null); // { id, note }
  const setMark = async (id, state, note = "") => {
    const ok = await saveDraftPatch({ itemState: { ...marks, [id]: { state, note: note.trim().slice(0, 200), at: new Date().toISOString(), by: user.id } } });
    if (ok) setWaitFor(null);
  };
  const isUrl = v => /^https?:\/\//i.test(String(v || "").trim());
  const openItem = i => {
    const s = status[i];
    if (s.at >= 0) { editorRef.current?.focusHeading(s.at); return; }
    if (!canEdit) { notify("Mục này chưa có trong bài.", "info"); return; }
    const next = status.slice(i + 1).find(x => x.at >= 0);
    editorRef.current?.placeBlock(headingHtml(itemNo(partNo, i), s.title), next ? next.at : -1);
  };
  const insertMissing = () => {
    let n = 0;
    status.forEach((_, i) => {
      const now = outlineStatus(outlineItems, packDraft(editorRef.current?.html() || "").text);
      if (now[i].at >= 0) return;
      const next = now.slice(i + 1).find(x => x.at >= 0);
      editorRef.current?.placeBlock(headingHtml(itemNo(partNo, i), now[i].title), next ? next.at : -1);
      n++;
    });
    if (n) notify(`Đã thêm ${n} mục vào bài. Bấm vào từng mục ở cột trái để viết.`, "success");
  };
  const saveOutline = async list => {
    const clean = list.map(x => ({ id: x.id || uid("ol"), title: x.title.trim().slice(0, 160), hint: (x.hint || "").trim().slice(0, 400), output: (x.output || "").trim().slice(0, 200), input: (x.input || "").trim().slice(0, 400) })).filter(x => x.title);
    if (outlineIsOfficial) {
      try { await actions.updateTask(project, task, { outline: clean, outlineBy: user.id, outlineAt: new Date().toISOString() }, `xác nhận dàn ý cho "${task.title}"`, "Đã lưu bộ khung cho phần này"); setEditOutline(null); }
      catch { /* toast đã hiện */ }
    } else if (await saveDraftPatch({ outline: clean }, "Đã lưu dàn ý của bạn")) setEditOutline(null);
  };
  const sendProposal = async e => {
    e.preventDefault();
    if (!propose?.trim()) return;
    try { await actions.addTaskComment(project, task, `Đề xuất thêm mục vào bộ khung: “${propose.trim()}”`); setPropose(null); notify("Đã gửi đề xuất cho nhóm trưởng.", "success"); } catch { /* toast */ }
  };

  // ---------- Yêu cầu / checklist bắt buộc ----------
  const [editReq, setEditReq] = useState(null);
  const [newReq, setNewReq] = useState("");
  const saveCriteria = async () => {
    const list = editReq.split("\n").map(s => s.replace(/^[-•*\d.)\s]+/, "").trim()).filter(Boolean).slice(0, 15);
    try { await actions.updateTask(project, task, { criteria: list }, `cập nhật yêu cầu của "${task.title}"`, "Đã lưu yêu cầu bắt buộc"); setEditReq(null); } catch { /* toast */ }
  };
  const addMyReq = async e => { e.preventDefault(); const v = newReq.trim(); if (!v) return; if (await saveDraftPatch({ questions: [...personalReqs, v.slice(0, 200)] })) setNewReq(""); };

  // ---------- Nguồn ----------
  const [srcForm, setSrcForm] = useState(null);
  const saveSource = async s => {
    if (sources.some(x => (s.libraryDocId && x.libraryDocId === s.libraryDocId) || (s.url && x.url === s.url))) { notify("Nguồn này đã có trong bài", "info"); return; }
    if (await saveDraftPatch({ sources: [...sources, { id: uid("src"), title: s.title, origin: s.origin || "", url: s.url || "", excerpt: s.excerpt || "", ...(s.libraryDocId ? { libraryDocId: s.libraryDocId } : {}), ...(s.ai ? { ai: true } : {}), at: new Date().toISOString(), by: user.id }] }, `Đã lưu nguồn “${s.title}” – bấm vào nguồn để chèn trích dẫn.`)) setSrcForm(null);
  };
  const cite = (s, i) => {
    if (!canEdit) { if (s.url) window.open(s.url, "_blank", "noopener"); return; }
    if (editorRef.current?.insertHtml(`&nbsp;[${i + 1}]`)) notify(`Đã chèn trích dẫn [${i + 1}] – ${s.title}`, "success");
  };
  const dropSource = s => { if (window.confirm(`Bỏ nguồn “${s.title}”? Số trích dẫn [n] trong bài cần sửa lại theo thứ tự mới.`)) saveDraftPatch({ sources: sources.filter(x => x !== s) }); };

  // ---------- Thanh công cụ: Liên kết Docs · Tải file · Lưu nháp · Lịch sử ----------
  const [menu, setMenu] = useState("");
  const [docInput, setDocInput] = useState("");
  const [pending, setPending] = useState(null);
  const [preview, setPreview] = useState(null);
  const fileRef = useRef(null);
  const replaceAll = async (h, why) => {
    const cur = editorRef.current?.html() || "";
    if (packDraft(cur).words) await snapshot(cur, why);
    const clean = cleanHtml(h);
    setValue(v => ({ html: clean, k: v.k + 1 }));
    change(clean);
    await flush();
  };
  const readFile = async e => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setMenu("");
    try {
      let h = "";
      if (/\.docx$/i.test(f.name)) {
        const mammoth = (await import("mammoth")).default;
        h = (await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() })).value.replace(/<img[^>]+src="data:[^"]{400000,}"[^>]*>/g, "<p><i>[Ảnh quá lớn – chèn lại bằng nút Ảnh]</i></p>");
      } else if (/\.(html?|htm)$/i.test(f.name)) h = await f.text();
      else if (/\.(txt|md)$/i.test(f.name)) h = textToHtml(await f.text());
      else { notify("Chọn file Word (.docx), .txt, .md hoặc .html. File .doc cũ: mở bằng Word rồi lưu lại dạng .docx.", "error"); return; }
      h = cleanHtml(h);
      if (!packDraft(h).words) { notify("File không có nội dung chữ để nhập.", "error"); return; }
      if (words) setPending({ name: f.name, html: h });
      else { await replaceAll(h, "Trước khi nhập file"); await saveDraftPatch({ contentFrom: { kind: "file", name: f.name.slice(0, 120), at: new Date().toISOString() } }); notify(`Đã nhập “${f.name}”.`, "success"); }
    } catch (err) { notify(`Không đọc được file: ${err?.message || err}`, "error"); }
  };
  const applyImport = async how => {
    const p = pending; setPending(null);
    await replaceAll(how === "end" ? `${editorRef.current?.html() || ""}${p.html}` : p.html, "Trước khi nhập file");
    await saveDraftPatch({ contentFrom: { kind: "file", name: p.name.slice(0, 120), at: new Date().toISOString() } });
    notify(`Đã nhập “${p.name}” ${how === "end" ? "vào cuối bài" : "thay nội dung cũ"}. Bản cũ nằm trong Lịch sử phiên bản.`, "success");
  };
  const saveDocUrl = async e => {
    e.preventDefault();
    let u = docInput.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    if (!isValidUrl(u)) { notify("Link chưa đúng", "error"); return; }
    if (await saveDraftPatch({ docUrl: normalizeUrl(u) }, "Đã liên kết tài liệu – cả nhóm mở được từ phần này.")) { setDocInput(""); setMenu(""); }
  };
  const saveNow = async () => { if (dirty.current === null) { notify("Bài đã được lưu.", "success"); return; } if (await flush()) notify("Đã lưu bản nháp.", "success"); };

  // ---------- Nộp / gửi duyệt ----------
  const [evUrl, setEvUrl] = useState("");
  const [evFile, setEvFile] = useState(null);
  const [busy, setBusy] = useState("");
  const evPick = useRef(null);
  const pickFile = f => { if (!f) return; const why = fileProblem(f); if (why) { notify(why, "error"); return; } setEvFile(f); };
  const submit = async () => {
    if (frameGate) { notify("Xác nhận bộ khung chung trước khi nộp phần này.", "error"); return; }
    if (!canWork || locked) return;
    const hasUrl = evUrl.trim() && isValidUrl(evUrl);
    if (evUrl.trim() && !hasUrl) { notify("Link minh chứng chưa đúng – sửa hoặc xoá link.", "error"); flash(progRef.current); return; }
    if (!(await flush())) return;
    if (!words && !hasUrl && !evFile && !docUrl) { notify("Bài chưa có nội dung. Viết trong bàn làm bài, gắn link tài liệu đang làm, hoặc chọn file kết quả.", "error"); return; }
    if (words || docUrl) {
      const bad = ready.filter(x => !x.ok);
      if (bad.length && !window.confirm(`${free ? "Kiểm tra" : "Tự kiểm tra"} còn ${bad.length} mục chưa đạt:\n- ${bad.map(x => x.label).join("\n- ")}\n\nVẫn ${pro ? "gửi để duyệt" : "nộp kết quả"}?`)) { goStep(2); return; }
    }
    setBusy("submit");
    try {
      let file = null;
      if (evFile) { setBusy("Đang tải file…"); file = await backend.uploadFile(project.id, evFile, { by: user.id, taskId: task.id }, (i, n) => setBusy(`Đang tải file ${Math.round((i / n) * 100)}%`)); }
      setBusy("submit");
      let snap = null;
      if (words) {
        const p = packDraft(cleanHtml(editorRef.current?.html() || html));
        await snapshot(p.html, pro ? "Bản gửi duyệt" : "Bản nộp");
        snap = { text: p.text, words: p.words, at: new Date().toISOString() };
      }
      // F07: bàn giao từ chính nhiệm vụ – link tài liệu đã gắn dùng làm minh chứng nếu không dán link khác; lưu trạng thái từng đầu mục
      const url = hasUrl ? normalizeUrl(evUrl) : docUrl;
      const note = [words ? `${pro ? "Gửi duyệt" : "Nộp"} từ Bàn làm bài · ${words} từ · ${sources.length} nguồn` : docUrl ? `${pro ? "Gửi duyệt" : "Nộp"} bằng ${toolOf(docUrl)}` : "", items.length ? `${items.filter(x => x.final === "done").length}/${items.length} đầu mục xong` : ""].filter(Boolean).join(" · ");
      await actions.submitHandoff(project, task, { url, note, desk: Boolean(snap), file, snapshot: snap, items: items.length ? handoffItems(items) : null });
      setEvUrl(""); setEvFile(null);
    } catch { /* toast đã hiện */ } finally { setBusy(""); }
  };

  // ---------- Tiến độ & bàn giao ----------
  const [step2, setStep2] = useState("");
  const [msg, setMsg] = useState("");
  const [rv, setRv] = useState("");
  const [hist, setHist] = useState(false);
  const checklist = task.checklist || [];
  const canTick = canWork && !isDone(task);
  const setChecklist = list => actions.setChecklist(project, task, list);
  const addStep = e => { e.preventDefault(); const v = step2.trim(); if (!v) return; setChecklist([...checklist, { id: `k${Date.now()}`, text: v.slice(0, 160), done: false }]); setStep2(""); };
  const sendMsg = async e => { e.preventDefault(); const v = msg.trim(); if (!v) return; try { await actions.addTaskComment(project, task, v.slice(0, 1000)); setMsg(""); } catch { /* toast */ } };
  const review = async decision => {
    if (decision === "changes" && !rv.trim()) { notify("Ghi rõ cần sửa gì để thành viên biết.", "error"); return; }
    try { await actions.reviewTask(project, task, decision, rv.trim()); setRv(""); } catch { /* toast */ }
  };
  const lastHandoff = (task.handoffs || []).slice(-1)[0];
  // Gặp khó khăn / Cập nhật tiến độ / Thao tác của nhóm trưởng: ngay trên trang (không còn bảng chi tiết việc)
  const { query } = useRoute();
  const [side, setSide] = useState(query.kho === "1" ? "stuck" : query.capnhat === "1" ? "checkin" : "");
  const [more, setMore] = useState(false);
  const [handover, setHandover] = useState(false);
  // Gặp khó khăn: chọn lý do + ghi chú → báo nhóm trưởng (việc chuyển sang “Cần hỗ trợ”)
  const [why, setWhy] = useState("");
  const [whyNote, setWhyNote] = useState("");
  const stuck = () => { setSide("stuck"); setTimeout(() => flash(progRef.current), 60); };
  useEffect(() => { if (side) setTimeout(() => flash(progRef.current), 400); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const sendHelp = async e => {
    e.preventDefault();
    if (!why) return;
    try { await actions.ackTask(project, task, "help", [why, whyNote.trim()].filter(Boolean).join(": ")); setSide(""); setWhy(""); setWhyNote(""); } catch { /* toast đã hiện */ }
  };
  const helped = () => actions.updateTask(project, task, { status: "doing", helpNote: "" }, `đã hỗ trợ xong "${task.title}"`, "Đã chuyển việc về Đang làm").catch(() => {});
  const doMore = async fn => { setMore(false); try { await fn(); } catch { /* toast đã hiện */ } };
  const updatedAt = task.lastUpdateAt || draft?.updatedAt || task.updatedAt;
  const tasksComments = (task.comments || []).slice(-3);

  const mustsBody = (
    <div className="tw-musts-b">
      <div className="tw-row sb"><b>Yêu cầu / checklist bắt buộc</b>{isLeader && editReq === null && <button className="tw-link" onClick={() => setEditReq(criteria.join("\n"))}>Sửa</button>}</div>
      {editReq !== null ? (
        <div className="tw-reqedit">
          <textarea rows={4} value={editReq} onChange={e => setEditReq(e.target.value)} placeholder={"Mỗi dòng một yêu cầu, VD:\nNêu rõ vấn đề (ai đang gặp, bối cảnh, hậu quả)\nCó dẫn chứng hoặc số liệu"} aria-label="Yêu cầu bắt buộc" autoFocus />
          <div className="tw-row"><button className="btn btn-primary btn-small" onClick={saveCriteria}>Lưu yêu cầu</button><button className="btn btn-outline btn-small" onClick={() => setEditReq(null)}>Huỷ</button></div>
        </div>
      ) : allReqs.length ? (
        <ul>{allReqs.map((q, i) => <li key={i} className={text && answered(q, text) ? "ok" : ""} title={text && answered(q, text) ? "Bài đã có nội dung về yêu cầu này" : ""}>{q}{i >= criteria.length && <small> (bạn tự thêm){canEdit && <button className="tw-x" aria-label={`Bỏ ${q}`} onClick={() => saveDraftPatch({ questions: personalReqs.filter((_, n) => n !== i - criteria.length) })}>×</button>}</small>}</li>)}</ul>
      ) : <p className="tw-mute">{isLeader ? "Chưa có yêu cầu bắt buộc. Bấm Sửa để thêm – ONTA dùng các yêu cầu này để kiểm tra bài." : free ? "Nhóm trưởng chưa ghi yêu cầu bắt buộc." : "Nhóm trưởng chưa ghi yêu cầu bắt buộc. Bạn có thể ghi những câu phần bài phải trả lời."}</p>}
      {canEdit && !free && editReq === null && <form className="tw-addreq" onSubmit={addMyReq}><input value={newReq} onChange={e => setNewReq(e.target.value)} placeholder="+ Thêm câu phần bài phải trả lời" aria-label="Thêm yêu cầu của bạn" maxLength={200} />{newReq.trim() && <button className="btn btn-soft btn-small">Thêm</button>}</form>}
    </div>
  );

  // Free – cột phải “Thông tin nhiệm vụ”: hạn nộp + checklist hoàn thành tự đánh dấu theo bài (quy tắc, không phải AI)
  const doneList = [
    ...items.map((x, i) => ({ key: x.id || i, label: `${itemNo(partNo, i)}. ${x.title}`, title: x.final === "waiting" ? `Đang chờ đầu vào${x.mark?.note ? `: ${x.mark.note}` : ""}` : x.manual ? "Bạn đã xác nhận xong (làm ngoài ONTA)" : ITEM_STATES[x.final].label, ok: x.final === "done", wait: x.final === "waiting", go: () => openItem(i) })),
    { key: "deliverable", label: "Có sản phẩm để bàn giao", title: words >= 80 ? `${words} từ trong Bàn làm bài` : docUrl ? `Bàn giao bằng ${toolOf(docUrl)}` : `${words} / 80 từ – hoặc gắn link tài liệu`, ok: words >= 80 || Boolean(docUrl), go: () => goStep(1) },
    ...(changes ? [{ key: "changes", label: "Sửa theo yêu cầu của nhóm trưởng", title: changes.comment || "", ok: changes.fixed, go: () => goStep(1) }] : []),
    ...criteria.map((q, i) => ({ key: `c${i}`, label: `R${i + 1}. ${q}`, title: "Yêu cầu bắt buộc", ok: Boolean(text) && answered(q, text), go: () => { setFq(f => ({ ...f, desc: true })); flash(reqRef.current); } })),
    { key: "src", label: "Đính kèm nguồn (nếu có)", title: sources.length ? `${sources.length} nguồn` : "Không bắt buộc", ok: sources.length > 0, go: () => { if (canEdit) setSrcForm(f => f || { title: "", origin: "", url: "" }); flash(deskRef.current); } }
  ];
  const freePanel = (
    <aside className="ta tw-info" aria-label="Thông tin nhiệm vụ">
      <div className="ta-top"><span className="ta-logo"><Ic d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" s={21} /></span><h2>Thông tin nhiệm vụ</h2></div>
      <section className="ta-box open" id="ta-check"><div className="ta-b">
        <div className="tw-fi-row"><span>Hạn nộp</span><b className={due !== null && due < 0 ? "late" : ""}>{task.dueDate ? (isDone(task) ? formatDate(task.dueDate) : due < 0 ? `Trễ ${-due} ngày` : due === 0 ? "Hôm nay" : `Còn ${due} ngày`) : "Chưa đặt"}</b></div>
        {task.dueDate && <small className="tw-mute">{formatDate(task.dueDate)}</small>}
        <button className="tw-fi-h" aria-expanded={fq.check} onClick={() => setFq(f => ({ ...f, check: !f.check }))}><Ic d={fq.check ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} s={16} />Checklist hoàn thành <em>{doneList.filter(x => x.ok).length}/{doneList.length}</em></button>
        {fq.check && <ul className="tw-fi-cl">{doneList.map(x => (
          <li key={x.key} className={x.ok ? "ok" : x.wait ? "wait" : ""}><button onClick={x.go} title={x.title}><i aria-hidden="true">{x.ok ? "✓" : x.wait ? "…" : ""}</i><span>{x.label}{x.wait && <small> · chờ đầu vào</small>}</span></button></li>
        ))}</ul>}
        <small className="tw-mute">Tự tích khi mục đủ 30 từ, hoặc khi bạn chọn “Đã xong”.</small>
      </div></section>
      <p className="tw-fi-up">Cần gợi ý, dàn ý theo đề bài và AI góp ý? <button className="tw-link" onClick={() => navigate("/bang-gia")}>Xem ONTA Plus</button></p>
    </aside>
  );

  const outlineBody = editOutline ? (
                      <div className="tw-oledit">
                        {editOutline.map((x, i) => (
                          <div key={x.id} className="tw-olrow">
                            <span>{itemNo(partNo, i)}</span>
                            <div><input value={x.title} onChange={e => setEditOutline(l => l.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))} placeholder="Tên mục, VD: Mô tả vấn đề" aria-label={`Tên mục ${i + 1}`} autoFocus={i === editOutline.length - 1 && !x.title} />
                              <textarea rows={2} value={x.hint} onChange={e => setEditOutline(l => l.map((y, j) => (j === i ? { ...y, hint: e.target.value } : y)))} placeholder="Nội dung cần làm" aria-label={`Nội dung cần làm của mục ${i + 1}`} />
                              <input value={x.output || ""} onChange={e => setEditOutline(l => l.map((y, j) => (j === i ? { ...y, output: e.target.value } : y)))} placeholder="Đầu ra" aria-label={`Đầu ra của mục ${i + 1}`} />
                              <input value={x.input || ""} onChange={e => setEditOutline(l => l.map((y, j) => (j === i ? { ...y, input: e.target.value } : y)))} placeholder="Đầu vào (tên hoặc link)" aria-label={`Tài liệu đầu vào của mục ${i + 1}`} /></div>
                            <div className="tw-olbtn">
                              <button aria-label="Lên" disabled={!i} onClick={() => setEditOutline(l => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}>↑</button>
                              <button aria-label="Xuống" disabled={i === editOutline.length - 1} onClick={() => setEditOutline(l => { const n = [...l]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })}>↓</button>
                              <button aria-label="Xoá mục" onClick={() => setEditOutline(l => l.filter((_, j) => j !== i))}>×</button>
                            </div>
                          </div>
                        ))}
                        <button className="tw-link" onClick={() => setEditOutline(l => [...l, { id: uid("ol"), title: "", hint: "", output: "", input: "" }])}>+ Thêm mục</button>
                        <div className="tw-row"><button className="btn btn-primary btn-small" disabled={!editOutline.some(x => x.title.trim())} onClick={() => saveOutline(editOutline)}>{outlineIsOfficial ? "Xác nhận bộ khung" : "Lưu dàn ý"}</button><button className="btn btn-outline btn-small" onClick={() => setEditOutline(null)}>Huỷ</button></div>
                        {outlineIsOfficial && <small className="tw-mute">Thành viên chỉ sửa nội dung bên trong, không tự đổi các mục này; muốn thêm mục sẽ gửi đề xuất cho bạn.</small>}
                      </div>
  ) : <>
                      {items.length ? <ol className="tw-ol">{items.map((x, i) => (
                        <li key={x.id || i} className={`${x.state} f-${x.final}`}>
                          <button onClick={() => openItem(i)} title={x.at >= 0 ? "Tới mục này trong bài" : canEdit ? "Thêm tiêu đề mục này vào bài" : ""}>
                            <i aria-hidden="true">{x.final === "done" ? "✓" : itemNo(partNo, i)}</i>
                            <span><b>{x.title}</b>{x.hint && <small>{x.hint}</small>}
                              {x.output && <small className="tw-io"><b>Đầu ra:</b> {x.output}</small>}
                              {x.input && <small className="tw-io"><b>Đầu vào:</b> {isUrl(x.input) ? "tài liệu đính kèm" : x.input}</small>}
                              {!x.manual && x.final !== "waiting" && <em>{x.state === "missing" ? (canEdit ? "Chưa có trong bài · bấm để thêm" : "Chưa có trong bài") : x.state === "empty" ? "Chưa viết" : `${x.words} từ`}</em>}</span>
                          </button>
                          <div className="tw-mark">
                            {x.input && isUrl(x.input) && <a href={x.input.trim()} target="_blank" rel="noreferrer">Mở đầu vào ↗</a>}
                            {x.state === "done" ? <span className="tw-ist done">✓ Đủ nội dung</span>
                              : canWork && !locked ? (
                                <select className={`tw-ist ${x.final}`} value={x.mark?.state && x.mark.state !== "todo" ? x.mark.state : x.final === "doing" ? "doing" : "todo"} aria-label={`Trạng thái mục ${itemNo(partNo, i)}`}
                                  onChange={e => (e.target.value === "waiting" ? setWaitFor({ id: x.id, note: x.mark?.note || "" }) : setMark(x.id, e.target.value))}>
                                  <option value="todo">Chưa làm</option><option value="doing">Đang làm</option><option value="waiting">Chờ đầu vào</option><option value="done">Đã xong</option>
                                </select>
                              ) : <span className={`tw-ist ${x.final}`}>{ITEM_STATES[x.final].label}</span>}
                            {x.final === "waiting" && x.mark?.note && waitFor?.id !== x.id && <small className="tw-wnote">{x.mark.note}</small>}
                          </div>
                          {waitFor?.id === x.id && (
                            <form className="tw-waitf" onSubmit={e => { e.preventDefault(); setMark(x.id, "waiting", waitFor.note); }}>
                              <input value={waitFor.note} onChange={e => setWaitFor({ ...waitFor, note: e.target.value })} placeholder="Đang chờ gì?" aria-label="Đang chờ đầu vào gì" maxLength={200} autoFocus />
                              <div className="tw-row"><button className="btn btn-primary btn-small">Lưu</button><button type="button" className="btn btn-outline btn-small" onClick={() => setWaitFor(null)}>Huỷ</button></div>
                            </form>
                          )}
                        </li>
                      ))}</ol> : <p className="tw-mute">{free && !isLeader ? "Nhóm trưởng chưa đặt đề mục – bạn cứ viết trực tiếp vào bàn làm bài." : outlineIsOfficial ? "Chưa có mục nào. Đặt các mục cần viết (1.1, 1.2…) để thành viên làm đúng phạm vi." : "Chưa có dàn ý. Tự thêm các mục cần viết, hoặc bấm “Gợi ý dàn ý” ở cột ONTA Plus."}</p>}
                      {canEdit && status.some(x => x.at < 0) && <button className="btn btn-soft btn-small tw-olins" onClick={insertMissing}>Thêm các mục còn thiếu vào bài</button>}
                      <div className="tw-ol-f">
                        {canEditOutline && <button className="tw-link" onClick={() => setEditOutline(outlineItems.length ? outlineItems.map(x => ({ ...x })) : [{ id: uid("ol"), title: "", hint: "" }])}>{outlineItems.length ? (outlineIsOfficial ? "✎ Sửa bộ khung" : "✎ Sửa dàn ý") : outlineIsOfficial ? "+ Tạo bộ khung" : "+ Tạo dàn ý"}</button>}
                        {official.length > 0 && !isLeader && canWork && (propose === null
                          ? <button className="tw-link" onClick={() => setPropose("")}>+ Đề xuất thêm mục</button>
                          : <form className="tw-propose" onSubmit={sendProposal}><input value={propose} onChange={e => setPropose(e.target.value)} placeholder="Tên mục muốn thêm" aria-label="Mục đề xuất" autoFocus maxLength={160} /><div className="tw-row"><button className="btn btn-primary btn-small" disabled={!propose.trim()}>Gửi nhóm trưởng</button><button type="button" className="btn btn-outline btn-small" onClick={() => setPropose(null)}>Huỷ</button></div></form>)}
                      </div>
  </>;

  // F07 – Bước 1: thông tin còn thiếu, việc phải chờ, tài liệu cần dùng (từ dữ liệu thật của việc)
  const inputs = task.link ? [{ key: "task", name: "Tài liệu của việc", url: task.link }] : []; // đầu vào riêng từng đầu mục hiện ngay trong đầu mục
  const askLeader = () => actions.addTaskComment(project, task, `Nhờ nhóm trưởng bổ sung cho phần này: ${gaps.missing.map(g => g.text.toLowerCase()).join("; ")}.`).then(() => notify("Đã nhắn nhóm trưởng ở phần Trao đổi của việc.", "success")).catch(() => {});
  // Bước 1 gọn: đầu vào + việc phải chờ nằm ngay trong khung “Đầu ra”; chỉ báo thiếu những gì các khung khác chưa nói
  const waitTitle = w => { const t = tasks.find(x => x.id === w.id); return `${w.title} · ${STATUS[w.status]?.label || w.status}${t?.assigneeId ? ` · ${memberName(project, t.assigneeId)}` : ""}`; };
  const extraMissing = gaps.missing.filter(g => !["output", "scope"].includes(g.key));
  const inputsBody = (inputs.length > 0 || gaps.waits.length > 0 || extraMissing.length > 0) && (
    <div className="tw-inputs">
      {gaps.waits.length > 0 && <p><b>Cần kết quả từ:</b> {gaps.waits.map((w, i) => <span key={w.id}>{i > 0 && "; "}{waitTitle(w)}</span>)}</p>}
      {inputs.length > 0 && <p><b>Tài liệu cần dùng:</b> {inputs.map((m, i) => <span key={m.key}>{i > 0 && "; "}{m.url ? <a href={m.url} target="_blank" rel="noreferrer">{m.name} ↗</a> : `${m.name}: ${m.text}`}</span>)}</p>}
      {extraMissing.length > 0 && <p className="tw-miss">Còn thiếu: {extraMissing.map(g => g.text.toLowerCase()).join("; ")}.{" "}
        {isLeader ? <button className="tw-link" onClick={() => openModal("taskForm", { project, task })}>Sửa việc</button> : role !== "teacher" && <button className="tw-link" onClick={askLeader}>Hỏi nhóm trưởng</button>}</p>}
    </div>
  );
  // Tài liệu đang làm: một dòng ngay dưới thanh công cụ (nút Liên kết Docs / Tải file đã ở trên, không lặp lại)
  const docBar = docUrl ? (
    <div className={`tw-docbar ${access.ok ? "ok" : "warn"}`}>
      <Ic d={ICON.file} s={16} />
      <span className="tw-db-t"><b>{toolOf(docUrl)}</b> · Đã liên kết</span>
      <a href={docUrl} target="_blank" rel="noreferrer">Mở tài liệu ↗</a>
      <span className="tw-db-s" title={access.detail}>{access.state === "link" ? "ONTA chưa đọc được nội dung" : access.state === "copy" ? `Bản sao: ${draft?.contentFrom?.name}` : "ONTA đọc được bài"}</span>
      {canEdit && <button className="tw-link" onClick={() => { if (window.confirm("Bỏ liên kết tài liệu này?")) saveDraftPatch({ docUrl: "" }); }}>Bỏ</button>}
    </div>
  ) : null;

  const primaryLabel = pro ? "Gửi để duyệt" : "Nộp kết quả";
  const primary = canWork && (
    locked ? <span className={`tw-done ${task.status}`}>{task.status === "approved" ? "✓ Đã duyệt" : "Đã gửi – chờ duyệt"}</span>
      : <button className="btn btn-primary tw-send" disabled={!!busy} onClick={submit}><Ic d={ICON.send} s={17} />{busy === "submit" ? "Đang gửi…" : busy || primaryLabel}</button>
  );

  return (
    <div className={`tw ${tier}`}>
      <nav className="tw-crumb" aria-label="Đường dẫn">
        <button onClick={() => navigate("/")} aria-label="Trang chủ"><Ic d="M3 11l9-8 9 8M5 10v10h14V10" s={16} /></button><span>›</span>
        <button onClick={() => navigate("/tasks")}>Việc của tôi</button><span>›</span><b>{task.title}</b>
        {(isLeader || (canWork && canWithdraw(task, canWork))) && (
          <span className="tw-pop-w tw-morew">
            <button className="tw-more" aria-expanded={more} onClick={() => setMore(m => !m)}>Thao tác ▾</button>
            {more && (
              <div className="tw-pop tw-menu" role="menu">
                {isLeader && <button role="menuitem" onClick={() => { setMore(false); openModal("taskForm", { project, task }); }}>Sửa việc (tên, hạn, người làm)</button>}
                {isLeader && !isDone(task) && task.assigneeId && task.assigneeId !== "all" && task.status !== "submitted" && <span className="tw-menu-n"><NudgeButton project={project} task={task} small={false} /></span>}
                {isLeader && task.assigneeId && task.assigneeId !== "all" && !locked && !task.rescue?.proposal && <button role="menuitem" onClick={() => { setMore(false); setHandover(true); }}>Bàn giao cho người khác</button>}
                {isLeader && canCancelChanges(task) && <button role="menuitem" onClick={() => doMore(() => actions.cancelChanges(project, task))}>Huỷ yêu cầu sửa</button>}
                {isLeader && task.status === "approved" && <button role="menuitem" onClick={() => doMore(() => actions.updateTask(project, task, { status: "doing" }, `mở lại "${task.title}"`, "Đã mở lại việc"))}>Mở lại việc</button>}
                {!isLeader && canWithdraw(task, canWork) && <button role="menuitem" onClick={() => { if (window.confirm("Rút lại bài vừa nộp? Lịch sử nộp vẫn được giữ.")) doMore(() => actions.withdrawHandoff(project, task)); }}>Rút lại bài nộp</button>}
                {isLeader && <button role="menuitem" className="bad" onClick={() => { if (window.confirm(`Xoá công việc "${task.title}"?`)) doMore(() => actions.deleteTask(project, task).then(() => navigate("/tasks"))); }}>Xoá việc</button>}
              </div>
            )}
          </span>
        )}
      </nav>
      <div className="tw-grid">
        <main className="tw-main">
          <header className="tw-head">
            <span className="tw-hic"><Ic d={pro ? "M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-2a4 4 0 0 0-3-3.9M16 2.1a4 4 0 0 1 0 7.8" : "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"} s={30} /></span>
            <div className="tw-ht">
              <h1>{task.title}</h1>
              <p>Nhóm: <b>{project.name}</b>{project.course ? <> · Môn: <b>{project.course}</b></> : null}</p>
              {pro ? <p>{partNo ? `Phần: ${partNo}. ${task.title}` : "Phần việc trong bài chung"}{range ? ` · Sản phẩm: ${range}` : task.expectedOutput ? ` · Sản phẩm: ${task.expectedOutput}` : ""}</p>
                : task.expectedOutput && <p>{free ? "Đầu ra" : "Sản phẩm cần nộp"}: {task.expectedOutput}</p>}
            </div>
            <div className="tw-chips">
              <span className={`tw-st ${ST_TONE[task.status] || "idle"}`}>{STATUS[task.status]?.label || task.status}</span>
              {task.dueDate && !isDone(task) && <span className={`tw-due ${due < 0 ? "late" : due <= 2 ? "soon" : ""}`}><Ic d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" s={15} />{due < 0 ? `Trễ ${-due} ngày` : due === 0 ? "Hạn hôm nay" : `Còn ${due} ngày`}</span>}
              <span className="tw-who"><Ic d="M16 20v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" s={15} />Phụ trách: <b>{owner}</b></span>
              <span className={`tw-tier ${tier}`}>{pro ? "Nhóm Pro" : tier === "plus" ? (plan.personal ? "Plus cá nhân" : "Plus") : "Free"}</span>
            </div>
          </header>

          {role !== "teacher" && <AckBar project={project} task={task} />}

          <ol className="tw-steps" aria-label="Quy trình làm phần việc">
            {steps.map((s, i) => <li key={s} className={i < step ? "done" : i === step ? "now" : ""}><button onClick={() => goStep(i)}><i>{i < step ? "✓" : i + 1}</i>{s}</button></li>)}
          </ol>

          {pro && !(frameMine && !official.length) && (
            <section className={`tw-frame ${official.length ? "" : "none"}`}>
              <span className="tw-frame-ic"><Ic d={ICON.crown} s={22} /></span>
              <div>
                <b>{official.length ? "Dàn ý phần này đã được nhóm trưởng chốt" : "Nhóm trưởng chưa chốt dàn ý cho phần này"}</b>
                <span>{official.length ? `Cấu trúc, phạm vi và quy chuẩn trình bày đã được nhóm thống nhất${task.outlineAt ? ` · ${memberName(project, task.outlineBy || project.leaderId)} xác nhận ${formatDate(task.outlineAt.slice(0, 10))}` : ""}.` : isLeader ? "Đặt các mục cần viết để thành viên làm đúng phạm vi và dễ ghép bài." : "Bạn vẫn viết được; khi nhóm trưởng xác nhận, các mục cần viết sẽ hiện ở cột Dàn ý."}</span>
              </div>
              {official.length ? <button className="btn btn-outline btn-small" onClick={() => setMenu(m => (m === "frame" ? "" : "frame"))}><Ic d={ICON.file} s={16} />Xem bộ khung</button>
                : isLeader ? <button className="btn btn-outline btn-small" onClick={() => setEditOutline(outlineItems.length ? outlineItems.map(x => ({ ...x })) : [{ id: uid("ol"), title: "", hint: "" }])}>Tạo bộ khung</button>
                  : <button className="btn btn-outline btn-small" onClick={() => actions.addTaskComment(project, task, "Nhờ nhóm trưởng chốt dàn ý (các mục cần viết) cho phần này.").then(() => notify("Đã nhắn nhóm trưởng trong bình luận của việc.", "success")).catch(() => {})}>Nhắc nhóm trưởng</button>}
              {menu === "frame" && (
                <div className="tw-frame-pop" role="dialog" aria-label="Bộ khung bài chung">
                  <div className="tw-row sb"><b>Bộ khung bài chung</b><button className="tw-x" aria-label="Đóng" onClick={() => setMenu("")}>×</button></div>
                  <ol className="tw-tree">{sections.map((t, i) => (
                    <li key={t.id} className={t.id === task.id ? "on" : ""}>
                      <span><b>{i + 1}. {t.title}</b><small>{t.assigneeId === "all" ? "Cả nhóm" : t.assigneeId ? memberName(project, t.assigneeId) : "Chưa giao"} · {STATUS[t.status]?.label}</small></span>
                      {(t.outline || []).length > 0 && <ul>{t.outline.map((x, j) => <li key={x.id}>{i + 1}.{j + 1}. {x.title}</li>)}</ul>}
                    </li>
                  ))}</ol>
                  {facts.length > 0 && <small>{facts.length} số liệu / thuật ngữ nhóm đã thống nhất – xem ở “Dữ liệu & tài liệu dùng chung”.</small>}
                  <button className="tw-link" onClick={() => navigate(`/projects/${project.id}?tab=studio&part=${task.id}`)}>Mở Bản làm bài chung →</button>
                </div>
              )}
            </section>
          )}

          {frameGate && <FrameGate project={project} task={task} tasks={tasks} draft={draft} saveDraftPatch={saveDraftPatch} />}

          <section className="tw-desk" ref={deskRef}>
            <div className="tw-desk-h">
              <h2>Bàn làm bài</h2>
              {saved && <span className={`tw-saved ${/Chưa|nặng/.test(saved) ? "bad" : /Đang/.test(saved) ? "wait" : ""}`}>{saved}</span>}
              <div className="tw-acts">
                {<>
                  <span className="tw-pop-w"><button className={`btn btn-outline btn-small ${menu === "docs" ? "on" : ""}`} onClick={() => setMenu(m => (m === "docs" ? "" : "docs"))}><Ic d={ICON.link} s={16} />Liên kết Docs</button>
                    {menu === "docs" && (
                      <form className="tw-pop" onSubmit={saveDocUrl}>
                        <b>Liên kết Google Docs / Word online</b>
                        {draft?.docUrl && <p className="tw-cur">Đang liên kết: <a href={draft.docUrl} target="_blank" rel="noreferrer">{draft.docUrl.slice(0, 54)}…</a></p>}
                        <div className="tw-row"><input value={docInput} onChange={e => setDocInput(e.target.value)} placeholder="https://docs.google.com/document/…" aria-label="Link tài liệu" disabled={!canEdit} autoFocus /><button className="btn btn-primary btn-small" disabled={!canEdit || !docInput.trim()}>Lưu</button></div>
                        <small>ONTA chỉ lưu link để cả nhóm mở nhanh, không tự đọc nội dung Docs. Muốn đưa nội dung vào bài: tải Docs về dạng .docx rồi bấm “Tải file”, hoặc copy rồi dán (Ctrl+V).</small>
                      </form>
                    )}
                  </span>
                  <button className="btn btn-outline btn-small" disabled={!canEdit} onClick={() => fileRef.current?.click()} title="Nhập nội dung từ file Word (.docx), .txt, .md, .html"><Ic d="M12 15V4M7 9l5-5 5 5M5 20h14" s={16} />Tải file</button>
                  <input ref={fileRef} type="file" hidden accept=".docx,.txt,.md,.html,.htm" onChange={readFile} />
                  <button className="btn btn-outline btn-small" disabled={!canEdit} onClick={saveNow}><Ic d="M5 3h11l3 3v15H5zM8 3v5h8M8 14h8v7H8z" s={16} />Lưu nháp</button>
                </>}
                {primary}
              </div>
            </div>

            {docBar}
            {pending && (
              <div className="tw-confirm" role="alertdialog" aria-label="Nhập file">
                <span><b>{pending.name}</b> – bài đang có nội dung. Nhập thế nào?</span>
                <button className="btn btn-primary btn-small" onClick={() => applyImport("end")}>Thêm vào cuối</button>
                <button className="btn btn-outline btn-small" onClick={() => applyImport("replace")}>Thay toàn bộ</button>
                <button className="tw-link" onClick={() => setPending(null)}>Huỷ</button>
              </div>
            )}

            {!free && <div className="tw-req" ref={reqRef}>
              <div className="tw-out">
                <span className="tw-req-ic"><Ic d="M5 21V4M5 4h11l-2 4 2 4H5" s={22} /></span>
                <div><b>Đầu ra cần bàn giao</b>{task.expectedOutput ? <p>{task.expectedOutput}</p> : <p className="tw-mute">{isLeader ? "Chưa ghi đầu ra – sửa việc để thêm." : `Chưa ghi rõ đầu ra. Hỏi ${memberName(project, project.leaderId)} ở ô Trao đổi với nhóm.`}</p>}
                  {task.description && <p className="tw-desc">{task.description}</p>}
                  {inputsBody}</div>
              </div>
              <div className="tw-musts">
                <span className="tw-req-ic"><Ic d="M4 4h16v16H4zM8 12l3 3 5-6" s={22} /></span>
                {mustsBody}
              </div>
            </div>}

            {(
              <div className={`tw-work ${free || status.length || canEditOutline ? "" : "solo"}`}>
                {free && (
                  <aside className="tw-outline tw-fq" aria-label="Yêu cầu và đề mục" ref={reqRef}>
                    <div className="tw-ol-h"><b><Ic d={ICON.file} s={17} />Yêu cầu & đề mục</b></div>
                    <button className="tw-fq-h" aria-expanded={fq.desc} onClick={() => setFq(f => ({ ...f, desc: !f.desc }))}><span>1. Mô tả công việc</span><Ic d={fq.desc ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} s={16} /></button>
                    {fq.desc && (
                      <div className="tw-fq-b">
                        {task.expectedOutput ? <p><b>Đầu ra:</b> {task.expectedOutput}</p> : null}
                        {task.description ? <p className="tw-desc">{task.description}</p> : null}
                        {!task.expectedOutput && !task.description && <p className="tw-mute">{isLeader ? "Chưa có mô tả – sửa việc để thêm đầu ra và mô tả." : `Chưa có mô tả. Hỏi ${memberName(project, project.leaderId)} ở ô Trao đổi với nhóm.`}</p>}
                        {mustsBody}
                        {inputsBody}
                      </div>
                    )}
                    <button className="tw-fq-h" aria-expanded={fq.struct} onClick={() => setFq(f => ({ ...f, struct: !f.struct }))}><span>2. Cấu trúc cần làm</span><Ic d={fq.struct ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} s={16} /></button>
                    {fq.struct && outlineBody}
                  </aside>
                )}
                {!free && (status.length > 0 || canEditOutline || editOutline) && (
                  <aside className="tw-outline" aria-label="Dàn ý phần việc">
                    <div className="tw-ol-h"><b>{pro ? "Bộ khung phần việc" : "Dàn ý phần việc"}</b><small>{official.length ? "Nhóm trưởng giao" : outlineItems.length ? "Dàn ý của bạn" : ""}</small></div>
                    {outlineBody}
                  </aside>
                )}
                <div className="tw-editor">
                  {!canEdit && <p className="tw-ro">{task.status === "approved" ? "Phần này đã được duyệt – chỉ xem." : task.status === "submitted" ? "Bài đang chờ duyệt – chỉ xem. Nhóm trưởng yêu cầu sửa thì bạn sửa tiếp được." : role === "teacher" ? "Giảng viên chỉ xem phần bài." : "Bạn đang xem phần việc của người khác – chỉ người được giao mới sửa được."}</p>}
                  {draft === undefined ? <span className="ad-skel wide" /> : (
                    <DocEditor ref={editorRef} value={value} readOnly={!canEdit} onChange={change} onSelect={setSelText} notify={notify} compact
                      placeholder={canEdit ? (status.length ? "Bấm một mục ở cột bên trái để bắt đầu viết đúng mục đó, hoặc gõ trực tiếp ở đây… (tự lưu)" : "Viết phần bài của bạn ở đây… (tự lưu · dán từ Word giữ định dạng)") : "Phần này chưa có nội dung."} />
                  )}
                  <div className="tw-srcs">
                    <span className="tw-srcs-h"><Ic d={ICON.clip} s={16} />Nguồn tham khảo ({sources.length})</span>
                    {sources.map((s, i) => (
                      <span key={s.id || i} className="tw-chip">
                        <button onClick={() => cite(s, i)} title={canEdit ? `Chèn trích dẫn [${i + 1}] vào vị trí con trỏ` : s.url ? "Mở nguồn" : s.title}><Ic d={s.url ? ICON.link : ICON.file} s={14} />[{i + 1}] {s.title}</button>
                        {s.url && <a href={s.url} target="_blank" rel="noreferrer" aria-label={`Mở ${s.title}`}><Ic d={ICON.ext} s={13} /></a>}
                        {canEdit && <button className="tw-x" aria-label={`Bỏ nguồn ${s.title}`} onClick={() => dropSource(s)}>×</button>}
                      </span>
                    ))}
                    {canEdit && (srcForm ? (
                      <form className="tw-srcform" onSubmit={e => { e.preventDefault(); if (!srcForm.title.trim()) return; if (srcForm.url.trim() && !isValidUrl(srcForm.url.trim().startsWith("http") ? srcForm.url.trim() : `https://${srcForm.url.trim()}`)) { notify("Link nguồn chưa đúng", "error"); return; } saveSource({ title: srcForm.title.trim(), origin: srcForm.origin.trim(), url: srcForm.url.trim() ? normalizeUrl(srcForm.url.trim()) : "" }); }}>
                        <input value={srcForm.title} onChange={e => setSrcForm({ ...srcForm, title: e.target.value })} placeholder="Tên tài liệu *" aria-label="Tên nguồn" autoFocus />
                        <input value={srcForm.origin} onChange={e => setSrcForm({ ...srcForm, origin: e.target.value })} placeholder="Tác giả, năm" aria-label="Tác giả, năm" />
                        <input value={srcForm.url} onChange={e => setSrcForm({ ...srcForm, url: e.target.value })} placeholder="Link (nếu có)" aria-label="Link nguồn" />
                        <button className="btn btn-primary btn-small" disabled={!srcForm.title.trim()}>Lưu</button><button type="button" className="btn btn-outline btn-small" onClick={() => setSrcForm(null)}>Huỷ</button>
                      </form>
                    ) : <button className="tw-addsrc" onClick={() => setSrcForm({ title: "", origin: "", url: "" })}>+ Thêm nguồn</button>)}
                  </div>
                  <div className="tw-foot">
                    <span>{words.toLocaleString("vi-VN")} từ</span>
                    <span>{draft?.updatedAt ? <>Lưu gần nhất: {ago(draft.updatedAt)}{draft.updatedBy && draft.updatedBy !== user.id ? ` bởi ${memberName(project, draft.updatedBy)}` : ""}</> : "Chưa lưu lần nào"}</span>
                    {!free && <span className="tw-pop-w">
                      <button className="tw-link" onClick={() => setMenu(m => (m === "hist" ? "" : "hist"))}>Lịch sử phiên bản ({versions.length})</button>
                      {menu === "hist" && (
                        <div className="tw-pop up wide">
                          <div className="tw-row sb"><b>Lịch sử phiên bản</b>{canEdit && <button className="btn btn-outline btn-small" onClick={async () => { await snapshot(editorRef.current?.html() || "", "Lưu thủ công"); notify("Đã lưu phiên bản hiện tại", "success"); }}>Lưu phiên bản</button>}</div>
                          {versions.length ? <ul className="tw-vers">{versions.slice(0, 20).map(v => (
                            <li key={v.id}><span><b>{ago(v.at)}</b><small>{memberName(project, v.by)} · {v.words} từ · {v.label}</small></span>
                              <button className="tw-link" onClick={() => setPreview(p => (p?.id === v.id ? null : v))}>{preview?.id === v.id ? "Đóng" : "Xem"}</button>
                              {canEdit && <button className="tw-link" onClick={async () => { await replaceAll(v.html, "Trước khi khôi phục"); setMenu(""); setPreview(null); notify("Đã khôi phục phiên bản", "success"); }}>Khôi phục</button>}</li>
                          ))}</ul> : <small className="tw-mute">Chưa có phiên bản. ONTA tự lưu một bản mỗi 10 phút khi bạn viết, trước khi nhập file và mỗi lần nộp.</small>}
                          {preview && <div className="tw-prev" dangerouslySetInnerHTML={{ __html: cleanHtml(preview.html) }} />}
                        </div>
                      )}
                    </span>}
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="tw-prog" ref={progRef}>
            <div className="tw-prog-h"><h2>Tiến độ & bàn giao</h2>{canWork && !locked && <button className="tw-help" onClick={stuck}><Ic d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" s={17} />Gặp khó khăn?</button>}</div>
            {handover && <HandoverSheet project={project} task={task} onClose={() => setHandover(false)} />}
            {task.status === "help" && (
              <div className="tw-helpbar">
                <b>{canWork ? "Bạn đã báo nhóm trưởng cần hỗ trợ" : `${memberName(project, task.assigneeId)} cần hỗ trợ`}</b>
                {task.helpNote && <span>“{task.helpNote}”</span>}
                {(isLeader || canWork) && <button className="btn btn-outline btn-small" onClick={helped}>{isLeader ? "Đã hỗ trợ xong" : "Đã ổn, làm tiếp"}</button>}
              </div>
            )}
            {side === "stuck" && canWork && !locked && (
              <form className="tw-stuck" onSubmit={sendHelp}>
                <b>Bạn đang vướng ở đâu?</b>
                <div className="tw-why">{["Chưa hiểu đề bài", "Thiếu tài liệu, số liệu", "Không kịp thời gian", "Đang chờ phần của người khác", "Lý do khác"].map(x => <button type="button" key={x} className={why === x ? "on" : ""} aria-pressed={why === x} onClick={() => setWhy(x)}>{x}</button>)}</div>
                <input value={whyNote} onChange={e => setWhyNote(e.target.value)} placeholder="Ghi thêm cho nhóm trưởng (không bắt buộc)" aria-label="Ghi chú khó khăn" maxLength={250} />
                <div className="tw-row"><button className="btn btn-primary btn-small" disabled={!why}>Báo nhóm trưởng</button><button type="button" className="btn btn-outline btn-small" onClick={() => setSide("")}>Huỷ</button></div>
              </form>
            )}
            {side === "checkin" && canWork && !locked && <div className="tw-rescue"><CheckInPanel project={project} task={task} onDone={() => setSide("")} /></div>}
            <div className="tw-prog-g">
              <div className="tw-prog-l">
                <p className={`tw-stbar ${ST_TONE[task.status] || "idle"}`}><Ic d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2" s={17} /><b>{STATUS[task.status]?.label}</b> · cập nhật gần nhất: {ago(updatedAt)}{canWork && !locked && side !== "checkin" && <button className="tw-link" onClick={() => setSide("checkin")}>Cập nhật tiến độ</button>}</p>
                {checklist.length > 0 ? <ul className="tw-cl">{checklist.map(c => (
                  <li key={c.id}><label className={c.done ? "done" : ""}><input type="checkbox" checked={c.done} disabled={!canTick} onChange={() => setChecklist(checklist.map(x => (x.id === c.id ? { ...x, done: !x.done } : x)))} /><span>{c.text}</span></label>
                    {(isLeader || canTick) && <button className="tw-x" aria-label={`Xoá bước ${c.text}`} onClick={() => setChecklist(checklist.filter(x => x.id !== c.id))}>×</button>}</li>
                ))}</ul> : <p className="tw-mute">Chưa có bước nhỏ. Chia việc thành 3–4 bước để nhóm thấy bạn đang tới đâu.</p>}
                {(canTick || isLeader) && <form className="tw-addreq" onSubmit={addStep}><input value={step2} onChange={e => setStep2(e.target.value)} placeholder="+ Thêm bước, VD: Đã viết mô tả vấn đề" aria-label="Thêm bước" maxLength={160} />{step2.trim() && <button className="btn btn-soft btn-small">Thêm</button>}</form>}
              </div>
              <div className="tw-prog-r">
                {!pro && <>
                  {isLeader && task.status === "submitted" && (
                    <div className="tw-review">
                      <b className="tw-cap"><Ic d={ICON.chat} s={16} />Duyệt bài đã nộp</b>
                      <textarea rows={2} value={rv} onChange={e => setRv(e.target.value)} placeholder="Nhận xét (bắt buộc khi yêu cầu sửa)" aria-label="Nhận xét duyệt" />
                      <div className="tw-row"><button className="btn btn-outline btn-small" onClick={() => review("changes")}>Yêu cầu sửa</button><button className="btn btn-primary btn-small" onClick={() => review("approved")}>✓ Duyệt</button></div>
                    </div>
                  )}
                  <b className="tw-cap"><Ic d={ICON.box} s={16} />Minh chứng bàn giao</b>
                  {lastHandoff && locked ? (
                    <div className="tw-handed">
                      <small>{task.status === "approved" ? "Đã duyệt" : "Đã nộp"} lúc {formatDateTime(lastHandoff.at)}{lastHandoff.snapshot ? ` · ${lastHandoff.snapshot.words} từ trong Bàn làm bài` : ""}</small>
                      {lastHandoff.url && <a href={lastHandoff.url} target="_blank" rel="noreferrer">↗ {lastHandoff.url.replace(/^https?:\/\//, "").slice(0, 50)}</a>}
                      {lastHandoff.file && <FileLink projectId={project.id} file={lastHandoff.file} />}
                      {(lastHandoff.items || []).length > 0 && <ul className="tw-hitems">{lastHandoff.items.map(x => <li key={x.id || x.title} className={x.state}>{x.state === "done" ? "✓" : x.state === "waiting" ? "…" : "○"} {x.title}{x.state !== "done" && <small> · {ITEM_STATES[x.state]?.label}{x.note ? `: ${x.note}` : ""}</small>}</li>)}</ul>}
                    </div>
                  ) : canWork ? (
                    <div className="tw-ev">
                      <input value={evUrl} onChange={e => setEvUrl(e.target.value)} placeholder="Dán link kết quả (Docs, Drive…)" aria-label="Link minh chứng" />
                      <input ref={evPick} type="file" hidden accept={ACCEPT} onChange={e => { pickFile(e.target.files[0]); e.target.value = ""; }} />
                      <button className="btn btn-outline btn-small" onClick={() => evPick.current?.click()}><Ic d="M12 15V4M7 9l5-5 5 5M5 20h14" s={15} />Tải file</button>
                      {evFile && <span className="tw-evf">📎 {evFile.name} <small>{sizeText(evFile.size)}</small><button className="tw-x" aria-label="Bỏ file" onClick={() => setEvFile(null)}>×</button></span>}
                      <small className="tw-mute">{docUrl ? `Không bắt buộc – nếu để trống, ONTA gửi link ${toolOf(docUrl)} đã gắn làm minh chứng.` : "Không bắt buộc – gửi kèm bài khi bấm Nộp kết quả."}</small>
                    </div>
                  ) : <p className="tw-mute">Chưa có minh chứng.</p>}
                  <b className="tw-cap"><Ic d={ICON.chat} s={16} />Trao đổi với nhóm</b>
                  {tasksComments.length > 0 && <ul className="tw-msgs">{tasksComments.map(c => <li key={c.id}><Avatar name={memberName(project, c.by)} id={c.by} size={24} /><p><b>{memberName(project, c.by)}</b> <small>{ago(c.at)}</small><br />{c.text}</p></li>)}</ul>}
                  {role !== "teacher" && <form className="tw-msg" onSubmit={sendMsg}><input value={msg} onChange={e => setMsg(e.target.value)} placeholder="Nhập ghi chú, trao đổi ngắn với nhóm…" aria-label="Trao đổi với nhóm" maxLength={1000} /><button aria-label="Gửi" disabled={!msg.trim()}><Ic d={ICON.send} s={17} /></button></form>}
                </>}
                {pro && <>
                  <b className="tw-cap"><Ic d={ICON.chat} s={16} />Phản hồi & duyệt</b>
                  <div className="tw-fbk">
                    {lastReview ? <p><b>{memberName(project, lastReview.by)}</b> {lastReview.decision === "approved" ? "đã duyệt ✓" : lastReview.decision === "cancelled" ? "huỷ yêu cầu sửa" : "yêu cầu sửa"} <small>· {ago(lastReview.at)}</small>{lastReview.comment && <><br />“{lastReview.comment}”</>}</p>
                      : <p className="tw-mute">{task.status === "submitted" ? `Đã gửi lúc ${lastHandoff ? ago(lastHandoff.at) : ""} – chờ nhóm trưởng phản hồi.` : "Chưa có phản hồi từ nhóm trưởng."}</p>}
                  </div>
                  {isLeader && task.status === "submitted" && (
                    <div className="tw-review">
                      <textarea rows={2} value={rv} onChange={e => setRv(e.target.value)} placeholder="Nhận xét (bắt buộc khi yêu cầu sửa)" aria-label="Nhận xét duyệt" />
                      <div className="tw-row"><button className="btn btn-outline btn-small" onClick={() => review("changes")}>Yêu cầu sửa</button><button className="btn btn-primary btn-small" onClick={() => review("approved")}>✓ Duyệt bản đã gửi</button></div>
                    </div>
                  )}
                  <button className="btn btn-outline btn-small tw-hist" onClick={() => setHist(h => !h)}><Ic d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" s={15} />{hist ? "Ẩn lịch sử duyệt" : "Xem lịch sử duyệt"}</button>
                  {hist && <HandoffTimeline project={project} task={task} />}
                </>}
              </div>
            </div>
          </section>
        </main>

        {free ? freePanel : <TaskAssist tier={tier} project={project} task={task} draft={draft} text={text} outline={status} official={official.length > 0} criteria={allReqs} ready={ready} cross={cross} issues={issueState} onIssue={onIssue} facts={facts} docs={docs} comments={comments} tip={tip}
          canEdit={canEdit} editorRef={editorRef} selText={selText} onSaveSource={saveSource}
          useLabel={outlineIsOfficial ? "Dùng làm bộ khung của phần" : "Dùng làm dàn ý của tôi"} canSetOutline={canEditOutline}
          onUseOutline={async items => { await saveOutline(items); flash(deskRef.current); }}
          crossFallback={() => ({ summary: "ONTA đối chiếu bằng quy tắc (không phải AI) với Sổ số liệu chung và năm số liệu ở các phần khác.", items: cross.map(x => ({ status: x.tone === "ok" ? "ok" : x.tone === "warn" ? "warn" : "unknown", title: x.title, detail: x.detail, where: "" })) })} />}
      </div>
    </div>
  );
}
