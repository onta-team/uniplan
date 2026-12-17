// Giao diện ONTA V4 chạy trong khung (public/v4.html). Bản demo (VITE_V4_DEMO): dữ liệu mẫu Long–Bình;
// bản chính: bắt đầu trống, người dùng là tài khoản đang đăng nhập, dữ liệu lưu riêng theo tài khoản.
// Phần còn lại – đăng nhập, còn đăng nhập, ô tài khoản (góc trên phải),
// dòng người dùng + gói (góc dưới trái), bảng giá, thanh toán là của web cũ – giữ nguyên.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { useRoute, navigate } from "../lib/router.js";
import { roleOf } from "../lib/task.js";
import { todayStr, addDays } from "../lib/date.js";
import { AccountMenu } from "../components/Layout.jsx";
import { Avatar } from "../components/ui.jsx";
import { useGroupPlan, usePersonalSub } from "../spaces/shared.jsx";
import { billingWorkspaceId, combinePlans } from "../lib/plans.js";
import { pushSupported, isIOS, isStandalone, permission, enablePush, disablePush, testPush, thisDevice } from "../lib/webpush.js";
import { wantsType } from "../lib/push.js";
import { useFlag } from "../lib/useSite.js";
import { isPaymentEnabled } from "../services/config.js";
import { track as jt } from "../lib/tracker.js";
import { runStudentEdu, useStudentEdu } from "../educator/student.js";
import "./v4shell.css";

const PERSON = { u_anh: "Long", u_phuong: "Bình", u_dat: "An", u_lan: "Chi" };
const ACCOUNT = { Long: "u_anh", "Bình": "u_phuong", An: "u_dat", Chi: "u_lan" };
const PAGE = { "/": "home", "/app/education": "home", "/tasks": "mine", "/calendar": "calendar", "/thong-bao": "notifications", "/study": "studyGpa", "/docs": "workspace", "/bang-gia": "plans", "/giang-vien-cua-nhom": "teacher" };
const DEMO = Boolean(import.meta.env.VITE_V4_DEMO);
const VIEW = id => `onta_v4_view_${id}`;

/** Góc dưới trái: người dùng + gói đang dùng. */
function UserRow({ user, tier }) {
  return (
    <div className="v4-user">
      <button className="v4-user-b" title="Cài đặt tài khoản" onClick={() => navigate("/account")}>
        <Avatar name={user.name} id={user.id} size={34} />
        <span><b>{user.name}</b><small>{{ free: "Free", plus: "Plus", pro: "Pro" }[tier] || "Free"}</small></span>
      </button>
      <button className="v4-up" data-track="sidebar_upgrade" onClick={() => navigate("/bang-gia")}>{tier === "pro" ? "Xem gói" : "Nâng cấp"}</button>
    </div>
  );
}

export default function V4Shell() {
  const { user, projects, projectsLoaded, actions, backend, joinRequests } = useApp();
  const { path } = useRoute();
  const frame = useRef(null), me = useRef(null), side = useRef(null);
  const [drawer, setDrawer] = useState(false);
  const person = DEMO ? PERSON[user.id] : null;
  const myName = (user.name || "").replace(/\(.*?\)/g, "").trim() || "Bạn";
  // Tài khoản khác (tự tạo): dùng nhóm mẫu, bấm Thành viên / Nhóm trưởng để đổi góc nhìn
  const [view, setView] = useState("leader");
  useEffect(() => { try { setView(localStorage.getItem(VIEW(user.id)) || "leader"); } catch { /* bỏ qua */ } }, [user.id]);
  const role = !DEMO ? myName : person || (view === "leader" ? "Long" : "Bình");
  const name = person || !DEMO ? "" : myName;
  const mine = projects.filter(p => roleOf(p, user.id) !== "teacher");
  const planPid = (mine.find(p => p.leaderId === user.id) || mine[0])?.id;
  // Gói đang dùng (Plus cá nhân hoặc Pro của nhóm) – hiện ở góc dưới trái và áp cho giao diện V4 ở bản chính
  const tier = useGroupPlan("project", planPid)?.tier || "free";
  // Bản chính: nhóm trong giao diện V4 = nhóm thật trên máy chủ (mã mời, thành viên, yêu cầu tham gia, nội dung nhóm)
  const clean = n => String(n || "").replace(/\(.*?\)/g, "").trim() || "Thành viên";
  // Gói của từng nhóm: Pro của nhóm (gồm Plus) > Plus cá nhân > Free. Nhóm nào đã mua thì mới mở Plus / Pro của nhóm đó.
  const personal = usePersonalSub();
  const [groupSubs, setGroupSubs] = useState({});
  const subsKey = DEMO ? "" : mine.map(p => p.id).sort().join(",");
  useEffect(() => {
    if (DEMO || !backend?.watchGroupPlan || !subsKey) return undefined;
    const offs = subsKey.split(",").map(pid => backend.watchGroupPlan(billingWorkspaceId("project", pid), sub => setGroupSubs(m => ({ ...m, [pid]: sub }))));
    return () => offs.forEach(off => off && off());
  }, [subsKey, backend]);
  const groups = DEMO ? [] : mine.map(p => ({
    pid: p.id, name: p.name, code: p.inviteCode || "", lead: p.leaderId === user.id, leaderName: clean(p.members?.[p.leaderId]?.name), tier: combinePlans(groupSubs[p.id], personal).tier,
    members: Object.values(p.members || {}).filter(m => m.role !== "teacher").map(m => clean(m.name)),
    requests: (joinRequests?.[p.id] || []).filter(r => r.role !== "teacher").map(r => ({ uid: r.uid, name: clean(r.name), at: r.at || "" }))
  }));
  const groupsKey = JSON.stringify(groups);
  // Trang "Giảng viên" trong từng nhóm: lớp đã liên kết, đề bài, bài gửi, trao đổi
  const [demoGroups, setDemoGroups] = useState([]);
  const edu = useStudentEdu(backend, DEMO ? demoGroups.map(g => g.pid) : mine.map(p => p.id)), eduKey = JSON.stringify(edu);
  // Trang "Các gói ONTA" trong khung: cho mua khi thanh toán đang mở (cùng điều kiện với trang thanh toán)
  const checkoutOn = useFlag("checkout");
  const canBuy = (isPaymentEnabled || backend?.mode === "demo") && checkoutOn;
  const states = useRef({}), made = useRef({}), prefsRef = useRef(null);
  const now = useRef({});
  now.current = { person, role, user, projects, joinRequests, actions, backend, groups, edu, demoGroups, ready: projectsLoaded };

  const choose = who => {
    const c = now.current;
    if (!DEMO || who === c.role) return;
    if (c.person) { if (ACCOUNT[who]) actions.signInDemo(ACCOUNT[who]).catch(() => {}); return; }
    const v = who === "Long" ? "leader" : "member";
    try { localStorage.setItem(VIEW(c.user.id), v); } catch { /* bỏ qua */ }
    setView(v);
  };
  const win = () => frame.current?.contentWindow;
  const send = o => { try { win()?.ontaSet?.(o); } catch { /* khung chưa sẵn sàng */ } };
  const theme = () => document.documentElement.dataset.theme || "light";
  const sizes = () => ({ meW: Math.ceil(me.current?.offsetWidth || 60), sideH: Math.ceil(side.current?.offsetHeight || 0) });

  window.__ontaV4 = { role, name, me: myName, uid: user.id, tier, canBuy };
  useEffect(() => { send({ canBuy }); }, [canBuy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { send({ edu }); }, [eduKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!DEMO) send({ tier }); }, [tier]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!DEMO) send({ groups }); }, [groupsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const pidsKey = DEMO ? "" : mine.map(p => p.id).sort().join(",");
  useEffect(() => {
    if (DEMO || !backend?.watchV4 || !pidsKey) return undefined;
    const offs = pidsKey.split(",").map(pid => backend.watchV4(pid, d => { states.current[pid] = d; send({ v4state: { pid, none: !d, ...(d || {}) } }); }, () => {}));
    return () => offs.forEach(off => off && off());
  }, [pidsKey, backend]); // eslint-disable-line react-hooks/exhaustive-deps
  // Thông báo ngoài website (Web Push): trạng thái thiết bị + lựa chọn loại tin của tài khoản thật
  const PUSH_KEYS = ["assigned", "due", "review", "urgent", "group"];
  const pushState = () => {
    const prefs = prefsRef.current || {}, p = prefs.push || {};
    return { supported: pushSupported(), ios: isIOS(), standalone: isStandalone(), permission: permission(), device: Boolean(thisDevice(user.id)), off: p.enabled === false, types: Object.fromEntries(PUSH_KEYS.map(k => [k, wantsType(prefs, k)])) };
  };
  useEffect(() => {
    if (DEMO || !backend?.watchPreferences) return undefined;
    return backend.watchPreferences(user.id, p => { prefsRef.current = p; send({ pushState: pushState() }); });
  }, [backend, user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { send({ role, name }); }, [role, name]); // eslint-disable-line react-hooks/exhaustive-deps
  // Mở trang theo đường dẫn. Riêng Bảng giá: mở xong trả đường dẫn về trang chính để lần sau bấm "Nâng cấp" vẫn mở lại được.
  const loaded = useRef(false);
  // Link / QR của lớp: #/lop/MÃ → mở trang Giảng viên của nhóm mình làm trưởng, điền sẵn mã
  const joinClass = () => { const code = /^\/lop\/([A-Za-z0-9]{6})$/.exec(path)?.[1]; if (code) { codeRef.current = code.toUpperCase(); navigate("/", { replace: true }); } if (codeRef.current && loaded.current && (DEMO || now.current.ready)) setTimeout(() => { const c = codeRef.current; codeRef.current = ""; if (c) send({ eduCode: c }); }, 400); };
  const codeRef = useRef("");
  useEffect(() => { joinClass(); }, [projectsLoaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const openPlans = () => { jt("pricing_view"); navigate("/", { replace: true }); };
  useEffect(() => {
    const p = PAGE[path];
    if (p && p !== "home") send({ page: p });
    if (p === "plans" && loaded.current) openPlans();
    if (p === "teacher" && loaded.current) navigate("/", { replace: true });
    if (loaded.current) joinClass();
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onMsg = e => {
      if (e.origin !== window.location.origin || e.source !== win() || !e.data?.onta) return;
      const m = e.data.onta;
      if ("drawer" in m) setDrawer(m.drawer);
      if (m.person) choose(m.person);
      if (typeof m.go === "string" && m.go.startsWith("/")) { if (m.go.startsWith("/thanh-toan?tier=")) jt("plan_pick", { meta: m.go.slice(17) }); navigate(m.go); }
      if (DEMO && m.eduDemo && Array.isArray(m.eduDemo.groups)) { now.current.backend.eduDemoGroups?.(m.eduDemo.today, m.eduDemo.groups); setDemoGroups(m.eduDemo.groups.map(g => ({ pid: g.pid, name: g.name, leader: g.leader, n: g.members.length }))); }
      if (m.edu && typeof m.edu === "object") eduCmd(m.edu);
      if (!DEMO) bridge(m);
    };
    const onKey = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); win()?.focus(); win()?.ontaSearch?.(); } };
    const mo = new MutationObserver(() => send({ theme: theme() }));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const ro = new ResizeObserver(() => send(sizes()));
    ro.observe(me.current);
    ro.observe(side.current);
    window.addEventListener("message", onMsg);
    window.addEventListener("keydown", onKey);
    return () => { mo.disconnect(); ro.disconnect(); window.removeEventListener("message", onMsg); window.removeEventListener("keydown", onKey); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const eduCmd = async m => {
    const c = now.current, p = DEMO ? c.demoGroups.find(g => g.pid === m.pid) : c.projects.find(x => x.id === m.pid);
    const project = !p ? null : DEMO ? { id: p.pid, name: p.name, memberIds: Array(p.n).fill("") } : p;
    send(await runStudentEdu(c.backend, m, { project, user: { id: c.user.id, name: clean(DEMO ? c.role : c.user.name) }, lead: Boolean(p) && (DEMO ? p.leader === c.role : p.leaderId === c.user.id), data: c.edu[m.pid] }));
  };

  // Lệnh từ giao diện V4 (bản chính)
  const bridge = m => {
    const c = now.current, proj = pid => c.projects.find(p => p.id === pid);
    if (m.createGroup && !made.current[m.createGroup.key]) {
      const g = m.createGroup;
      made.current[g.key] = 1;
      const deadline = /^\d{4}-\d{2}-\d{2}$/.test(g.deadline || "") ? g.deadline : addDays(todayStr(), 30);
      c.actions.createProject({ name: String(g.name || "Nhóm mới").slice(0, 80), deadline, course: "" })
        .then(pid => pid && send({ linked: { key: g.key, pid } }))
        .catch(() => { delete made.current[g.key]; });
    }
    if (m.saveGroup && proj(m.saveGroup.pid)) {
      const { pid, sid } = m.saveGroup;
      c.backend.saveV4(pid, c.user.id, m.saveGroup).then(r => send({ v4saved: { pid, sid, ok: true, ...r } }), () => send({ v4saved: { pid, sid, ok: false } }));
    }
    if (m.regen && proj(m.regen) && proj(m.regen).leaderId === c.user.id) c.actions.regenerateCode(proj(m.regen), "member");
    if (m.joinReq) {
      const p = proj(m.joinReq.pid), req = (c.joinRequests?.[m.joinReq.pid] || []).find(r => r.uid === m.joinReq.uid);
      if (p && req) (m.joinReq.yes ? c.actions.approveJoin(p, req) : c.actions.rejectJoin(p, req)).catch(() => {});
    }
    // AI Planner: khung V4 nhờ máy chủ đọc đề (Gemini). Kết quả trả lại cho khung, kể cả khi lỗi.
    if (m.aiPlan && Number.isInteger(m.aiPlan.id) && m.aiPlan.input && typeof m.aiPlan.input === "object") {
      const id = m.aiPlan.id, reply = o => { try { win()?.ontaAiResult?.({ id, ...o }); } catch { /* khung đã đóng */ } };
      if (!c.backend?.aiPlanner) reply({ ok: false, code: "not_ready", error: "Bản này chưa có AI đọc đề. ONTA dùng bản thư viện." });
      else c.backend.aiPlanner({ input: m.aiPlan.input, consent: m.aiPlan.consent === true }).then(reply, () => reply({ ok: false, code: "network", error: "Không kết nối được máy chủ. ONTA dùng bản thư viện." }));
    }
    if (m.push && typeof m.push === "object") pushCmd(m.push);
    // Quản lý nhóm V26: rời nhóm (thành viên) và chuyển quyền (nhóm trưởng, sau khi người nhận đã đồng ý trong nhóm)
    if (m.leave && typeof m.leave.pid === "string") {
      const p = proj(m.leave.pid);
      if (p && p.leaderId !== c.user.id) c.actions.leaveProject(p).catch(() => {});
    }
    if (m.transferLead && typeof m.transferLead.pid === "string" && typeof m.transferLead.name === "string") {
      const p = proj(m.transferLead.pid);
      if (p && p.leaderId === c.user.id) {
        const hits = Object.entries(p.members || {}).filter(([uid, x]) => uid !== c.user.id && x.role === "member" && clean(x.name) === m.transferLead.name);
        if (hits.length === 1) c.actions.transferLeader(p, hits[0][0]).catch(() => {});
      }
    }
    if (typeof m.joinCode === "string" && /^[A-Z0-9]{4,10}$/i.test(m.joinCode.trim())) navigate(`/m/${m.joinCode.trim().toUpperCase()}`);
  };

  const pushCmd = async o => {
    const c = now.current, uid = c.user.id, reply = (ok, text) => send({ pushResult: { ok, text }, pushState: pushState() });
    const savePush = patch => c.backend.savePreferences(uid, { push: { ...(prefsRef.current?.push || {}), ...patch } });
    try {
      if (o.op === "status") return send({ pushState: pushState() });
      if (o.op === "enable") { await enablePush(c.backend, uid); await savePush({ enabled: true }); return reply(true, "Đã bật thông báo trên thiết bị này. Bấm Gửi thử để kiểm tra."); }
      if (o.op === "disable") { await disablePush(c.backend, uid, thisDevice(uid)); return reply(true, "Đã tắt thông báo trên thiết bị này."); }
      if (o.op === "test") { const r = await testPush(c.backend); return reply(Boolean(r?.ok), r?.ok ? "Đã gửi thông báo thử. Nếu chưa thấy, kiểm tra cài đặt thông báo của điện thoại / trình duyệt." : r?.reason || "Chưa gửi được."); }
      if (o.op === "types" && o.types && typeof o.types === "object") {
        const patch = {};
        for (const k of PUSH_KEYS) if (typeof o.types[k] === "boolean") patch[k] = o.types[k];
        await savePush(patch); return reply(true, "Đã lưu lựa chọn.");
      }
      if (o.op === "events" && Array.isArray(o.events) && c.backend.pushV4) {
        const pids = new Set(c.projects.map(p => p.id));
        const ev = o.events.filter(e => e && pids.has(e.pid) && typeof e.to === "string" && typeof e.kind === "string" && typeof e.key === "string").slice(0, 20).map(e => ({ pid: e.pid, to: e.to.slice(0, 80), kind: e.kind.slice(0, 20), key: e.key.slice(0, 200) }));
        if (ev.length) await c.backend.pushV4(ev);
      }
    } catch (e) { reply(false, e?.message || "Không thực hiện được."); }
  };

  const onLoad = () => {
    const page = PAGE[path];
    send({ role, name, canBuy, theme: theme(), ...sizes(), ...(page ? { page } : {}) });
    loaded.current = true;
    if (page === "plans") openPlans();
    send({ edu: now.current.edu });
    if (page === "teacher") navigate("/", { replace: true });
    joinClass();
    if (!DEMO) { send({ groups: now.current.groups, pushState: pushState() }); for (const [pid, d] of Object.entries(states.current)) send({ v4state: { pid, none: !d, ...(d || {}) } }); }
    // Bấm vào khung thì đóng menu tài khoản đang mở
    try { frame.current.contentDocument.addEventListener("mousedown", () => document.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))); } catch { /* bỏ qua */ }
  };

  return (
    <div className="e-app v4-app">
      <iframe key={user.id} ref={frame} className="v4-frame" src="/v4.html" title="ONTA Education" allow="clipboard-write" onLoad={onLoad} />
      <div ref={me} className="v4-me" hidden={drawer}><AccountMenu v4={DEMO ? { view: role === "Long" ? "leader" : "member" } : { view: groups.some(g => g.lead) ? "leader" : "me" }} /></div>
      <aside ref={side} className="e-side v4-side">
        <UserRow user={user} tier={tier} />
      </aside>
    </div>
  );
}
