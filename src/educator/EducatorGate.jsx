// Cửa vào trang giảng viên: chưa có hồ sơ → điền hồ sơ · đang chờ → màn chờ xác minh · bị từ chối → gửi lại · đã duyệt → EducatorApp.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { Logo } from "../components/Brand.jsx";
import { Field, Ic } from "./bits.jsx";
import { takeForm } from "./role.js";
import EducatorApp from "./EducatorApp.jsx";
import "./educator.css";

function ProfileForm({ old, onSend }) {
  const { user } = useApp(), [d, setD] = useState({ name: old?.name || user.name || "", school: old?.school || "", dept: old?.dept || "" }), [err, setErr] = useState({}), [busy, setBusy] = useState(false);
  const set = k => e => { setD({ ...d, [k]: e.target.value }); setErr({ ...err, [k]: "" }); };
  const submit = async e => {
    e.preventDefault();
    const bad = { ...(d.name.trim() ? {} : { name: "Nhập họ tên của bạn." }), ...(d.school.trim() ? {} : { school: "Nhập trường đang công tác." }) };
    if (Object.keys(bad).length) return setErr(bad);
    setBusy(true); await onSend(d); setBusy(false);
  };
  return (
    <form onSubmit={submit} noValidate>
      <Field id="gp-n" label="Họ tên" error={err.name}><input id="gp-n" value={d.name} onChange={set("name")} autoComplete="name" /></Field>
      <Field id="gp-s" label="Trường đang công tác" error={err.school}><input id="gp-s" value={d.school} onChange={set("school")} autoComplete="organization" placeholder="Ví dụ: Đại học Văn Lang" /></Field>
      <Field id="gp-d" label="Khoa / bộ môn" hint="Không bắt buộc"><input id="gp-d" value={d.dept} onChange={set("dept")} /></Field>
      <button className="gv-btn pri wide" disabled={busy}>{busy ? "Đang gửi…" : "Gửi hồ sơ xác minh"}</button>
    </form>
  );
}

export default function EducatorGate() {
  const { user, educator, backend, actions, setEduMode, notify } = useApp(), auto = useRef(false), [sent, setSent] = useState(false), [edit, setEdit] = useState(false);
  const send = async d => {
    try { await backend.requestEducator(user, { name: d.name.trim().slice(0, 80), school: d.school.trim().slice(0, 120), dept: (d.dept || "").trim().slice(0, 120) }); setEdit(false); }
    catch (e) { notify(e?.message || "Chưa gửi được hồ sơ. Hãy thử lại.", "error"); }
  };
  // Vừa đăng ký với tư cách giảng viên: hồ sơ đã điền ở màn đăng ký, gửi luôn
  useEffect(() => { if (educator || auto.current) return; const f = takeForm(user.email); if (f) { auto.current = true; send(f); } }, [educator]); // eslint-disable-line react-hooks/exhaustive-deps
  if (educator?.status === "approved") return <EducatorApp />;
  const student = () => { setEduMode("student"); navigate("/"); };
  const wait = educator?.status === "pending" && !edit, no = educator?.status === "rejected";
  return (
    <div className="gv gv-gate"><main>
      <Logo height={30} />
      {wait ? (
        <>
          <h1>Hồ sơ đang chờ xác minh</h1>
          <p>ONTA kiểm tra để bảo đảm chỉ giảng viên mới xem được tiến độ của sinh viên. Trang này tự mở khi hồ sơ được duyệt.</p>
          <ol className="gv-steps">
            <li className="ok"><Ic n="check" s={16} /><span><b>Đã gửi hồ sơ</b><small>{educator.name} · {educator.school}{educator.dept && ` · ${educator.dept}`}</small></span></li>
            {backend.mode !== "demo" && <li className={user.emailVerified ? "ok" : "now"}><Ic n={user.emailVerified ? "check" : "clock"} s={16} /><span><b>{user.emailVerified ? "Đã xác minh email" : "Xác minh email"}</b><small>{user.email}</small>
              {!user.emailVerified && <span className="gv-row"><button className="gv-link" onClick={() => backend.sendVerifyEmail("/giang-vien").then(() => { setSent(true); notify("Đã gửi email xác minh.", "success"); }, e => notify(e.message, "error"))}>{sent ? "Gửi lại email" : "Gửi email xác minh"}</button><button className="gv-link" onClick={async () => { const u = await backend.refreshAuth?.().catch(() => null); if (u?.emailVerified) await send(educator); else notify("Email chưa được xác minh. Hãy mở link trong hộp thư.", "error"); }}>Tôi đã bấm link</button></span>}</span></li>}
            <li className="now"><Ic n="clock" s={16} /><span><b>ONTA duyệt hồ sơ</b><small>Bạn không cần làm gì thêm ở bước này.</small></span></li>
          </ol>
          <div className="gv-row mid"><button className="gv-btn" onClick={() => setEdit(true)}>Sửa hồ sơ</button><button className="gv-btn" onClick={student}>Dùng trang sinh viên trong lúc chờ</button></div>
        </>
      ) : (
        <>
          <h1>{no ? "Hồ sơ chưa được duyệt" : "Hồ sơ giảng viên"}</h1>
          <p>{no ? `${educator.reason || "ONTA chưa xác minh được thông tin của bạn."} Bạn có thể sửa và gửi lại.` : "ONTA dùng thông tin này để xác minh bạn là giảng viên. ONTA Educator miễn phí."}</p>
          <ProfileForm old={educator} onSend={send} />
          <button className="gv-link" onClick={edit ? () => setEdit(false) : student}>{edit ? "Quay lại" : "Tôi là sinh viên"}</button>
        </>
      )}
      <button className="gv-link out" onClick={() => { actions.signOut(); navigate("/"); }}>Đăng xuất</button>
    </main></div>
  );
}
