// Ở Tổng quan nhóm Free: cho thấy rõ Pro có 5 công cụ gì, dùng khi nào – "Xem thử" + nâng cấp (nhóm trưởng).
// Nhóm đã Pro: không hiện danh sách (công cụ ở tab Hoàn thiện bài), chỉ nhắc nhóm trưởng gia hạn khi còn ≤ 7 ngày.
import { navigate } from "../lib/router.js";
import { daysUntil } from "../lib/date.js";
import { track as jt } from "../lib/tracker.js";

const dm = d => (d ? d.slice(8, 10) + "/" + d.slice(5, 7) : "");

export const PRO_TOOLS = [
  { id: "requirements", icon: "📋", name: "Kiểm tra đề bài", when: "Dán đề / rubric → biết yêu cầu nào bài chưa đáp ứng, giao việc bổ sung đúng người", tab: "requirements" },
  { id: "rescue", icon: "🛟", name: "Cứu nhiều phần cùng lúc", when: "Nhiều phần cùng chậm → duyệt 1 phương án, ONTA gửi việc tới từng người", tab: "rescue" },
  { id: "feedback", icon: "✍️", name: "Sửa theo góp ý giảng viên", when: "Dán góp ý → thành việc sửa cho đúng người; bàn giao khi có người bỏ dở", tab: "feedback" },
  { id: "studio", icon: "📦", name: "Sẵn sàng nộp & xuất hồ sơ", when: "Kiểm tra bài đủ điều kiện nộp chưa, xuất Word: bìa, mục lục, từng phần, bảng đóng góp", tab: "studio" },
  { id: "facts", icon: "🔢", name: "Sổ số liệu chung", when: "Đổi một số liệu → tìm chỗ còn dùng số cũ và giao việc cập nhật", tab: "facts" }
];

export default function ProPanel({ project, role, plan }) {
  const pro = plan?.tier === "pro" && !plan.personal;
  const open = t => { jt("pro_tool_open", { meta: `${t.id}-preview` }); navigate(`/projects/${project.id}?tab=${t.tab}`); };
  const left = plan?.until ? daysUntil(plan.until) : null;
  const leader = role === "leader";

  // Nhóm đã Pro: công cụ nằm ở tab Hoàn thiện bài – không lặp danh sách ở Tổng quan; chỉ nhắc nhóm trưởng khi sắp hết hạn.
  if (pro) {
    if (!leader || left === null || left > 7) return null;
    return (
      <p className="prp-renew" role="status">👑 Pro của nhóm còn <b>{Math.max(0, left)} ngày</b> (đến {dm(plan.until)}).
        <button className="prp-link" onClick={() => navigate(`/thanh-toan?tier=pro&group=${project.id}`)}>Gia hạn</button></p>
    );
  }

  return (
    <section className="prp prp-free" aria-label="Công cụ Pro">
      <div className="prp-h">
        <div><b>👑 Pro mở thêm 5 công cụ hoàn thiện bài nhóm</b><span>Nhóm đang dùng <b>Free</b>. Pro gắn theo nhóm – nhóm trưởng mua, mọi thành viên dùng chung (đã gồm Plus).</span></div>
        {leader ? <button className="btn btn-primary btn-small" onClick={() => { jt("pro_panel_upgrade"); navigate(`/thanh-toan?tier=pro&group=${project.id}`); }}>Nâng nhóm lên Pro · 139.000đ/4 tháng</button>
          : <button className="btn btn-outline btn-small" onClick={() => navigate("/bang-gia")}>Xem bảng giá</button>}
      </div>
      <ul className="prp-grid">
        {PRO_TOOLS.map(t => (
          <li key={t.id}><button onClick={() => open(t)}><i aria-hidden="true">{t.icon}</i><span><b>{t.name}</b><small>{t.when}</small></span><em>Xem thử</em></button></li>
        ))}
      </ul>
      {!leader && <p className="prp-note">Muốn dùng? Nhờ nhóm trưởng nâng nhóm lên Pro – cả nhóm dùng chung.</p>}
    </section>
  );
}
