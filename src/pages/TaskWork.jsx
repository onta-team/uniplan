// Trang làm phần việc (Việc của tôi → một việc): #/viec/<nhóm>/<việc>
// F07 – 4 bước Hiểu yêu cầu → Làm bài → Kiểm tra → Nộp, quản lý quá trình làm bài dù sinh viên viết ở ONTA hay Google Docs:
//  • Đầu mục: cần làm gì · đầu ra · tài liệu đầu vào; người làm tự xác nhận Chưa làm / Đang làm / Chờ đầu vào / Xong
//    (phản chiếu sang task.checklist để % tiến độ, nhắc việc, dự báo dùng chung).
//  • Gắn link tài liệu đang làm một lần – mở nhanh, và là bài nộp; không bắt nhập lại link khi nộp.
//  • Hiểu yêu cầu chỉ ra thông tin còn thiếu / việc phải chờ; Kiểm tra theo sản phẩm bàn giao + đầu mục + yêu cầu sửa.
//  Plus/Pro thêm AI (TaskAssist) và bộ khung nhóm.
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
import { STEPS, outlineStatus, itemNo, headingHtml, startTip, crossCheck, readyList } from "../lib/taskWork.js";
import { ITEM_STATE, deskItems, setMark, checklistFrom, itemCounts, toolOf, beforeStart, checkBeforeSubmit, handoffItems, deskStep } from "../lib/taskItems.js";
import { FrameGate } from "../components/PlanFrame.jsx";
import { myFrame, frameAcked } from "../lib/planF08.js";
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
  // F08: nhóm Pro đã chốt bộ khung chung → người làm phần này xác nhận (đúng phiên bản của phần) trước khi viết / nộp
  const frameMine = useMemo(() => (pro ? myFrame(project.frame, task.id, tasks) : null), [pro, project.frame, task.id, tasks]);
  const frameGate = Boolean(frameMine && canWork && task.assigneeId === user.id && !locked && draft !== undefined && !frameAcked(project.frame, task.id, draft));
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
  const others = useMemo(() => (pro ? sections.filter(t => t.id !== task.id && drafts[t.id]?.text).map(t => ({ title: t.title, text: drafts[t.id].text })) : []), [pro, sections, drafts, task.id]);
  const cross = useMemo(() => (pro ? crossCheck({ text, taskId: task.id, facts, others }) : []), [pro, text, task.id, facts, others]);
  // F07 – đầu mục (cần làm · đầu ra · tài liệu đầu vào) + trạng thái người làm tự xác nhận
  const marks = draft?.itemState || {};
  const items = useMemo(() => deskItems({ outline: outlineItems, checklist: task.checklist || [], marks, auto: status }), [outlineItems, task.checklist, marks, status]);
  const counts = itemCounts(items);
  const docLink = draft?.docUrl || "";
  const deps = (task.dependsOn || []).map(id => tasks.find(t => t.id === id)).filter(Boolean)
    .map(t => ({ id: t.id, title: t.title, who: t.assigneeId === "all" ? "Cả nhóm" : t.assigneeId ? memberName(project, t.assigneeId) : "", status: STATUS[t.status]?.label || "", done: isDone(t) || t.status === "submitted" }));
  const needs = beforeStart({ task, items, deps });
  const ready = readyList({ outline: items.map(i => ({ ...i, state: i.state === "done" ? "done" : "empty" })), words, sources: sources.length, criteria: docLink && !words ? [] : allReqs, answeredOf: q => answered(q, text), cross, pro, minWords: docLink ? 0 : 80 });
  const checks = checkBeforeSubmit({ deliverable: { docUrl: docLink, words }, items, lastChange: task.status === "changes" ? (task.reviews || []).filter(r => r.decision === "changes").slice(-1)[0]?.comment || "" : "", criteria: allReqs, answeredOf: q => answered(q, text) });
  const hasProduct = !checks[0].block;
  const step = deskStep({ task, started: words > 0 || Boolean(docLink), items, hasProduct });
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
    if (i === 0) flash(document.querySelector(".tw-needs") || reqRef.current);
    else if (i === 1) { flash(deskRef.current); setTimeout(() => editorRef.current?.focus(), 350); }
    else if (i === 2) { const el = document.getElementById("ta-check"); if (el) flash(el); else flash(progRef.current); }
    else flash(progRef.current);
  };

  // ---------- Dàn ý (cột trái bàn làm bài) ----------
  const [editOutline, setEditOutline] = useState(null); // null | [{id,title,hint}]
  const [fq, setFq] = useState({ desc: !(task.outline || []).length, struct: true, check: true }); // Free: mở / gập các nhóm ở cột trái và cột phải
  const [propose, setPropose] = useState(null);
  // Đầu mục nhóm trưởng đã giao thì chỉ nhóm trưởng sửa; chưa có thì người làm tự chia (mọi gói)
  const canEditOutline = official.length ? isLeader : (isLeader || canEdit);
  // Bộ khung chính thức (lưu vào việc, thành viên không tự đổi): đã có, hoặc nhóm trưởng đặt cho phần của người khác / nhóm Pro / Free.
  // Còn lại (Plus, người làm tự đặt) là dàn ý cá nhân trong bản nháp.
  const outlineIsOfficial = official.length > 0 || (isLeader && (!canWork || pro || free));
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
    const clean = list.map(x => ({ id: x.id || uid("ol"), title: x.title.trim().slice(0, 160), hint: (x.hint || "").trim().slice(0, 400), output: (x.output || "").trim().slice(0, 160), input: (x.input || "").trim().slice(0, 300) })).filter(x => x.title);
    if (outlineIsOfficial) {
      try { await actions.updateTask(project, task, { outline: clean, outlineBy: user.id, outlineAt: new Date().toISOString() }, `giao đầu mục cho "${task.title}"`, pro ? "Đã lưu bộ khung cho phần này" : "Đã giao đầu mục"); setEditOutline(null); }
      catch { /* toast đã hiện */ }
    } else if (await saveDraftPatch({ outline: clean }, "Đã lưu đầu mục")) setEditOutline(null);
    if (canWork || isLeader) actions.setChecklist(project, task, checklistFrom(deskItems({ outline: clean, marks, auto: [] }))).catch(() => {});
  };
  const [waitFor, setWaitFor] = useState(null); // { id, note } – hỏi "chờ gì" khi chọn Chờ đầu vào
  const markItem = async (it, s, note = "") => {
    if (s === "wait" && waitFor?.id !== it.id && !note) { setWaitFor({ id: it.id, note: it.note || "" }); return; }
    const next = setMark(marks, it.id, s, note);
    setWaitFor(null);
    if (!(await saveDraftPatch({ itemState: next }))) return;
    const after = deskItems({ outline: outlineItems, checklist: task.checklist || [], marks: next, auto: status });
    if (canWork) actions.setChecklist(project, task, checklistFrom(after)).catch(() => {});
    if (task.status === "todo" && canWork && s !== "todo") actions.updateTask(project, task, { status: "doing" }, `bắt đầu "${task.title}"`, null).catch(() => {});
  };
  const askLeader = () => {
    const q = needs.filter(n => n.ask && !(n.key === "items" && canEditOutline)).map(n => n.ask);
    if (!q.length) return;
    actions.addTaskComment(project, task, `Nhờ nhóm trưởng bổ sung: ${q.join("; ")}.`).then(() => notify(`Đã hỏi ${memberName(project, project.leaderId)} trong Trao đổi với nhóm.`, "success")).catch(() => {});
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
  const [docUrl, setDocUrl] = useState("");
  const [writeHere, setWriteHere] = useState(false); // có link Docs nhưng muốn viết/dán thêm trong ONTA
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
      else { await replaceAll(h, "Trước khi nhập file"); notify(`Đã nhập “${f.name}”.`, "success"); }
    } catch (err) { notify(`Không đọc được file: ${err?.message || err}`, "error"); }
  };
  const applyImport = async how => {
    const p = pending; setPending(null);
    await replaceAll(how === "end" ? `${editorRef.current?.html() || ""}${p.html}` : p.html, "Trước khi nhập file");
    notify(`Đã nhập “${p.name}” ${how === "end" ? "vào cuối bài" : "thay nội dung cũ"}. Bản cũ nằm trong Lịch sử phiên bản.`, "success");
  };
  const saveDocUrl = async e => {
    e.preventDefault();
    let u = docUrl.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    if (!isValidUrl(u)) { notify("Link chưa đúng", "error"); return; }
    if (await saveDraftPatch({ docUrl: normalizeUrl(u) }, `Đã gắn ${toolOf(u)} – mở nhanh và nộp bài từ đây.`)) { setDocUrl(""); setMenu(""); if (task.status === "todo" && canWork) actions.updateTask(project, task, { status: "doing" }, `bắt đầu "${task.title}"`, null).catch(() => {}); }
  };
  const saveNow = async () => { if (dirty.current === null) { notify("Bài đã được lưu.", "success"); return; } if (await flush()) notify("Đã lưu bản nháp.", "success"); };

  // ---------- Nộp / gửi duyệt ----------
  const [evUrl, setEvUrl] = useState("");
  const [evFile, setEvFile] = useState(null);
  const [busy, setBusy] = useState("");
  const evPick = useRef(null);
  const pickFile = f => { if (!f) return; const why = fileProblem(f); if (why) { notify(why, "error"); return; } setEvFile(f); };
  const submit = async () => {
    if (!canWork || locked) return;
    if (frameGate) { notify("Xác nhận bộ khung chung trước khi nộp phần này.", "error"); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    const hasUrl = evUrl.trim() && isValidUrl(evUrl);
    if (evUrl.trim() && !hasUrl) { notify("Link minh chứng chưa đúng – sửa hoặc xoá link.", "error"); flash(progRef.current); return; }
    if (!(await flush())) return;
    if (!words && !hasUrl && !evFile && !docLink) { notify("Chưa có sản phẩm bàn giao. Gắn link tài liệu đang làm, viết trong Bàn làm bài hoặc chọn file kết quả.", "error"); goStep(1); return; }
    const bad = free ? checks.filter(x => !x.ok && !x.block) : ready.filter(x => !x.ok);
    if (bad.length && !window.confirm(`${free ? "Kiểm tra" : "Tự kiểm tra"} còn ${bad.length} mục chưa đạt:\n- ${bad.map(x => (x.detail && free ? `${x.label}: ${x.detail}` : x.label)).join("\n- ")}\n\nVẫn ${pro ? "gửi để duyệt" : "nộp kết quả"}?`)) { goStep(2); return; }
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
      const url = hasUrl ? normalizeUrl(evUrl) : docLink;
      const note = [words ? `${words} từ trong ONTA` : "", docLink && url === docLink ? `bài trên ${toolOf(docLink)}` : "", items.length ? `${counts.done}/${counts.total} đầu mục xong` : ""].filter(Boolean).join(" · ");
      await actions.submitHandoff(project, task, { url, note: note ? `${pro ? "Gửi duyệt" : "Nộp"} từ Bàn làm bài · ${note}` : "", desk: Boolean(snap), file, snapshot: snap, items: items.length ? handoffItems(items) : null });
      setEvUrl(""); setEvFile(null);
    } catch { /* toast đã hiện */ } finally { setBusy(""); }
  };

  // ---------- Tiến độ & bàn giao ----------
  const [msg, setMsg] = useState("");
  const [rv, setRv] = useState("");
  const [hist, setHist] = useState(false);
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

  // Free – cột phải: hạn nộp + Kiểm tra trước khi nộp (bước 3) theo đầu mục và sản phẩm bàn giao – quy tắc, không phải AI
  const goCheck = c => {
    if (c.item) { const i = items.findIndex(x => x.id === c.item); flash(document.querySelectorAll(".tw-items > li")[i] || deskRef.current); return; }
    if (c.key === "product") { if (canEdit && !docLink) setMenu("docs"); flash(deskRef.current); return; }
    if (c.key === "fix") { flash(progRef.current); return; }
    flash(reqRef.current);
  };
  const freePanel = (
    <aside className="ta tw-info" aria-label="Thông tin nhiệm vụ">
      <div className="ta-top"><span className="ta-logo"><Ic d="M4 4h16v16H4zM8 12l3 3 5-6" s={21} /></span><h2>Kiểm tra trước khi nộp</h2></div>
      <section className="ta-box open" id="ta-check"><div className="ta-b">
        <div className="tw-fi-row"><span>Hạn nộp</span><b className={due !== null && due < 0 ? "late" : ""}>{task.dueDate ? (isDone(task) ? formatDate(task.dueDate) : due < 0 ? `Trễ ${-due} ngày` : due === 0 ? "Hôm nay" : `Còn ${due} ngày · ${formatDate(task.dueDate)}`) : "Chưa đặt"}</b></div>
        {locked ? <p className="tw-mute">{task.status === "approved" ? "Phần này đã được duyệt." : "Đã nộp – đang chờ nhóm trưởng duyệt."}</p> : <ul className="tw-chk">{checks.map(c => (
          <li key={c.key} className={c.ok ? "ok" : c.block ? "bad" : ""}><button onClick={() => goCheck(c)}><i aria-hidden="true">{c.ok ? "✓" : "!"}</i><span><b>{c.label}</b>{c.detail && <small>{c.detail}</small>}</span></button></li>
        ))}</ul>}
      </div></section>
      <p className="tw-fi-up">Cần AI gợi ý dàn ý và góp ý bài? <button className="tw-link" onClick={() => navigate("/bang-gia")}>Xem ONTA Plus</button></p>
    </aside>
  );

  const outlineBody = editOutline ? (
                      <div className="tw-oledit">
                        {editOutline.map((x, i) => (
                          <div key={x.id} className="tw-olrow">
                            <span>{itemNo(partNo, i)}</span>
                            <div><input value={x.title} onChange={e => setEditOutline(l => l.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))} placeholder="Tên đầu mục *" aria-label={`Tên đầu mục ${i + 1}`} autoFocus={i === editOutline.length - 1 && !x.title} />
                              <input value={x.hint || ""} onChange={e => setEditOutline(l => l.map((y, j) => (j === i ? { ...y, hint: e.target.value } : y)))} placeholder="Cần làm gì" aria-label={`Cần làm ở đầu mục ${i + 1}`} />
                              <input value={x.output || ""} onChange={e => setEditOutline(l => l.map((y, j) => (j === i ? { ...y, output: e.target.value } : y)))} placeholder="Đầu ra (VD: bảng số liệu)" aria-label={`Đầu ra của đầu mục ${i + 1}`} />
                              <input value={x.input || ""} onChange={e => setEditOutline(l => l.map((y, j) => (j === i ? { ...y, input: e.target.value } : y)))} placeholder="Tài liệu đầu vào – link (nếu có)" aria-label={`Tài liệu đầu vào của đầu mục ${i + 1}`} /></div>
                            <div className="tw-olbtn">
                              <button aria-label="Lên" disabled={!i} onClick={() => setEditOutline(l => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}>↑</button>
                              <button aria-label="Xuống" disabled={i === editOutline.length - 1} onClick={() => setEditOutline(l => { const n = [...l]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })}>↓</button>
                              <button aria-label="Xoá mục" onClick={() => setEditOutline(l => l.filter((_, j) => j !== i))}>×</button>
                            </div>
                          </div>
                        ))}
                        <button className="tw-link" onClick={() => setEditOutline(l => [...l, { id: uid("ol"), title: "", hint: "", output: "", input: "" }])}>+ Thêm đầu mục</button>
                        <div className="tw-row"><button className="btn btn-primary btn-small" disabled={!editOutline.some(x => x.title.trim())} onClick={() => saveOutline(editOutline)}>{outlineIsOfficial ? (pro ? "Xác nhận bộ khung" : "Giao đầu mục") : "Lưu đầu mục"}</button><button className="btn btn-outline btn-small" onClick={() => setEditOutline(null)}>Huỷ</button></div>
                        {outlineIsOfficial && <small className="tw-mute">Thành viên tự đánh dấu tiến độ từng đầu mục, muốn thêm mục sẽ gửi đề xuất cho bạn.</small>}
                      </div>
  ) : <>
                      {items.length ? <ol className="tw-items">{items.map((x, i) => {
                        const inUrl = /^https?:\/\//i.test(x.input) ? x.input : "";
                        return (
                          <li key={x.id} className={x.state}>
                            <i className="tw-ino" aria-hidden="true">{x.state === "done" ? "✓" : itemNo(partNo, i)}</i>
                            <div className="tw-ib">
                              <button className="tw-it" onClick={() => (outlineItems.length ? openItem(i) : null)} title={outlineItems.length ? (x.at >= 0 ? "Tới mục này trong bài" : "Thêm tiêu đề mục này vào bài") : ""}>{x.title}</button>
                              {x.hint && <small>{x.hint}</small>}
                              {x.output && <small className="tw-iout">→ {x.output}</small>}
                              {x.input && (inUrl ? <a className="tw-iin" href={inUrl} target="_blank" rel="noreferrer"><Ic d={ICON.clip} s={13} />Tài liệu đầu vào ↗</a> : <span className="tw-iin"><Ic d={ICON.clip} s={13} />{x.input}</span>)}
                              {x.state === "wait" && x.note && waitFor?.id !== x.id && <span className="tw-iwait">Chờ: {x.note}</span>}
                              {waitFor?.id === x.id && (
                                <form className="tw-iwf" onSubmit={e => { e.preventDefault(); markItem(x, "wait", waitFor.note.trim() || "đầu vào"); }}>
                                  <input value={waitFor.note} onChange={e => setWaitFor({ ...waitFor, note: e.target.value })} placeholder={deps.length ? `Chờ gì? VD: số liệu từ ${deps[0].title}` : "Chờ gì? VD: dữ liệu khảo sát của Lan"} aria-label="Đang chờ đầu vào gì" autoFocus maxLength={160} list={`tw-dep-${x.id}`} />
                                  {deps.length > 0 && <datalist id={`tw-dep-${x.id}`}>{deps.map(d => <option key={d.id} value={`Kết quả “${d.title}”${d.who ? ` (${d.who})` : ""}`} />)}</datalist>}
                                  <button className="btn btn-primary btn-small">Lưu</button><button type="button" className="tw-link" onClick={() => setWaitFor(null)}>Huỷ</button>
                                </form>
                              )}
                            </div>
                            {canEdit ? (
                              <select className={`tw-isel ${x.state}`} value={x.state} onChange={e => markItem(x, e.target.value)} aria-label={`Trạng thái đầu mục ${x.title}`}>
                                {Object.entries(ITEM_STATE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                              </select>
                            ) : <span className={`tw-isel ro ${x.state}`}>{ITEM_STATE[x.state]}</span>}
                          </li>
                        );
                      })}</ol> : <p className="tw-mute">{canEditOutline ? (outlineIsOfficial ? "Chia phần này thành vài đầu mục làm được độc lập để thành viên biết làm gì, nộp gì." : "Chia phần của bạn thành 3–4 đầu mục để nhóm thấy bạn đang tới đâu.") : "Nhóm trưởng chưa chia đầu mục – bạn cứ làm và nộp theo đầu ra."}</p>}
                      {canEdit && !docLink && status.some(x => x.at < 0) && <button className="tw-link tw-olins" onClick={insertMissing}>Đưa tiêu đề các đầu mục vào bài</button>}
                      <div className="tw-ol-f">
                        {canEditOutline && <button className="tw-link" onClick={() => setEditOutline(outlineItems.length ? outlineItems.map(x => ({ ...x })) : items.length ? items.map(x => ({ id: x.id, title: x.title, hint: "", output: "", input: "" })) : [{ id: uid("ol"), title: "", hint: "", output: "", input: "" }])}>{outlineItems.length ? "✎ Sửa đầu mục" : "+ Chia đầu mục"}</button>}
                        {official.length > 0 && !isLeader && canWork && (propose === null
                          ? <button className="tw-link" onClick={() => setPropose("")}>+ Đề xuất thêm đầu mục</button>
                          : <form className="tw-propose" onSubmit={sendProposal}><input value={propose} onChange={e => setPropose(e.target.value)} placeholder="Tên mục muốn thêm" aria-label="Mục đề xuất" autoFocus maxLength={160} /><div className="tw-row"><button className="btn btn-primary btn-small" disabled={!propose.trim()}>Gửi nhóm trưởng</button><button type="button" className="btn btn-outline btn-small" onClick={() => setPropose(null)}>Huỷ</button></div></form>)}
                      </div>
  </>;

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
            {steps.map((s, i) => { const warn = i === 0 && i < step && needs.length > 0 && !locked; return <li key={s} className={warn ? "warn" : i < step ? "done" : i === step ? "now" : ""}><button onClick={() => goStep(i)} title={warn ? "Còn thông tin chưa rõ" : ""}><i>{warn ? "!" : i < step ? "✓" : i + 1}</i>{s}</button></li>; })}
          </ol>

          {frameGate && <FrameGate project={project} task={task} tasks={tasks} draft={draft} saveDraftPatch={saveDraftPatch} />}

          {!frameGate && needs.length > 0 && !locked && role !== "teacher" && (
            <div className="tw-needs" role="note">
              <b>Hiểu yêu cầu</b>
              <ul>{needs.map(n => <li key={n.key} className={n.dep ? "dep" : ""}>{n.text}</li>)}</ul>
              {isLeader ? <button className="btn btn-outline btn-small" onClick={() => (needs.some(n => n.key === "items" || n.key === "itemout") ? (setEditOutline(outlineItems.length ? outlineItems.map(x => ({ ...x })) : [{ id: uid("ol"), title: "", hint: "", output: "", input: "" }]), flash(deskRef.current)) : openModal("taskForm", { project, task }))}>Bổ sung</button>
                : canWork ? <span className="tw-needs-a">
                  {needs.some(n => n.key === "items") && canEditOutline && <button className="btn btn-outline btn-small" onClick={() => { setEditOutline([{ id: uid("ol"), title: "", hint: "", output: "", input: "" }]); flash(deskRef.current); }}>Tự chia đầu mục</button>}
                  {needs.some(n => n.ask && !(n.key === "items" && canEditOutline)) && <button className="btn btn-outline btn-small" onClick={askLeader}>Hỏi nhóm trưởng</button>}
                </span> : null}
            </div>
          )}

          {pro && !frameGate && (
            <section className={`tw-frame ${official.length ? "" : "none"}`}>
              <span className="tw-frame-ic"><Ic d={ICON.crown} s={22} /></span>
              <div>
                <b>{official.length ? "Bộ khung nhóm đã xác nhận" : "Nhóm trưởng chưa xác nhận bộ khung cho phần này"}</b>
                <span>{official.length ? `Cấu trúc, phạm vi và quy chuẩn trình bày đã được nhóm thống nhất${task.outlineAt ? ` · ${memberName(project, task.outlineBy || project.leaderId)} xác nhận ${formatDate(task.outlineAt.slice(0, 10))}` : ""}.` : isLeader ? "Đặt các mục cần viết để thành viên làm đúng phạm vi và dễ ghép bài." : "Bạn vẫn viết được; khi nhóm trưởng xác nhận, các mục cần viết sẽ hiện ở cột Dàn ý."}</span>
              </div>
              {official.length ? <button className="btn btn-outline btn-small" onClick={() => setMenu(m => (m === "frame" ? "" : "frame"))}><Ic d={ICON.file} s={16} />Xem bộ khung</button>
                : isLeader ? <button className="btn btn-outline btn-small" onClick={() => setEditOutline(outlineItems.length ? outlineItems.map(x => ({ ...x })) : [{ id: uid("ol"), title: "", hint: "" }])}>Tạo bộ khung</button>
                  : <button className="btn btn-outline btn-small" onClick={() => actions.addTaskComment(project, task, "Nhờ nhóm trưởng xác nhận bộ khung (các mục cần viết) cho phần này.").then(() => notify("Đã nhắn nhóm trưởng trong bình luận của việc.", "success")).catch(() => {})}>Nhắc nhóm trưởng</button>}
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

          <section className="tw-desk" ref={deskRef}>
            <div className="tw-desk-h">
              <h2>Bàn làm bài</h2>
              {saved && <span className={`tw-saved ${/Chưa|nặng/.test(saved) ? "bad" : /Đang/.test(saved) ? "wait" : ""}`}>{saved}</span>}
              <div className="tw-acts">
                {canEdit && !(docLink && !words && !writeHere) && <button className="btn btn-outline btn-small" onClick={saveNow}><Ic d="M5 3h11l3 3v15H5zM8 3v5h8M8 14h8v7H8z" s={16} />Lưu nháp</button>}
                {primary}
              </div>
            </div>

            <div className="tw-docbar">
              <Ic d={docLink ? ICON.link : "M4 4h12l4 4v12H4zM8 12h8M8 16h5"} s={17} />
              {docLink ? <>
                <span>Đang làm trên <b>{toolOf(docLink)}</b></span>
                <a className="tw-dopen" href={docLink} target="_blank" rel="noreferrer">Mở tài liệu ↗</a>
                {canEdit && <button className="tw-link" onClick={() => { setDocUrl(docLink); setMenu(m => (m === "docs" ? "" : "docs")); }}>Đổi link</button>}
                {canEdit && <button className="tw-link" onClick={() => { if (window.confirm("Bỏ liên kết tài liệu này khỏi phần việc?")) saveDraftPatch({ docUrl: "" }); }}>Bỏ</button>}
              </> : <>
                <span>{canEdit ? "Viết ngay tại đây, hoặc làm trên công cụ quen thuộc:" : "Bài viết trong ONTA"}</span>
                {canEdit && <button className="tw-link" onClick={() => setMenu(m => (m === "docs" ? "" : "docs"))}>Gắn link Google Docs / Word</button>}
              </>}
              {canEdit && <button className="tw-link" onClick={() => fileRef.current?.click()} title="Nhập nội dung từ file Word (.docx), .txt, .md, .html">Nhập file Word</button>}
              <input ref={fileRef} type="file" hidden accept=".docx,.txt,.md,.html,.htm" onChange={readFile} />
              {menu === "docs" && canEdit && (
                <form className="tw-docform" onSubmit={saveDocUrl}>
                  <input value={docUrl} onChange={e => setDocUrl(e.target.value)} placeholder="Dán link: https://docs.google.com/document/…" aria-label="Link tài liệu đang làm" autoFocus />
                  <button className="btn btn-primary btn-small" disabled={!docUrl.trim()}>Lưu</button>
                  <button type="button" className="tw-link" onClick={() => { setMenu(""); setDocUrl(""); }}>Huỷ</button>
                  <small>Gắn một lần – ONTA dùng link này để mở nhanh và làm bài nộp. Nhớ bật quyền xem cho nhóm.</small>
                </form>
              )}
            </div>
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
                  {task.description && <p className="tw-desc">{task.description}</p>}</div>
              </div>
              <div className="tw-musts">
                <span className="tw-req-ic"><Ic d="M4 4h16v16H4zM8 12l3 3 5-6" s={22} /></span>
                {mustsBody}
              </div>
            </div>}

            {(
              <div className={`tw-work ${editOutline ? "olwide" : free || items.length || canEditOutline ? "" : "solo"}`}>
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
                      </div>
                    )}
                    <button className="tw-fq-h" aria-expanded={fq.struct} onClick={() => setFq(f => ({ ...f, struct: !f.struct }))}><span>2. Đầu mục{items.length ? ` (${counts.done}/${counts.total})` : ""}</span><Ic d={fq.struct ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} s={16} /></button>
                    {fq.struct && outlineBody}
                  </aside>
                )}
                {!free && (items.length > 0 || canEditOutline || editOutline) && (
                  <aside className="tw-outline" aria-label="Dàn ý phần việc">
                    <div className="tw-ol-h"><b>{pro ? "Bộ khung phần việc" : "Đầu mục"}{items.length ? ` · ${counts.done}/${counts.total}` : ""}</b><small>{official.length ? "Nhóm trưởng giao" : outlineItems.length ? "Bạn tự chia" : ""}</small></div>
                    {outlineBody}
                  </aside>
                )}
                <div className="tw-editor">
                  {!canEdit && <p className="tw-ro">{task.status === "approved" ? "Phần này đã được duyệt – chỉ xem." : task.status === "submitted" ? "Bài đang chờ duyệt – chỉ xem. Nhóm trưởng yêu cầu sửa thì bạn sửa tiếp được." : role === "teacher" ? "Giảng viên chỉ xem phần bài." : "Bạn đang xem phần việc của người khác – chỉ người được giao mới sửa được."}</p>}
                  {draft === undefined ? <span className="ad-skel wide" /> : docLink && !words && !writeHere ? (
                    <div className="tw-extern">
                      <b>Bạn đang làm bài trên {toolOf(docLink)}</b>
                      <span>Làm xong đầu mục nào thì chọn “Xong” ở cột đầu mục. Khi nộp, ONTA gửi link này cho nhóm trưởng.</span>
                      <div className="tw-row"><a className="btn btn-primary btn-small" href={docLink} target="_blank" rel="noreferrer">Mở {toolOf(docLink)} ↗</a>{canEdit && <button className="btn btn-outline btn-small" onClick={() => setWriteHere(true)}>Viết hoặc dán nội dung vào ONTA</button>}</div>
                    </div>
                  ) : (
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
                {items.length > 0 ? (
                  <button className="tw-isum" onClick={() => flash(deskRef.current)}>
                    <span className="tw-ibar"><i style={{ width: `${Math.round((counts.done / counts.total) * 100)}%` }} /></span>
                    <span><b>{counts.done}/{counts.total}</b> đầu mục xong{counts.doing ? ` · ${counts.doing} đang làm` : ""}{counts.wait ? ` · ${counts.wait} chờ đầu vào` : ""}</span>
                  </button>
                ) : <p className="tw-mute">Chưa có đầu mục. Chia đầu mục ở Bàn làm bài để nhóm thấy bạn đang tới đâu.</p>}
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
                    </div>
                  ) : canWork ? (
                    <div className="tw-ev">
                      {docLink ? <p className="tw-evdoc"><Ic d={ICON.link} s={14} />Nộp kèm link {toolOf(docLink)} đã gắn</p> : <input value={evUrl} onChange={e => setEvUrl(e.target.value)} placeholder="Dán link kết quả (Docs, Drive…)" aria-label="Link minh chứng" />}
                      <input ref={evPick} type="file" hidden accept={ACCEPT} onChange={e => { pickFile(e.target.files[0]); e.target.value = ""; }} />
                      <button className="btn btn-outline btn-small" onClick={() => evPick.current?.click()}><Ic d="M12 15V4M7 9l5-5 5 5M5 20h14" s={15} />Tải file</button>
                      {evFile && <span className="tw-evf">📎 {evFile.name} <small>{sizeText(evFile.size)}</small><button className="tw-x" aria-label="Bỏ file" onClick={() => setEvFile(null)}>×</button></span>}
                      <small className="tw-mute">{"Không bắt buộc – gửi kèm bài khi bấm Nộp kết quả."}</small>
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

        {free ? freePanel : <TaskAssist tier={tier} project={project} task={task} draft={draft} text={text} outline={status} official={official.length > 0} criteria={allReqs} ready={ready} cross={cross} facts={facts} docs={docs} comments={comments} tip={tip}
          canEdit={canEdit} editorRef={editorRef} selText={selText} onSaveSource={saveSource}
          useLabel={outlineIsOfficial ? "Dùng làm bộ khung của phần" : "Dùng làm dàn ý của tôi"} canSetOutline={canEditOutline}
          onUseOutline={async items => { await saveOutline(items); flash(deskRef.current); }}
          crossFallback={() => ({ summary: "ONTA đối chiếu bằng quy tắc (không phải AI) với Sổ số liệu chung và năm số liệu ở các phần khác.", items: cross.map(x => ({ status: x.tone === "ok" ? "ok" : x.tone === "warn" ? "warn" : "unknown", title: x.title, detail: x.detail, where: "" })) })} />}
      </div>
    </div>
  );
}
