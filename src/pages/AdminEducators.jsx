// Admin 2.6 – duyệt hồ sơ giảng viên (educators/{uid}). Chỉ Super Admin / Operations; firestore.rules chặn riêng.
import { useEffect, useState } from "react";
import { formatDateTime } from "../lib/date.js";
import "../educator/educator.css";

const ST = { pending: ["Chờ duyệt", "gv-tag warn"], approved: ["Đã duyệt", "gv-tag ok"], rejected: ["Từ chối", "gv-tag bad"] };

export default function AdminEducators({ backend, me }) {
  const [list, setList] = useState(null), [err, setErr] = useState(""), [f, setF] = useState("pending"), [busy, setBusy] = useState("");
  useEffect(() => backend.adminWatchEducators?.(setList, () => { setList([]); setErr("Không đọc được danh sách. Vai trò của bạn có thể chưa có quyền này."); }), [backend]);
  const act = async (u, status) => {
    const reason = status === "rejected" ? window.prompt(`Lý do gửi cho ${u.name}:`, "Chưa xác minh được nơi công tác. Vui lòng dùng email của trường.") : "";
    if (reason === null) return;
    setBusy(u.id); setErr("");
    try { await backend.adminSetEducator(me, u.id, status, reason); } catch (e) { setErr(e.message); }
    setBusy("");
  };
  const n = k => (list || []).filter(x => k === "all" || x.status === k).length, rows = (list || []).filter(x => f === "all" || x.status === f);
  return (
    <>
      <div className="cc-h"><div><h1>Duyệt giảng viên</h1><p>Chỉ tài khoản được duyệt mới tạo được lớp và xem tiến độ các nhóm. Kiểm tra họ tên, trường và email công tác trước khi duyệt.</p></div></div>
      <div className="gv-chips solo">{[["pending", "Chờ duyệt"], ["approved", "Đã duyệt"], ["rejected", "Từ chối"], ["all", "Tất cả"]].map(([k, t]) => <button key={k} className={f === k ? "on" : ""} aria-pressed={f === k} onClick={() => setF(k)}>{t}<em>{n(k)}</em></button>)}</div>
      {err && <p className="gv-err" role="alert">{err}</p>}
      <div className="gv-admin">{list === null ? <p className="gv-soft">Đang tải…</p> : !rows.length ? <p className="gv-soft">Không có hồ sơ nào ở mục này.</p> : rows.map(u => (
        <article key={u.id}><div><b>{u.name}</b><small>{u.school}{u.dept ? ` · ${u.dept}` : ""}</small><small>{u.email} · {u.emailVerified ? "email đã xác minh" : "email chưa xác minh"} · gửi {formatDateTime(u.at)}</small>{u.status === "rejected" && u.reason && <small>Lý do: {u.reason}</small>}</div>
          <span className={ST[u.status]?.[1]}>{ST[u.status]?.[0]}</span>
          <div className="gv-row">{u.status !== "rejected" && <button className="gv-btn" disabled={busy === u.id} onClick={() => act(u, "rejected")}>{u.status === "approved" ? "Thu hồi quyền" : "Từ chối"}</button>}{u.status !== "approved" && <button className="gv-btn pri" disabled={busy === u.id} onClick={() => act(u, "approved")}>Duyệt</button>}</div></article>))}</div>
    </>
  );
}
