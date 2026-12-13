// Giao diện ONTA V4 chạy trong khung (public/v4.html). Bản demo (VITE_V4_DEMO): dữ liệu mẫu Long–Bình;
// bản chính: bắt đầu trống, người dùng là tài khoản đang đăng nhập, dữ liệu lưu riêng theo tài khoản.
// Phần còn lại – đăng nhập, còn đăng nhập, ô tài khoản (góc trên phải),
// dòng người dùng + gói (góc dưới trái), bảng giá, thanh toán là của web cũ – giữ nguyên.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { useRoute, navigate } from "../lib/router.js";
import { roleOf } from "../lib/task.js";
import { AccountMenu } from "../components/Layout.jsx";
import { Avatar } from "../components/ui.jsx";
import { useGroupPlan } from "../spaces/shared.jsx";
import "./v4shell.css";

const PERSON = { u_anh: "Long", u_phuong: "Bình", u_dat: "An", u_lan: "Chi" };
const ACCOUNT = { Long: "u_anh", "Bình": "u_phuong", An: "u_dat", Chi: "u_lan" };
const PAGE = { "/": "home", "/app/education": "home", "/tasks": "mine", "/calendar": "calendar", "/thong-bao": "notifications", "/study": "studyGpa", "/docs": "workspace" };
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
  const { user, projects, actions } = useApp();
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
  const now = useRef({});
  now.current = { person, role, user };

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

  window.__ontaV4 = { role, name, me: myName, uid: user.id, tier };
  useEffect(() => { if (!DEMO) send({ tier }); }, [tier]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { send({ role, name }); }, [role, name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const p = PAGE[path]; if (p && p !== "home") send({ page: p }); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onMsg = e => {
      if (e.origin !== window.location.origin || e.source !== win() || !e.data?.onta) return;
      const m = e.data.onta;
      if ("drawer" in m) setDrawer(m.drawer);
      if (m.person) choose(m.person);
      if (typeof m.go === "string" && m.go.startsWith("/")) navigate(m.go);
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

  const onLoad = () => {
    const page = PAGE[path];
    send({ role, name, theme: theme(), ...sizes(), ...(page ? { page } : {}) });
    // Bấm vào khung thì đóng menu tài khoản đang mở
    try { frame.current.contentDocument.addEventListener("mousedown", () => document.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))); } catch { /* bỏ qua */ }
  };

  return (
    <div className="e-app v4-app">
      <iframe key={user.id} ref={frame} className="v4-frame" src="/v4.html" title="ONTA Education" allow="clipboard-write" onLoad={onLoad} />
      <div ref={me} className="v4-me" hidden={drawer}><AccountMenu v4={DEMO ? { view: role === "Long" ? "leader" : "member", setView: v => choose(v === "leader" ? "Long" : "Bình") } : { view: "me" }} /></div>
      <aside ref={side} className="e-side v4-side">
        <UserRow user={user} tier={tier} />
      </aside>
    </div>
  );
}
