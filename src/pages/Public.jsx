// TRANG CÔNG KHAI ONTA – thiết kế mới hoàn toàn.
// P01 Trang chủ · P02 ba trang giới thiệu (mỗi không gian một phong cách) · A01 ba trang đăng nhập.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { isPaymentEnabled } from "../services/config.js";
import "./pricing.css";
import { track as jt } from "../lib/tracker.js";
import { Avatar } from "../components/ui.jsx";
import { Logo, Mark } from "../components/Brand.jsx";
import heroStudy from "../assets/illustrations/hero-study.jpg";
import { navigate, useRoute } from "../lib/router.js";
import { copyText } from "../lib/utils.js";
import { SPACES, SPACE_IDS, setSpace, getSpace } from "../lib/spaces.js";
import { TIERS, formatVnd } from "../lib/plans.js";
import { PLAN_FREE, PLAN_MEMBER, PLAN_LEADER, PLAN_PRO, PLAN_NOTE } from "../lib/planContent.js";
import { useCms, useSiteConfig, useFlag, useSpaceOpen, useSignupState } from "../lib/useSite.js";
import { faqFor } from "../lib/cms.js";
import { lastPick, savePick, setGoing, saveForm } from "../educator/role.js";
import "../educator/educator.css";

const go = to => e => { e?.preventDefault?.(); navigate(to); };

/** Logo: ảnh do Admin tải lên (Cài đặt → Thông tin & thương hiệu) hoặc logo mặc định. */
function BrandLogo({ height, light }) {
  const { brand } = useSiteConfig();
  if (brand.logoUrl) return <img src={brand.logoUrl} alt={brand.name} style={{ height, width: "auto" }} />;
  return light ? <Logo height={height} light /> : <Logo height={height} />;
}

export function TopBar({ space, dark }) {
  const { user } = useApp();
  const spaceOpen = useSpaceOpen();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const f = () => setScrolled(window.scrollY > 8); window.addEventListener("scroll", f); return () => window.removeEventListener("scroll", f); }, []);
  return (
    <header className={`pg-bar ${scrolled ? "scrolled" : ""} ${dark ? "dark" : ""}`}>
      <div className="pg-wrap pg-bar-in">
        <a href="#/" onClick={go("/")} className="pg-logo"><BrandLogo height={32} light={dark} /></a>
        <nav className="pg-links">
          {SPACE_IDS.filter(spaceOpen).map(id => <a key={id} href={`#/${id}`} onClick={go(`/${id}`)} className={space === id ? "on" : ""}>{SPACES[id].icon} {SPACES[id].name}</a>)}
          <a href="#/bang-gia" onClick={go("/bang-gia")} className={space === "pricing" ? "on" : ""}>💎 Bảng giá</a>
        </nav>
        <div className="pg-bar-cta">
          {user ? <button className="pg-btn solid" onClick={go("/app/" + getSpace())}>Vào ứng dụng →</button> : <>
          <button className="pg-btn ghost" data-track="top_login" onClick={go(`/auth/${space || "education"}?tab=signin`)}>Đăng nhập</button>
          <button className="pg-btn solid" data-track="top_signup" onClick={go(space ? `/auth/${space}?tab=signup` : "/auth/education?tab=signup")}>Bắt đầu miễn phí</button>
          </>}
        </div>
      </div>
    </header>
  );
}

/** Liên hệ do Admin cấu hình (email hỗ trợ, hotline, mạng xã hội, địa chỉ). */
export function Contact() {
  const { brand } = useSiteConfig();
  const items = [brand.supportEmail && <a key="m" href={`mailto:${brand.supportEmail}`}>✉ {brand.supportEmail}</a>, brand.hotline && <a key="h" href={`tel:${brand.hotline.replace(/[^0-9+]/g, "")}`}>☎ {brand.hotline}</a>, brand.facebook && <a key="f" href={brand.facebook} target="_blank" rel="noreferrer">Facebook</a>, brand.zalo && <a key="z" href={brand.zalo} target="_blank" rel="noreferrer">Zalo</a>, brand.address && <span key="a">{brand.address}</span>].filter(Boolean);
  return items.length ? <div><b>Liên hệ</b>{items}</div> : null;
}

function Foot({ dark }) {
  const { brand } = useSiteConfig();
  const spaceOpen = useSpaceOpen();
  return (
    <footer className={`pg-foot ${dark ? "dark" : ""}`}>
      <div className="pg-wrap pg-foot-in">
        <div><BrandLogo height={30} light={dark} /><p>{brand.tagline}</p></div>
        <div><b>Không gian</b>{SPACE_IDS.filter(spaceOpen).map(id => <a key={id} href={`#/${id}`} onClick={go(`/${id}`)}>{SPACES[id].name} · {SPACES[id].vi}</a>)}</div>
        <div><b>ONTA</b><a href="#/gioi-thieu" onClick={go("/gioi-thieu")}>Giới thiệu</a><a href="#/bang-gia" onClick={go("/bang-gia")}>Bảng giá</a><a href="#/tro-giup" onClick={go("/tro-giup")}>Trợ giúp & FAQ</a><a href="#/huong-dan" onClick={go("/huong-dan")}>Hướng dẫn</a><a href="#/dieu-khoan" onClick={go("/dieu-khoan")}>Điều khoản</a><a href="#/chinh-sach-bao-mat" onClick={go("/chinh-sach-bao-mat")}>Chính sách bảo mật</a></div>
        <div><b>Tài khoản</b><a href="#/auth/education" onClick={go("/auth/education?tab=signin")}>Đăng nhập</a><a href="#/auth/education?tab=signup" onClick={go("/auth/education?tab=signup")}>Tạo tài khoản</a></div>
        <Contact />
      </div>
      <div className="pg-wrap pg-copy">{brand.footer}</div>
    </footer>
  );
}

/* ---------- Mô hình thu nhỏ của từng không gian (vẽ bằng CSS) ---------- */
function MiniEdu() {
  return (
    <div className="mini mini-edu">
      <div className="mini-edu-eta"><small>VỀ ĐÍCH DỰ KIẾN</small><b>Thứ Năm, 29/10</b><span>Trễ 2 ngày – có đường nhanh hơn ↱</span></div>
      {[["Khảo sát 30 người", "Đạt", "Quá 1 ngày", "bad"], ["Thiết kế slide", "Lan", "Chờ duyệt", "rev"], ["Phân tích thị trường", "Phương", "Đã duyệt", "ok"]].map(([t, n, s, c]) => (
        <div key={t} className="mini-edu-row"><i className={c} /><span>{t}<small>{n}</small></span><em className={c}>{s}</em></div>
      ))}
    </div>
  );
}
function MiniWork() {
  const cols = [["Cần làm", [["WRK-14", "Landing page 11/11", "▲"]]], ["Đang làm", [["WRK-12", "Banner Facebook", "!!!"], ["WRK-9", "Kịch bản video", "■"]]], ["Review", [["WRK-7", "Bảng giá mới", "▲"]]]];
  return (
    <div className="mini mini-work">
      {cols.map(([h, cards]) => (
        <div key={h} className="mini-work-col"><small>{h}</small>{cards.map(([k, t, p]) => <div key={k} className="mini-work-card"><span>{k}</span><b>{t}</b><em>{p}</em></div>)}</div>
      ))}
    </div>
  );
}
function MiniFamily() {
  return (
    <div className="mini mini-fam">
      <div className="mini-fam-ring"><b>3/5</b><small>việc xong</small></div>
      {[["🗑️", "Đổ rác", "Minh", true], ["🍽️", "Rửa bát", "Hoa", false], ["🪴", "Tưới cây", "Bé Na", false]].map(([i, t, n, d]) => (
        <div key={t} className={`mini-fam-row ${d ? "done" : ""}`}><span>{i}</span><b>{t}<small>{n}</small></b><em>{d ? "✓" : ""}</em></div>
      ))}
      <div className="mini-fam-shop">🛒 Trứng · Rau muống · Sữa</div>
    </div>
  );
}
const MINI = { education: MiniEdu, work: MiniWork, family: MiniFamily };

/* ---------- P01 TRANG CHỦ – nội dung sửa trong Admin → Nội dung website (CMS) ---------- */
export function Welcome() {
  const [faq, setFaq] = useState(0);
  const home = useCms("home");
  const FAQ = faqFor(useCms("faq"), "home").map(x => [x.q, x.a]);
  const { brand } = useSiteConfig();
  const spaceOpen = useSpaceOpen();
  return (
    <div className="pg pg-home">
      <TopBar dark />
      {brand.bannerText && <div className="site-brand-banner">{brand.bannerText}</div>}
      <section className="home-hero">
        <div className="home-grid" />
        <div className="pg-wrap home-hero-in">
          {home.pill && <span className="home-pill"><i />{home.pill}</span>}
          <h1>{home.heroTitle}{home.heroHighlight && <><br /><span>{home.heroHighlight}</span></>}</h1>
          <p>{home.heroSub}</p>
          {home.heroImage && <img className="home-hero-img" src={home.heroImage} alt="" />}
          <div className="home-cta">
            <button className="pg-btn glow lg" data-track="hero_signup" onClick={go(home.ctaLink || "/auth/education?tab=signup")}>{home.ctaLabel}</button>
            <a className="pg-btn outline lg" href="#chon" onClick={e => { e.preventDefault(); document.getElementById("chon")?.scrollIntoView({ behavior: "smooth" }); }}>Chọn không gian</a>
          </div>
        </div>
        <div className="pg-wrap home-bento" id="chon">
          {SPACE_IDS.filter(spaceOpen).map(id => {
            const s = SPACES[id]; const M = MINI[id];
            return (
              <button key={id} className={`home-tile tile-${id}`} onClick={go(`/${id}`)}>
                <div className="home-tile-h"><span className="home-tile-ic">{s.icon}</span><div><b>{s.name}</b><small>{s.vi} · {s.who}</small></div><em>→</em></div>
                <p>{s.tagline}</p>
                <M />
              </button>
            );
          })}
        </div>
      </section>

      <section className="pg-sec">
        <div className="pg-wrap">
          <div className="pg-center"><span className="pg-eyebrow">VÌ SAO LÀ ONTA</span><h2>Không phải thêm một app ghi chú</h2><p>Mỗi không gian được thiết kế cho đúng một kiểu kế hoạch – nên bạn không phải tự dựng gì cả.</p></div>
          <div className="home-why">
            {[["⚡", "Biết việc cần làm tiếp theo", "Mở ra là thấy ngay việc hôm nay, việc sắp trễ và ai đang chờ bạn."], ["🔗", "Mọi thứ tự liên kết", "Thêm hạn vào việc là lịch cập nhật; giao việc là người nhận được báo."], ["🧾", "Xong phải có bằng chứng", "Việc học nhóm có nộp – duyệt – sửa và nhật ký, không “báo xong suông”."], ["🔒", "Dữ liệu tách biệt, an toàn", "Học tập, công việc, gia đình lưu riêng; quyền truy cập kiểm tra ở máy chủ."]].map(([i, t, d]) => (
              <div key={t} className="home-why-c"><i>{i}</i><b>{t}</b><span>{d}</span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="pg-sec alt">
        <div className="pg-wrap home-faq">
          <div><span className="pg-eyebrow">HỎI ĐÁP</span><h2>Câu hỏi thường gặp</h2><p>Chưa thấy câu trả lời? Tạo tài khoản và dùng thử – hoàn toàn miễn phí.</p></div>
          <div>{!FAQ.length && <p>Chưa có câu hỏi nào.</p>}{FAQ.map(([q, a], i) => (
            <div key={q} className={`pg-faq ${faq === i ? "on" : ""}`}><button onClick={() => setFaq(faq === i ? -1 : i)}><b>{q}</b><span>{faq === i ? "−" : "+"}</span></button>{faq === i && <p>{a}</p>}</div>
          ))}</div>
        </div>
      </section>
      <Foot dark />
    </div>
  );
}

/* ---------- P02 GIỚI THIỆU TỪNG KHÔNG GIAN ---------- */
const INTRO = {
  education: {
    eyebrow: "ONTA EDUCATION", title: <>Bài nhóm không còn<br /><mark>chạy deadline</mark> phút chót.</>,
    text: "Giao việc có đầu ra, nộp kết quả có bằng chứng, nhóm trưởng duyệt hoặc yêu cầu sửa – và biết trước nhóm có kịp hạn hay không.",
    cta: "Bắt đầu học nhóm",
    feats: [["✓", "Giao việc có đầu ra", "Người phụ trách, hạn, mốc nháp, việc phải chờ."], ["⇪", "Nộp & duyệt", "Nộp link, nhóm trưởng duyệt hoặc yêu cầu sửa."], ["⚑", "Cứu tiến độ", "Dự báo ngày về đích, chỉ chỗ kẹt, gợi ý chia lại việc."], ["%", "Đóng góp minh bạch", "Ai làm bao nhiêu %, xuất PDF nộp giảng viên."], ["◔", "Góc học tập", "Pomodoro có chuỗi ngày học, đếm ngược kỳ thi, tính GPA hệ 4."], ["❐", "Tủ tài liệu", "Đề bài của giảng viên, tài liệu nhóm, hạn nộp."]],
    steps: ["Tạo nhóm, gửi mã mời qua Zalo", "Giao việc kèm đầu ra và hạn", "Thành viên nộp link kết quả", "Nhóm trưởng duyệt – ONTA cảnh báo nếu sắp trễ"]
  },
  work: {
    eyebrow: "ONTA WORK", title: <>Ship đúng hạn.<br /><mark>Không rơi việc nào.</mark></>,
    text: "Dự án, việc, người phụ trách và deadline của cả team trên một bảng. Kéo thả để cập nhật, nhìn là biết việc nào đang quá hạn.",
    cta: "Tạo workspace",
    feats: [["▦", "Kanban kéo thả", "Backlog → Cần làm → Đang làm → Review → Xong."], ["◆", "Dự án có tiến độ", "Thanh % hoàn thành và số việc quá hạn mỗi dự án."], ["◫", "Khối lượng & radar", "Thấy ai quá tải, ONTA gợi ý chuyển bớt việc; radar chấm deadline 14 ngày."], ["☀", "Standup hằng ngày", "Hôm qua / hôm nay / vướng mắc – điền sẵn từ việc của bạn."], ["💬", "Bình luận trong việc", "Trao đổi ngay trên từng việc, không trôi tin trong chat."], ["!!!", "4 mức ưu tiên", "Khẩn cấp · Cao · Vừa · Thấp – có mã WRK-12."]],
    steps: ["Tạo workspace cho team", "Tạo dự án và việc, gán người phụ trách", "Kéo thả trên Kanban khi cập nhật", "Theo dõi quá hạn và tiến độ dự án"]
  },
  family: {
    eyebrow: "ONTA FAMILY", title: <>Việc nhà chia đều,<br /><mark>cả nhà nhẹ nhàng.</mark></>,
    text: "Ai đổ rác hôm nay, tối nay ăn gì, cuối tuần có lịch gì – cả nhà cùng xem trên điện thoại, tích xong là mọi người cùng thấy.",
    cta: "Tạo nhà của bạn",
    feats: [["🧹", "Việc nhà lặp lại", "Đổ rác T2·T4·T6, tưới cây hằng ngày – tự lên lịch."], ["🏆", "Bảng vàng tích sao", "Làm việc nhà được sao, lên bục tuần, đổi phần thưởng cả nhà đặt."], ["🍲", "Thực đơn tuần", "Lên món sáng–trưa–tối, một chạm đẩy nguyên liệu sang đi chợ."], ["🛒", "Đi chợ chung", "Ai cũng thêm được, ai đi chợ tích là xong."], ["📅", "Lịch gia đình", "Sinh nhật, họp phụ huynh, khám bệnh – 7 ngày tới."], ["📱", "Dùng trên điện thoại", "Thanh tab dưới đáy, nút to, một chạm."]],
    steps: ["Tạo nhà, mời người thân", "Thêm việc nhà và ngày lặp lại", "Mỗi người tích việc của mình", "Cùng một danh sách đi chợ"]
  }
};

export function SpaceIntro({ space }) {
  const s = SPACES[space]; const x = INTRO[space]; const M = MINI[space];
  const dark = space === "work";
  const spaceOpen = useSpaceOpen();
  if (!spaceOpen(space)) return (
    <div className={`pg pg-${space}`}><TopBar space={space} dark={dark} />
      <section className="pg-sec"><div className="pg-wrap pg-center"><h1>ONTA {s.name} đang tạm ngừng nhận người dùng mới</h1><p>Nếu đã có tài khoản, bạn vẫn đăng nhập và dùng bình thường.</p><div className="home-cta"><button className="pg-btn solid lg" onClick={go(`/auth/${space}?tab=signin`)}>Đăng nhập</button><button className="pg-btn ghost lg" onClick={go("/")}>Về trang chủ</button></div></div></section>
      <Foot dark={dark} /></div>
  );
  return (
    <div className={`pg pg-${space}`}>
      <TopBar space={space} dark={dark} />
      <section className="in-hero">
        <div className="pg-wrap in-hero-in">
          <div className="in-hero-t">
            <span className="pg-eyebrow">{x.eyebrow}</span>
            <h1>{x.title}</h1>
            <p>{x.text}</p>
            <div className="home-cta">
              <button className="pg-btn solid lg" onClick={go(`/auth/${space}?tab=signup`)}>{x.cta} →</button>
              <button className="pg-btn ghost lg" onClick={go(`/auth/${space}?tab=signin`)}>Tôi đã có tài khoản</button>
            </div>
          </div>
          <div className="in-hero-v">
            {space === "education" ? <div className="in-photo"><img src={heroStudy} alt="Ảnh minh hoạ nhóm sinh viên" /><span>Ảnh minh hoạ</span><MiniEdu /></div> : <M />}
          </div>
        </div>
      </section>
      <section className="pg-sec">
        <div className="pg-wrap">
          <div className="pg-center"><span className="pg-eyebrow">TÍNH NĂNG</span><h2>Dành riêng cho {s.vi.toLowerCase()}</h2></div>
          <div className="in-feats">{x.feats.map(([i, t, d]) => <div key={t} className="in-feat"><i>{i}</i><b>{t}</b><span>{d}</span></div>)}</div>
        </div>
      </section>
      <section className="pg-sec alt">
        <div className="pg-wrap in-steps-w">
          <div><span className="pg-eyebrow">BẮT ĐẦU TRONG 4 BƯỚC</span><h2>Đơn giản như vậy thôi</h2></div>
          <ol className="in-steps">{x.steps.map((t, i) => <li key={t}><b>{String(i + 1).padStart(2, "0")}</b>{t}</li>)}</ol>
        </div>
      </section>
      <section className="pg-wrap"><div className="in-cta"><div><h2>Sẵn sàng thử {s.name}?</h2><p>Miễn phí · không cần cài đặt · dùng chung tài khoản với các không gian khác.</p></div><button className="pg-btn invert lg" onClick={go(`/auth/${space}?tab=signup`)}>{x.cta} →</button></div></section>
      <Foot dark={dark} />
    </div>
  );
}

/* ---------- A01 ĐĂNG NHẬP – mỗi không gian một giao diện ---------- */
// Đã gửi email đặt lại mật khẩu: chỉ chỗ tìm thư, cho gửi lại sau 60 giây (tránh Firebase chặn vì gửi dồn).
function ForgotSent({ email, onResend }) {
  const [wait, setWait] = useState(60);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  return (
    <div className="au-sent">
      <div className="au-note ok">Đã gửi đường dẫn đặt lại mật khẩu tới <b>{email}</b> (nếu email này có tài khoản ONTA).</div>
      <ol>
        <li>Mở hộp thư, tìm thư từ <b>noreply@uniplan-c759d.firebaseapp.com</b>.</li>
        <li>Không thấy? Xem <b>Thư rác</b>, tab <b>Quảng cáo / Cập nhật</b>, hoặc tìm “uniplan-c759d”. Thư có thể đến chậm vài phút.</li>
        <li>Bấm đường dẫn, đặt mật khẩu mới, rồi quay lại đây đăng nhập.</li>
      </ol>
      <button className="au-submit" disabled={wait > 0} onClick={async () => { try { await onResend(); setWait(60); } catch { /* đã báo lỗi */ } }}>{wait > 0 ? `Gửi lại sau ${wait}s` : "Gửi lại email"}</button>
    </div>
  );
}

/** Chọn tư cách khi vào ONTA Education. */
const ROLES = [
  { id: "student", name: "Sinh viên", text: "Làm bài cùng nhóm", d: "M3 9l9-4 9 4-9 4-9-4Zm4 2v4c0 1.5 2.5 3 5 3s5-1.5 5-3v-4M21 9v5" },
  { id: "teacher", name: "Giảng viên", text: "Theo dõi và góp ý cho lớp", d: "M4 5h16v11H4V5Zm8 11v4m-4 0h8M8 12v-2m4 2V8m4 4v-3" }
];
function RolePick({ role, set }) {
  return (
    <fieldset className="au-roles"><legend>Bạn vào ONTA với tư cách</legend>
      {ROLES.map(r => <button key={r.id} type="button" aria-pressed={role === r.id} className={role === r.id ? "on" : ""} onClick={() => set(r.id)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={r.d} /></svg><span><b>{r.name}</b><small>{r.text}</small></span></button>)}
    </fieldset>
  );
}

export function AuthPage({ space }) {
  const { mode, backend, actions } = useApp();
  const { query } = useRoute();
  const s = SPACES[space]; const M = MINI[space];
  const isDemo = mode === "demo";
  const [tab, setTab] = useState(query.tab === "signup" ? "signup" : query.tab === "forgot" ? "forgot" : isDemo ? "demo" : "signin");
  const [form, setForm] = useState({ name: "", email: "", password: "", school: "", dept: "" });
  const edu = space === "education", [role, setRoleS] = useState(() => (query.vai === "giang-vien" ? "teacher" : query.vai === "sinh-vien" || String(query.next || "").startsWith("/lop/") ? "student" : lastPick())), teacher = edu && role === "teacher";
  const setRole = r => { setRoleS(r); savePick(r); };
  // Trang đích dựa vào lựa chọn này; tài khoản đã có hồ sơ giảng viên thì luôn được nhận ra dù chọn ô nào
  const enter = fn => () => { if (edu) { savePick(role); setGoing(teacher ? "teacher" : null); saveForm(teacher && tab === "signup" ? { name: form.name, school: form.school, dept: form.dept, email: form.email } : null); } return fn(); };
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  useEffect(() => { setSpace(space); }, [space]);
  const submit = fn => async e => { e.preventDefault(); setBusy(true); try { await fn(); } catch { /* toast */ } finally { setBusy(false); } };
  useEffect(() => { if (tab === "signup") jt("signup_open", { onceKey: "signup" }); else if (tab === "signin") jt("login_open", { onceKey: "signin" }); }, [tab]);
  const pw = (id, auto) => (
    <div className="au-pw">
      <input id={id} type={showPw ? "text" : "password"} autoComplete={auto} required minLength={auto === "new-password" ? 6 : undefined} value={form.password} onChange={set("password")} placeholder="••••••••" />
      <button type="button" onClick={() => setShowPw(v => !v)}>{showPw ? "Ẩn" : "Hiện"}</button>
    </div>
  );
  const signupState = useSignupState(space);
  const siteCfg = useSiteConfig();
  const head = { signup: ["Tạo tài khoản", "Một tài khoản dùng chung cho Education, Work và Family."], forgot: ["Quên mật khẩu", "Nhập email, ONTA gửi đường dẫn đặt lại mật khẩu."], demo: ["Dùng thử", "Chọn một tài khoản mẫu."], signin: [s.loginTitle, teacher ? "Xem tiến độ các nhóm và góp ý cho lớp bạn dạy." : s.loginText] }[tab];
  const picker = edu && tab !== "forgot" && <RolePick role={role} set={setRole} />;

  const card = (
    <div className="au-card">
      <a href={`#/${space}`} onClick={go(`/${space}`)} className="au-logo">{space === "work" ? <Logo height={30} light /> : <Logo height={30} />}</a>
      <div className="au-spaces">{SPACE_IDS.map(id => <button key={id} className={id === space ? "on" : ""} onClick={() => navigate(`/auth/${id}?tab=${tab}`, { replace: true })}>{SPACES[id].icon} {SPACES[id].name}</button>)}</div>
      <h1>{head[0]}</h1>
      <p className="au-sub">{head[1]}</p>

      {picker}
      {tab === "signin" && !isDemo && (
        <form onSubmit={submit(enter(() => actions.signIn(form.email, form.password)))}>
          <label htmlFor="si-email">Email</label>
          <input id="si-email" type="email" autoComplete="email" required autoFocus value={form.email} onChange={set("email")} placeholder="ban@email.com" />
          <label htmlFor="si-pw">Mật khẩu <button type="button" className="au-link right" onClick={() => setTab("forgot")}>Quên mật khẩu?</button></label>{pw("si-pw", "current-password")}
          <button className="au-submit" disabled={busy}>{busy ? "Đang đăng nhập..." : edu ? `Đăng nhập với tư cách ${teacher ? "giảng viên" : "sinh viên"}` : "Đăng nhập"}</button>
        </form>
      )}
      {tab === "forgot" && (sent
        ? <ForgotSent email={form.email} onResend={() => actions.resetPassword(form.email)} />
        : <form onSubmit={submit(async () => { await actions.resetPassword(form.email); setSent(true); })}>
            <label htmlFor="fp-email">Email</label>
            <input id="fp-email" type="email" required autoFocus value={form.email} onChange={set("email")} placeholder="ban@email.com" />
            <button className="au-submit" disabled={busy || isDemo}>{isDemo ? "Chế độ demo không dùng mật khẩu" : busy ? "Đang gửi..." : "Gửi email đặt lại"}</button>
          </form>)}
      {tab === "signup" && !signupState.open && <div className="au-note">{signupState.why}</div>}
      {tab === "signup" && signupState.open && (
        <form onSubmit={submit(enter(async () => { if (isDemo) return actions.signUp(form.name, form.email); await actions.signUp(form.name, form.email, form.password); if (siteCfg.auth.sendVerify || teacher) backend.sendVerifyEmail?.(teacher ? "/giang-vien" : undefined).catch(() => {}); }))}>
          <label htmlFor="su-name2">Họ tên</label>
          <input id="su-name2" required autoFocus value={form.name} onChange={set("name")} placeholder="Tên hiển thị" />
          {teacher && <><label htmlFor="su-school">Trường đang công tác</label><input id="su-school" required value={form.school} onChange={set("school")} autoComplete="organization" placeholder="Ví dụ: Đại học Văn Lang" /><label htmlFor="su-dept">Khoa / bộ môn <small>Không bắt buộc</small></label><input id="su-dept" value={form.dept} onChange={set("dept")} /></>}
          <label htmlFor="su-email2">{teacher ? "Email công tác" : "Email"}</label>
          <input id="su-email2" type="email" autoComplete="email" required value={form.email} onChange={set("email")} placeholder="ban@email.com" />
          {!isDemo && <><label htmlFor="su-pw2">Mật khẩu (≥ 6 ký tự)</label>{pw("su-pw2", "new-password")}</>}
          {teacher && <p className="au-hint">ONTA xác minh hồ sơ trước khi mở trang giảng viên. Trang giảng viên miễn phí.</p>}
          <button className="au-submit" disabled={busy}>{busy ? "Đang tạo..." : teacher ? "Tạo tài khoản giảng viên" : "Tạo tài khoản"}</button>
        </form>
      )}
      {tab === "demo" && isDemo && (
        <div className="au-demo">{backend.demoUsers().filter(u => !edu || /giảng viên/i.test(u.hint || "") === teacher).map(u => (
          <button key={u.id} disabled={busy} onClick={() => { setBusy(true); enter(() => actions.signInDemo(u.id))().finally(() => setBusy(false)); }}>
            <Avatar name={u.name} id={u.id} size={34} /><span><b>{u.name}</b><small>{u.hint || u.email}</small></span><em>→</em>
          </button>))}
        </div>
      )}
      <div className="au-switch">
        {tab === "signup" || tab === "forgot"
          ? <>Đã có tài khoản? <button className="au-link" onClick={() => { setTab(isDemo ? "demo" : "signin"); setSent(false); }}>Đăng nhập</button></>
          : <>Chưa có tài khoản? <button className="au-link" onClick={() => setTab("signup")}>Tạo tài khoản</button>{isDemo && tab !== "demo" && <> · <button className="au-link" onClick={() => setTab("demo")}>Dùng thử</button></>}</>}
      </div>
    </div>
  );

  if (space === "work") {
    return (
      <div className="au au-work">
        <div className="au-work-grid" />
        <div className="au-work-in">
          <div className="au-work-side"><span className="pg-eyebrow">ONTA WORK</span><h2>{s.tagline}</h2><MiniWork /></div>
          {card}
        </div>
      </div>
    );
  }
  if (space === "family") {
    return (
      <div className="au au-fam">
        <span className="au-blob b1" /><span className="au-blob b2" />
        <div className="au-fam-in">
          <div className="au-fam-side"><span className="au-fam-emoji">🏡</span><h2>{s.tagline}</h2><MiniFamily /></div>
          {card}
        </div>
      </div>
    );
  }
  return (
    <div className="au au-edu">
      <aside className="au-edu-art">
        <img src={heroStudy} alt="" />
        <div className="au-edu-art-t"><span><Mark size={22} /> ONTA Education</span><h2>{s.tagline}</h2><M /></div>
      </aside>
      <main className="au-edu-main">{card}</main>
    </div>
  );
}

/* ---------- Bảng giá – theo thiết kế: hero · 3 thẻ gói · chọn gói nào · so sánh chi tiết · câu hỏi · chân trang ----------
   Nội dung chỉ ghi đúng những gì dùng được hôm nay (chạy bằng quy tắc, chưa phải AI); phần cần AI ghi riêng. */
// Câu hỏi bảng giá: quản lý trong Admin → FAQ (danh mục Bảng giá); mặc định ở src/lib/cms.js.


const PZ_ICON = {
  group: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6m2 9c0-2-1-4-3-5",
  layers: "M12 3 3 8l9 5 9-5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5",
  shield: "M12 3 5 6v6c0 4 3 7.5 7 9 4-1.5 7-5 7-9V6l-7-3Zm-3 9 2 2 4-4",
  bars: "M5 20V10m7 10V4m7 16v-7",
  card: "M3 6h18v12H3V6Zm0 4h18M7 15h4",
  spark: "M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18",
  cal: "M4 6h16v14H4V6Zm0 4h16M8 3v4m8-4v4",
  book: "M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 0-2 2V5Zm16 0a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2V5Z",
  trophy: "M8 4h8v5a4 4 0 0 1-8 0V4Zm-4 1h4v3a3 3 0 0 1-3-3Zm16 0h-4v3a3 3 0 0 0 3-3ZM12 13v4m-4 3h8",
  folder: "M3 6h6l2 2h10v11H3V6Z",
  chev: "m6 9 6 6 6-6",
  star: "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-11v6m0-9v.5",
  crown: "m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z"
};
const PzIc = ({ n, size = 20 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PZ_ICON[n]} /></svg>;

const CARDS = [
  { id: "free", badge: "★ Miễn phí", lead: "Quản lý công việc, giữ nhóm đi đúng tiến độ.", checks: PLAN_FREE, fit: "Bạn cần tổ chức bài tập, deadline và trách nhiệm của từng thành viên." },
  { id: "plus", badge: "Hỗ trợ cá nhân", lead: "Giúp thành viên làm bài và nhóm trưởng giảm công sức điều phối.", checks: [...PLAN_MEMBER, ...PLAN_LEADER], fit: "Bạn cần biết cách làm bài hoặc muốn giảm thời gian kiểm tra, nhắc việc." },
  { id: "pro", badge: "Cho cả nhóm", lead: "Từ yêu cầu đề bài đến bản báo cáo hoàn chỉnh.", checks: ["Toàn bộ Plus cho cả nhóm", ...PLAN_PRO.map(([t, d]) => `${t}: ${d}`)], fit: "Nhóm thực hiện tiểu luận, báo cáo hoặc đồ án cần lập kế hoạch và hoàn thiện bài nộp." }
];
const COMPARE = [
  ["folder", "Nền tảng quản lý nhóm", PLAN_FREE.map(x => [x, "free"])],
  ["book", "Trợ thủ thành viên", PLAN_MEMBER.map(x => [x, "plus"])],
  ["group", "Trợ thủ nhóm trưởng", PLAN_LEADER.map(x => [x, "plus"])],
  ["trophy", "Hoàn thiện bài nhóm", PLAN_PRO.map(([t]) => [t, "pro"])]
];
const RANK = { free: 0, plus: 1, pro: 2 };

export function PricingPage() {
  const { user, backend } = useApp();
  useEffect(() => { jt("pricing_view"); }, []);
  const checkoutOn = useFlag("checkout");
  const canBuy = (isPaymentEnabled || backend?.mode === "demo") && checkoutOn;
  const pc = useCms("pricing");
  const ICONS = ["group", "card", "spark", "cal", "shield"];
  const PRICING_FAQ = faqFor(useCms("faq"), "pricing").map((x, i) => [ICONS[i % ICONS.length], x.q, x.a]);
  const [open, setOpen] = useState(0);
  const [allFaq, setAllFaq] = useState(false);
  const scrollTo = id => () => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const start = user ? go(`/app/${getSpace()}`) : go("/auth/education?tab=signup");
  const buy = tier => e => { jt("plan_pick", { meta: tier }); return (user ? go(`/thanh-toan?tier=${tier}`) : go("/auth/education?tab=signup"))(e); };
  const cta = id => id === "free"
    ? <button className="pz-btn ghost" data-track="pricing_free" onClick={start}>{user ? "Vào ứng dụng →" : "Bắt đầu miễn phí →"}</button>
    : canBuy ? <button className={`pz-btn ${id}`} data-track={`pricing_${id}`} onClick={buy(id)}>{user ? `Nâng cấp ${TIERS[id].name} →` : `Khám phá ${TIERS[id].name} →`}</button>
      : <button className={`pz-btn ${id}`} disabled>Sắp mở thanh toán</button>;
  const faqs = allFaq ? PRICING_FAQ : PRICING_FAQ.slice(0, 4);
  const brandFooter = useSiteConfig().brand.footer;

  return (
    <div className="pg pg-pricing pz">
      <TopBar space="pricing" />

      <section className="pz-hero pg-wrap">
        <div className="pz-hero-t">
          <span className="pz-eyebrow">{pc.eyebrow}</span>
          <h1>{pc.title}</h1>
          <p className="pz-sub">{pc.sub}</p>
          {pc.desc && <p className="pz-desc">{pc.desc}</p>}
          <div className="pz-facts"><span><PzIc n="group" /> Plus theo người – dùng mọi nhóm</span><i>•</i><span><PzIc n="layers" /> Pro theo nhóm – cả nhóm dùng chung</span><i>•</i><span><PzIc n="shield" /> Dữ liệu an toàn</span></div>
          <div className="pz-hero-a"><button className="pz-btn dark" data-track="pricing_explore" onClick={scrollTo("pz-plans")}>Khám phá các gói →</button><button className="pz-btn outline" data-track="pricing_compare" onClick={scrollTo("pz-compare")}><PzIc n="bars" size={18} /> So sánh chi tiết</button></div>
        </div>
        <div className="pz-hero-art" aria-hidden="true"><img src="/art/pricing-hero.png" alt="" /></div>
      </section>

      <section className="pg-wrap pz-plans" id="pz-plans">
        <h2>Chọn gói phù hợp với bạn và nhóm</h2>
        <div className="pz-cards">
          {CARDS.map(c => {
            const t = TIERS[c.id];
            return (
              <div key={c.id} className={`pz-card ${c.id}`}>
                <div className="pz-card-h"><b>ONTA {t.name}</b><span className={`pz-badge ${c.id}`}><PzIc n={c.id === "free" ? "star" : c.id === "plus" ? "shield" : "crown"} size={14} /> {c.badge.replace("★ ", "")}</span></div>
                <div className="pz-price">{t.price ? <>{formatVnd(t.price)}<small> {t.per}</small>{c.id === "plus" ? <small className="pz-alt">hoặc {formatVnd(t.price4)}/4 tháng (~29.750đ/tháng)</small> : <small className="pz-alt"><s>{formatVnd(t.priceList)}</s> · giá ưu đãi 50 nhóm đầu · tối đa 15 người</small>}</> : <>0đ<small> /mãi mãi</small></>}</div>
                <p className="pz-who">{c.id === "free" ? "Miễn phí cho mọi người, mọi nhóm" : c.id === "plus" ? "1 người mua – dùng ở mọi nhóm bạn tham gia" : "Nhóm trưởng mua – cả nhóm dùng chung, gồm toàn bộ Plus"}</p>
                <p className="pz-lead"><PzIc n={c.id === "free" ? "shield" : c.id === "plus" ? "info" : "crown"} size={16} />{pc.planDesc?.[c.id] || c.lead}</p>
                <ul className="pz-checks">{c.checks.map(x => <li key={x}>{x}</li>)}</ul>
                <div className="pz-fit"><b><PzIc n="group" size={16} /> Phù hợp khi:</b><p>{c.fit}</p></div>
                {cta(c.id)}
              </div>
            );
          })}
        </div>
        <p className="pz-note">{pc.note || PLAN_NOTE}</p>
      </section>

      <section className="pg-wrap pz-pick">
        <h2>Nhóm bạn nên<br />chọn gói nào?</h2>
        {[["group", "Chỉ cần quản lý bài nhóm?", "free"], ["book", "Cần hỗ trợ viết phần bài, lưu nguồn?", "plus"], ["trophy", "Cần hoàn thiện và nộp bài nhóm chuyên nghiệp?", "pro"]].map(([ic, q, id]) => (
          <div key={id} className={`pz-pick-c ${id}`}><span className="pz-pick-ic"><PzIc n={ic} size={28} /></span><p>{q}</p>
            <button className={`pz-pill ${id}`} data-track={`pick_${id}`} onClick={id === "free" ? start : canBuy ? buy(id) : scrollTo("pz-plans")}>Chọn {TIERS[id].name}</button></div>
        ))}
      </section>

      <section className="pg-wrap pz-compare" id="pz-compare">
        <h2>So sánh chi tiết các gói</h2>
        <div className="pz-table-w">
          <table className="pz-table">
            <thead><tr><th>Tính năng</th>{["free", "plus", "pro"].map(id => <th key={id} className={id}><b>{TIERS[id].name}</b><small>{TIERS[id].price ? `${formatVnd(TIERS[id].price)}${TIERS[id].per}` : "0đ"}</small></th>)}</tr></thead>
            <tbody>
              {COMPARE.map(([ic, group, rows]) => [
                <tr key={group} className="pz-group"><td colSpan={4}><PzIc n={ic} size={18} /> {group}</td></tr>,
                ...rows.map(([name, need]) => (
                  <tr key={name}><td>{name}</td>{["free", "plus", "pro"].map(id => <td key={id} className={`pz-cell ${id}`}>{RANK[id] >= RANK[need] ? <span className="pz-yes" aria-label="Có">✓</span> : <span className="pz-no" aria-label="Không">–</span>}</td>)}</tr>
                ))
              ])}
              {(pc.compare || []).length > 0 && <tr className="pz-group"><td colSpan={4}>Thông tin thêm</td></tr>}
              {(pc.compare || []).map((r, i) => <tr key={`cms${i}`}><td>{r.f}</td>{["free", "plus", "pro"].map(j => <td key={j} className="pz-cell">{r[j] || "–"}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      </section>

      <section className="pg-wrap pz-faq" id="pz-faq">
        <div className="pz-faq-h"><h2>Câu hỏi thường gặp</h2>{PRICING_FAQ.length > 4 && <button className="pz-link" onClick={() => setAllFaq(a => !a)}>{allFaq ? "Thu gọn" : "Xem tất cả câu hỏi →"}</button>}</div>
        <div className="pz-faq-g">
          {faqs.map(([ic, q, a], i) => (
            <div key={q} className={`pz-q ${open === i ? "on" : ""}`}>
              <button onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}><span className="pz-q-ic"><PzIc n={ic} /></span><b>{q}</b><PzIc n="chev" size={18} /></button>
              {open === i && <p>{a}</p>}
            </div>
          ))}
        </div>
      </section>

      <footer className="pz-foot">
        <div className="pg-wrap pz-foot-in">
          <div><Logo height={30} /><p>Làm việc nhóm rõ ràng hơn.<br />Hoàn thành công việc chủ động hơn.</p></div>
          <div><b>Sản phẩm</b>{SPACE_IDS.map(id => <a key={id} href={`#/${id}`} onClick={go(`/${id}`)}>{SPACES[id].name}</a>)}<a href="#/bang-gia" onClick={go("/bang-gia")}>Bảng giá</a></div>
          <div><b>Hỗ trợ</b><a href="#/tro-giup" onClick={go("/tro-giup")}>Trung tâm trợ giúp</a><a href="#/huong-dan" onClick={go("/huong-dan")}>Hướng dẫn sử dụng</a><a href="#/dieu-khoan" onClick={go("/dieu-khoan")}>Điều khoản</a><a href="#/chinh-sach-bao-mat" onClick={go("/chinh-sach-bao-mat")}>Chính sách bảo mật</a><a href="#/demo" onClick={go("/demo")}>Xem demo có dữ liệu mẫu</a><a href="#pz-faq" onClick={e => { e.preventDefault(); scrollTo("pz-faq")(); }}>Câu hỏi thường gặp</a></div>
          <div><b>Tài khoản</b><a href="#/auth/education" onClick={go("/auth/education?tab=signin")}>Đăng nhập</a><a href="#/auth/education?tab=signup" onClick={go("/auth/education?tab=signup")}>Tạo tài khoản</a></div>
        </div>
        <div className="pg-wrap pz-copy">{brandFooter}</div>
      </footer>
    </div>
  );
}

/* ---------- Hướng dẫn demo 3 gói (dữ liệu trình diễn chỉ có ở chế độ demo) ---------- */
export const DEMO_SITE = "https://onta-demo.vercel.app";
const SAMPLE_NOTES = "Định giá thâm nhập là đặt giá **thấp** để nhanh chóng chiếm thị phần.\nĐịnh giá hớt váng đặt giá **cao** ngay khi ra mắt sản phẩm mới.\nKênh phân phối **trực tiếp** là bán thẳng từ nhà sản xuất tới người tiêu dùng.\nChiến lược **kéo** tập trung quảng cáo tới người tiêu dùng cuối.";
const DEMOS = [
  {
    tier: "free", title: "Free · Cứu tiến độ", group: "DEMO FREE · Báo cáo Kinh tế vi mô", go: "/projects/p_demo_free?tab=rescue",
    problem: "Còn 3 ngày tới deadline nhưng khối lượng còn khoảng 30 giờ – chia lại việc trong nhóm cũng không đủ; Lan đã 4 ngày không cập nhật.",
    steps: [
      ["Xem “Dự báo về đích” ở đầu trang", "ONTA cho biết nhóm về đích ngày nào và trễ bao nhiêu ngày – trước khi quá muộn."],
      ["Xem thẻ “Có đường nhanh hơn” (chia lại việc)", "ONTA thử giao lại / chia đôi việc giữa các thành viên – vẫn trễ, nên chuyển sang bước tiếp theo."],
      ["Kéo xuống thẻ “Chia lại việc vẫn chưa đủ…” → tab Cắt bớt phạm vi", "ONTA chọn sẵn 2 việc ưu tiên thấp (Thiết kế slide, Phụ lục) – việc quan trọng như Tổng hợp báo cáo không bị chọn – và cho thấy gác 2 việc này thì kịp hạn. Bấm “Tạm gác” – dự báo đổi sang kịp hạn ngay; việc gác nằm ở mục “Đang tạm gác”, đưa trở lại được."],
      ["(Nếu không muốn bỏ việc nào) tab “Xin gia hạn”", "Thư gửi Cô Thu Hạnh đã soạn sẵn từ tiến độ thật: phần đã xong, phần còn lại, ngày dự kiến xong. Bấm Sao chép."],
      ["Lên đầu trang, mục “Hôm nay nhóm cần làm gì?” → “Gửi bản tin vào Zalo”, “Nhắc tất cả”", "Bản tin tiến độ copy sẵn để dán vào nhóm; Lan (im lặng 4 ngày) nhận lời nhắc trong ONTA."]
    ],
    value: "Nhóm trưởng không phải tự tính, tự soạn: biết sớm sẽ trễ, có ngay 2 lối ra và lời nhắc đúng người."
  },
  {
    tier: "plus", title: "Plus · Bàn làm bài", group: "DEMO PLUS · Ôn thi Marketing căn bản", go: "/projects/p_demo_plus?tab=tasks",
    problem: "Được giao một phần bài nhưng không biết bắt đầu từ đâu, nguồn nằm rải rác, không biết đã đủ để gửi nhóm trưởng chưa.",
    steps: [
      ["Bấm việc “Viết mục 3.2 – Hành vi người tiêu dùng” → Mở Bàn làm bài", "Viết bài ngay trong nhiệm vụ, không phải mở ứng dụng khác."],
      ["Bấm “Tôi chưa có tài liệu” → tìm “quyết định mua” → Lưu vào nguồn", "Đoạn tài liệu thành nguồn có số [1]. Bấm “Chèn vào bài” để đưa vào bài kèm trích dẫn."],
      ["Bấm “Kiểm tra phần của tôi”", "Nhận 1 trong 3 kết quả, chỉ rõ chỗ còn thiếu. Viết “bổ sung sau” vào bài để thấy ONTA bắt được."],
      ["Trên một nguồn bạn tự thêm, bấm “Lưu vào kho nguồn nhóm”", "Cả nhóm tìm được nguồn đó trong Bàn làm bài của họ, không phải tìm lại từ đầu."],
      ["Bấm “Nộp phần bài”", "Bài đi theo đúng quy trình nộp – duyệt, nhóm trưởng đọc ngay trong ONTA."],
      ["Tab “Công cụ” → Ôn tập → “Hồ sơ ôn tập của tôi”", "10 câu, 3 chủ đề do nhóm góp. Bạn thấy “Chương 2 · STP” Chưa vững (20%), “Chương 1” đã Vững, 3 câu đang sai và 2 lỗi đã sửa."],
      ["Bấm “Luyện điểm yếu”", "ONTA chỉ đưa lại đúng các câu bạn từng sai và chủ đề yếu – trả lời đúng thì cuối bài báo “đã sửa được N lỗi sai trước đây”."],
      ["Tab “Ngân hàng câu hỏi” → “Tạo câu hỏi từ ghi chú”, dán đoạn mẫu bên dưới", "Mỗi **từ khoá** thành một câu hỏi điền khuyết, đáp án sai lấy từ các từ khoá khác – có ngay 4 câu mới."],
      ["Quay lại Hồ sơ → “Lên lịch ôn” chủ đề yếu trước ngày thi", "Buổi ôn hiện trong Việc của tôi, Lịch và chọn được trong Pomodoro."],
      ["Tab “Công cụ” → Thư viện → hỏi “định vị thương hiệu là gì”, rồi thử “lãi suất ngân hàng”", "Câu đầu ONTA chỉ đúng đoạn trong tài liệu kèm nguồn, gõ không dấu cũng ra. Câu sau ONTA nói rõ không tìm thấy, không đoán."],
      ["Trong Thư viện → “Sửa tài liệu”, dán: “Nhóm ko  làm dc phần này của của bạn ấy . kết quả sẽ gửi sau.”", "ONTA chỉ từng lỗi kèm lý do; bạn chấp nhận hoặc bỏ qua từng cái, bản gốc giữ nguyên."]
    ],
    sample: SAMPLE_NOTES,
    value: "Mỗi người ôn đúng chỗ mình yếu và kiểm tra được mình đã thật sự sửa lỗi hay chưa."
  },
  {
    tier: "pro", title: "Pro · Kiểm tra yêu cầu + Hoàn thiện đồ án", group: "DEMO PRO · Đồ án Thương mại điện tử", go: "/projects/p_demo_pro?tab=requirements",
    problem: "Đồ án sắp nộp: các phần đã xong nhưng không ai chắc bài đã đủ yêu cầu của đề, và nhóm trưởng phải tự ghép hồ sơ.",
    steps: [
      ["Tab “Hoàn thiện bài” → Yêu cầu đề bài", "6 yêu cầu tách từ đề của Cô Thu Hạnh: 2 Đạt, 1 Còn thiếu (khảo sát mới 30/50 người – đã giao Đạt bổ sung), 1 Cần xem lại, 2 Chưa kiểm."],
      ["Yêu cầu “Slide thuyết trình 12–15 trang” → bấm “Còn thiếu” → “Giao việc bổ sung” cho Lan", "Việc mới xuất hiện trong Bảng việc của nhóm và Việc của Lan; khi Lan nộp và bạn duyệt, ONTA nhắc kiểm tra lại yêu cầu."],
      ["Tab “Hoàn thiện bài” → Sẵn sàng nộp", "Số mục đã ổn và từng mục chưa ổn kèm tên người – ví dụ “Kế hoạch tài chính – Phương (chưa xong)”."],
      ["Sắp lại dàn ý bằng ↑ ↓ → “Ghép bài ra Word”", "File Word có bìa, mục lục, từng phần kèm link bài gốc, bảng đối chiếu yêu cầu, bảng đóng góp."],
      ["Tab “Bàn giao” → duyệt “Mô hình kinh doanh Canvas” → quay lại Hoàn thiện bài", "Số mục đã ổn tăng lên ngay."],
      ["Bảng việc → mở “Kế hoạch tài chính” của Phương → “Chuẩn bị bàn giao cứu bài”", "ONTA gom yêu cầu, bản nháp, 2 nguồn và phần còn thiếu thành hồ sơ. Chọn người tiếp nhận: bản nháp và nguồn đi theo, người đó không phải làm lại từ đầu."],
      ["Tab “Hoàn thiện bài” → Góp ý giảng viên, dán: “kế hoạch tài chính chưa rõ, nguồn yếu, khảo sát chưa đủ phiếu”", "ONTA tách 3 ý, gợi ý phần liên quan và người sửa. Bạn xác nhận, ONTA tạo việc sửa rồi theo dõi tới khi xong."],
      ["Tab “Công cụ” → Số liệu → “Tỷ lệ chuyển đổi từ khảo sát” → “Đổi giá trị” thành 3,2%", "ONTA tìm ra 2 việc đã gắn và bản nháp trong Thư viện còn số 2,5%. Bấm giao việc: Đạt và Phương nhận việc cập nhật, thẻ số liệu báo còn phần chưa cập nhật, lịch sử ghi lại lần đổi."]
    ],
    value: "Bài nộp đáp ứng đủ đề: thiếu ở đâu được giao đúng người sửa, và hồ sơ cuối gom sẵn trong một lần bấm."
  }
];

export function DemoGuide() {
  const { mode, actions, notify } = useApp();
  const isDemo = mode === "demo";
  const open = async d => {
    try { await actions.signInDemo("u_demo"); setSpace("education"); navigate(d.go); }
    catch { notify("Không vào được demo – thử bấm “Khôi phục dữ liệu mẫu” trong menu tài khoản.", "error"); }
  };
  const copySample = async () => { const ok = await copyText(SAMPLE_NOTES); notify(ok ? "Đã sao chép đoạn ghi chú mẫu." : "Không sao chép được.", ok ? "success" : "error"); };
  return (
    <div className="pg pg-demo">
      <TopBar space="demo" />
      <section className="pr-hero pg-wrap">
        <span className="pg-eyebrow">DEMO 3 GÓI</span>
        <h1>Thử từng gói với dữ liệu có sẵn</h1>
        <p>Mỗi gói một nhóm mẫu đúng tình huống mà gói đó giải quyết. Bạn là nhóm trưởng của cả 3 nhóm. Dữ liệu chỉ nằm trên trình duyệt của bạn – thử thoải mái, “Khôi phục dữ liệu mẫu” trong menu tài khoản để làm lại từ đầu.</p>
        {!isDemo && <div className="dg-warn">Bạn đang ở bản chạy thật (dữ liệu thật). Mở bản demo tại <a href={`${DEMO_SITE}/#/demo`}>{DEMO_SITE.replace("https://", "")}</a> để thử với dữ liệu mẫu.</div>}
      </section>
      <section className="pg-wrap dg-list">
        {DEMOS.map((d, i) => (
          <article key={d.tier} className={`dg-card ${d.tier}`}>
            <div className="dg-head">
              <span className={`tier-b ${d.tier}`}>{d.tier === "free" ? "Free" : d.tier === "plus" ? "Plus" : "Pro"}</span>
              <h2>{i + 1}. {d.title}</h2>
              <p><b>Nhóm mẫu:</b> {d.group}</p>
              <p className="dg-problem"><b>Tình huống:</b> {d.problem}</p>
              {isDemo && <button className="pg-btn solid lg" onClick={() => open(d)}>Vào demo →</button>}
            </div>
            <ol className="dg-steps">
              {d.steps.map(([doIt, see]) => <li key={doIt}><b>{doIt}</b><span>{see}</span></li>)}
            </ol>
            {d.sample && (
              <div className="dg-sample"><div><b>Đoạn ghi chú mẫu</b><button className="ac-link" onClick={copySample}>Sao chép</button></div><pre>{d.sample}</pre></div>
            )}
            <p className="pr-value"><b>Hiệu quả:</b> {d.value}</p>
          </article>
        ))}
      </section>
      <Foot />
    </div>
  );
}
