import { useApp } from "./context/AppContext.jsx";
import { useRoute, match } from "./lib/router.js";
import Layout, { NotificationsPage } from "./components/Layout.jsx";
import ModalHost from "./components/Modals.jsx";
import { Mark } from "./components/Brand.jsx";
import { lazy, Suspense, useEffect, useState } from "react";
import WorkApp from "./spaces/WorkApp.jsx";
import FamilyApp from "./spaces/FamilyApp.jsx";
import { Welcome, SpaceIntro, AuthPage, PricingPage, DemoGuide } from "./pages/Public.jsx";
import CheckoutPage from "./pages/CheckoutPage.jsx";
import { PrivacyPage, GuidePage, TermsPage, AboutPage, HelpPage } from "./pages/InfoPages.jsx";
import { useSiteConfig, useCms } from "./lib/useSite.js";
import { activeAnnouncements } from "./lib/cms.js";
import { setDateFormat } from "./lib/date.js";
import { setTrackingEnabled } from "./lib/tracker.js";
import PublicForm from "./pages/PublicForm.jsx";
import MissionPage from "./pages/MissionPage.jsx";
import { track as jt } from "./lib/tracker.js";
import { isSpace, getSpace, setSpace } from "./lib/spaces.js";
import { navigate } from "./lib/router.js";
import Dashboard from "./pages/Dashboard.jsx";
import MyTasks from "./pages/MyTasks.jsx"; // bản cũ – giữ để đối chiếu
import MyTasksV4 from "./pages/MyTasksV4.jsx";
import Projects from "./pages/Projects.jsx";
import ProjectDetail from "./pages/ProjectDetail.jsx";
import CalendarPage from "./pages/CalendarPage.jsx";
import RescuePage from "./pages/RescuePage.jsx";
import TeacherPage from "./pages/TeacherPage.jsx";
import { goingTeacher, clearGoing } from "./educator/role.js";
import DocsPage from "./pages/DocsPage.jsx";
import StudyPage from "./pages/StudyPage.jsx";
import GroupWork from "./pages/GroupWork.jsx";
import TaskWork from "./pages/TaskWork.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import AccountPage from "./pages/AccountPage.jsx";
import { Responsive, MToday, MTasks, MGroups, MCalendar, MDocs, MStudy, MMore, MStats, MTemplates } from "./mobile/Mobile.jsx";

// Giao diện V4 (khung public/v4.html) cho phần bên trong sau đăng nhập.
// Bản demo (VITE_V4_DEMO) dùng dữ liệu mẫu Long/Bình; bản chính bắt đầu trống theo từng tài khoản.
const V4Shell = lazy(() => import("./pages/V4Shell.jsx"));
// Không gian giảng viên (ONTA Educator)
const EducatorGate = lazy(() => import("./educator/EducatorGate.jsx"));

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}

// Thông báo bảo trì (Cài đặt) + thông báo đã xuất bản trong CMS (đúng khung giờ, chưa thu hồi) – hiện ở mọi trang
function MaintenanceBanner() {
  const cfg = useSiteConfig();
  const ann = useCms("announcements");
  const [hide, setHide] = useState({});
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 60000); return () => clearInterval(t); }, []);
  const m = cfg.maintenance || {};
  const mOn = m.on && (!m.until || Date.parse(m.until) > Date.now());
  const list = cfg.notify?.banner === false ? [] : activeAnnouncements(ann).filter(a => !hide[a.id]);
  return (
    <>
      {mOn && !hide.m && <div className="mt-banner" role="status">🛠 {m.message || "ONTA đang bảo trì, một số thao tác có thể chưa lưu được."}{m.until ? ` (dự kiến xong ${new Date(m.until).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })})` : ""}<button aria-label="Ẩn thông báo" onClick={() => setHide(h => ({ ...h, m: 1 }))}>×</button></div>}
      {list.map(a => <div key={a.id} className={`site-ann ${a.level || "info"}`} role="status"><b>{a.title}</b>{a.body ? <span>{a.body}</span> : null}{a.link ? <a href={`#${a.link}`}>Xem →</a> : null}<button aria-label="Ẩn thông báo" onClick={() => setHide(h => ({ ...h, [a.id]: 1 }))}>×</button></div>)}
    </>
  );
}

/** Áp dụng Cài đặt hệ thống lên trang: SEO, favicon, màu thương hiệu, định dạng ngày, bật / tắt ghi nhận hành vi, tự đăng xuất. */
function SiteEffects() {
  const cfg = useSiteConfig();
  const seoPages = useCms("seo").pages || {};
  const { path } = useRoute();
  const { user, actions } = useApp();
  const pageKey = { "/": "home", "/welcome": "home", "/bang-gia": "pricing", "/gioi-thieu": "about", "/tro-giup": "help", "/dieu-khoan": "terms", "/chinh-sach-bao-mat": "privacy" }[path];
  const ps = (pageKey && seoPages[pageKey]) || {};
  const title = ps.title || cfg.seo.title, desc = ps.description || cfg.seo.description, img = ps.image || cfg.seo.ogImage;
  useEffect(() => {
    if (path === "/admin") return;
    document.title = title;
    const meta = (attr, key, val) => { let el = document.head.querySelector(`meta[${attr}="${key}"]`); if (!val) { el?.remove(); return; } if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); } el.setAttribute("content", val); };
    meta("name", "description", desc); meta("property", "og:title", title); meta("property", "og:description", desc); meta("property", "og:image", img && !img.startsWith("data:") ? img : "");
  }, [title, desc, img, path]);
  useEffect(() => {
    if (!cfg.brand.faviconUrl) return;
    let el = document.head.querySelector("link[rel='icon']");
    if (!el) { el = document.createElement("link"); el.rel = "icon"; document.head.appendChild(el); }
    el.href = cfg.brand.faviconUrl;
  }, [cfg.brand.faviconUrl]);
  useEffect(() => {
    const root = document.documentElement;
    if (cfg.brand.color) { root.style.setProperty("--site-accent", cfg.brand.color); root.dataset.brand = "1"; } else { root.style.removeProperty("--site-accent"); delete root.dataset.brand; }
    let tc = document.head.querySelector("meta[name='theme-color']");
    if (cfg.brand.color) { if (!tc) { tc = document.createElement("meta"); tc.name = "theme-color"; document.head.appendChild(tc); } tc.content = cfg.brand.color; }
  }, [cfg.brand.color]);
  useEffect(() => { setDateFormat(cfg.locale.dateFormat); }, [cfg.locale.dateFormat]);
  useEffect(() => { if (cfg.loaded) setTrackingEnabled(cfg.data.tracking !== false); }, [cfg.loaded, cfg.data.tracking]);
  // Chính sách phiên: không dùng ONTA quá N ngày trên trình duyệt này → đăng xuất, phải đăng nhập lại
  useEffect(() => {
    const days = Number(cfg.auth.idleDays || 0);
    if (!user) return;
    try {
      const last = Number(localStorage.getItem("onta_last_active") || 0);
      if (days > 0 && last && Date.now() - last > days * 86400000) { localStorage.removeItem("onta_last_active"); actions.signOut?.(); return; }
      localStorage.setItem("onta_last_active", String(Date.now()));
    } catch { /* trình duyệt chặn lưu trữ */ }
  }, [user, cfg.auth.idleDays, path]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function Toast() {
  const { toast, saveState } = useApp();
  const online = useOnline();
  const status = !online ? "Mất kết nối. Thay đổi mới chưa được lưu, nội dung đang nhập vẫn được giữ." : saveState === "slow" ? "Mạng chậm, đang chờ lưu…" : saveState === "saving" ? "Đang lưu…" : "";
  return (
    <>
      <SiteEffects />
      <MaintenanceBanner />
      {status && <div className={`save-status ${!online ? "off" : saveState}`} role="status">{status}</div>}
      {toast && (
        <div key={toast.key} className={`toast show toast-${toast.type}`} role="status">
          {toast.message}
          {toast.retry && <button className="toast-retry" onClick={toast.retry}>Thử lại</button>}
        </div>
      )}
    </>
  );
}

function Splash({ text = "Đang tải ONTA..." }) {
  return (
    <div className="splash">
      <Mark size={60} className="splash-mark" />
      <p>{text}</p>
    </div>
  );
}

// Chuyển hướng an toàn (dùng trong lúc render)
function Redirect({ to, onGo }) {
  useEffect(() => { onGo?.(); navigate(to, { replace: true }); }, [to]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Splash />;
}

function resolve(path, user) {
  // Điện thoại (≤ 760px) dùng màn mobile riêng theo thiết kế; laptop giữ trang cũ
  const R = (desk, mob) => <Responsive desk={desk} mob={mob} />;
  if (path === "/" || path === "/app/education") return { bare: true, el: R(<Dashboard />, <MToday />) };
  if (path === "/tasks") return { bare: true, el: R(<MyTasksV4 />, <MTasks />) };
  if (path === "/projects") return { title: "Nhóm của tôi", subtitle: "Tạo nhóm, mời thành viên và theo dõi tiến độ.", el: R(<Projects />, <MGroups />) };
  if (path === "/docs") return { title: "Tài liệu", subtitle: "Nguồn, tệp và kết quả bài nhóm – đề bài từ giảng viên, tài liệu nhóm, bài đã nộp.", el: R(<DocsPage />, <MDocs />) };
  if (path === "/study") return { bare: true, el: R(<StudyPage />, <MStudy />) };
  if (path === "/thong-bao") return { title: "Thông báo", subtitle: "Mọi việc cần chú ý trong các nhóm của bạn.", el: <NotificationsPage /> };
  if (path === "/calendar") return { title: "Lịch & Deadline", subtitle: "Các hạn quan trọng, mốc bàn giao và lịch học/thi trong một lịch.", el: R(<CalendarPage />, <MCalendar />) };
  if (path === "/more") return { bare: true, el: <MMore /> };
  if (path === "/stats") return { bare: true, el: <MStats /> };
  if (path === "/mau") return { bare: true, el: <MTemplates /> };
  if (path === "/rescue") return { title: "Cứu tiến độ", subtitle: "Về đích ngày nào, kẹt ở đâu, và đường nhanh hơn để kịp deadline.", el: <RescuePage /> };
  if (path === "/teacher") return { title: "Teacher View", subtitle: "Tổng quan tiến độ và bài nộp của các nhóm.", el: <TeacherPage /> };
  const m = match("/projects/:id", path);
  if (m) return { bare: true, el: <ProjectDetail id={m.id} /> };
  const v = match("/viec/:pid/:tid", path);
  if (v) return { bare: true, el: <TaskWork pid={v.pid} tid={v.tid} /> };
  const w = match("/bai-nhom/:id", path);
  if (w) return { bare: true, el: <GroupWork id={w.id} /> };
  return { title: "Không tìm thấy trang", subtitle: "", el: <Dashboard /> };
}

export default function App() {
  const { backend, backendError, user, projects, educator, eduMode, isAdmin } = useApp();
  const { path, query } = useRoute();
  // Admin Control Center: ghi lượt mở trang (đã bỏ mã định danh) và lần vào trang chính đầu tiên của phiên
  useEffect(() => { if (backend) jt("page", { path }); }, [path, backend]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!(user && (path === "/" || path.startsWith("/app/") || path === "/dashboard"))) return undefined; const t = setTimeout(() => jt("dashboard", { onceKey: "session" }), 1200); return () => clearTimeout(t); }, [user, path]);

  if (backendError) return <Splash text={`Không khởi động được: ${backendError.message}`} />;
  if (!backend || user === undefined) return <Splash />;

  // Biểu mẫu yêu cầu công khai (Work Plus): ai có link cũng gửi được, đăng nhập hay chưa
  const formId = match("/f/:id", path)?.id;
  if (formId) return (<><PublicForm id={formId} /><Toast /></>);
  // Mission Card: link mời nhận phần – mở được khi chưa đăng nhập
  const missionCode = match("/m/:code", path)?.code;
  if (missionCode) return (<><MissionPage key={missionCode} code={missionCode.toUpperCase()} part={query.part || ""} /><Toast /></>);
  // Admin → CMS → Xem trước: trang chủ công khai hiện cả khi đang đăng nhập (đọc bản nháp trên máy admin)
  if (query.cmsPreview && (path === "/" || path === "/welcome")) return (<><Welcome /><Toast /></>);

  if (!user) {
    // Trang công khai: P01 trang chủ, P02 giới thiệu, A01 đăng nhập
    const authSpace = match("/auth/:space", path)?.space;
    let el;
    if (path === "/" || path === "/welcome") el = <Welcome />;
    else if (path === "/bang-gia") el = <PricingPage />;
    else if (path === "/demo") el = <DemoGuide />;
    else if (path === "/chinh-sach-bao-mat") el = <PrivacyPage />;
    else if (path === "/dieu-khoan") el = <TermsPage />;
    else if (path === "/gioi-thieu") el = <AboutPage />;
    else if (path === "/tro-giup") el = <HelpPage />;
    else if (path === "/huong-dan") el = <GuidePage />;
    else if (path === "/education" || path === "/work" || path === "/family") el = <SpaceIntro key={path} space={path.slice(1)} />;
    else if (authSpace && isSpace(authSpace)) el = <AuthPage key={authSpace} space={authSpace} />;
    else {
      // Đường dẫn trong app (VD #/projects/abc): đăng nhập rồi quay lại đúng trang đó
      const sp = path.startsWith("/app/") && isSpace(path.slice(5)) ? path.slice(5) : getSpace();
      el = <Redirect to={`/auth/${sp}?tab=signin&next=${encodeURIComponent(window.location.hash.slice(1))}`} />;
    }
    return (
      <>
        {el}
        <Toast />
      </>
    );
  }

  // Đã đăng nhập: trang công khai / đăng nhập → vào đúng không gian hoặc trang đang xem dở
  const authSpace = match("/auth/:space", path)?.space;
  if (authSpace || path === "/welcome" || ["/education", "/work", "/family"].includes(path)) {
    const sp = isSpace(authSpace) ? authSpace : isSpace(path.slice(1)) ? path.slice(1) : getSpace();
    setSpace(sp);
    const next = query.next && query.next.startsWith("/") && !query.next.startsWith("/auth") ? query.next : `/app/${sp}`;
    return <Redirect to={next} onGo={() => backend.savePreferences?.(user.id, { defaultSpace: sp })} />;
  }

  // Work và Family có khung giao diện riêng, không dùng khung Education
  if (path === "/app/work") return (<><WorkApp /><Toast /></>);
  if (path === "/app/family") return (<><FamilyApp /><Toast /></>);
  if (path === "/admin") return (<><AdminPage /><Toast /></>);
  if (path === "/demo") return (<><DemoGuide /><Toast /></>);
  if (path === "/chinh-sach-bao-mat") return (<><PrivacyPage /><Toast /></>);
  if (path === "/dieu-khoan") return (<><TermsPage /><Toast /></>);
  if (path === "/gioi-thieu") return (<><AboutPage /><Toast /></>);
  if (path === "/tro-giup") return (<><HelpPage /><Toast /></>);
  if (path === "/huong-dan") return (<><GuidePage /><Toast /></>);
  if (path === "/account") return (<><AccountPage /><Toast /></>);
  if (path === "/thanh-toan") return (<><CheckoutPage query={query} /><Toast /></>);

  // Giảng viên vào thẳng trang giảng viên; người vừa chọn "Giảng viên" mà chưa có hồ sơ thì điền hồ sơ.
  if (getSpace() === "education" || path.startsWith("/giang-vien")) {
    if (educator === undefined) return <Splash />;
    const open = path === "/giang-vien" || path.startsWith("/giang-vien/");
    if (educator && eduMode !== "student" ? !path.startsWith("/lop/") : open || (goingTeacher() && eduMode !== "student" && !isAdmin)) {
      if (path === "/bang-gia") return (<><PricingPage /><Toast /></>);
      if (!open) return <Redirect to="/giang-vien" />;
      return (<><Suspense fallback={<Splash />}><EducatorGate /></Suspense><Toast /></>);
    }
    if (!educator) clearGoing();
  }

  const teacherOnly = projects.length > 0 && projects.every(p => p.members?.[user.id]?.role === "teacher");
  // Bảng giá khi đã đăng nhập: cùng một trang "Các gói ONTA" trong app (Work / Family và giảng viên dùng trang công khai)
  if (path === "/bang-gia" && (teacherOnly || getSpace() !== "education")) return (<><PricingPage /><Toast /></>);
  if (!teacherOnly) return (<><Suspense fallback={<Splash />}><V4Shell /></Suspense><ModalHost /><Toast /></>);

  const page = resolve(path, user);
  return (
    <>
      <Layout title={page.title} subtitle={page.subtitle} bare={page.bare}>{page.el}</Layout>
      <ModalHost />
      <Toast />
    </>
  );
}
