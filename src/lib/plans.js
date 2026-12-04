// Gói dịch vụ ONTA (xem docs/GOI_DICH_VU.md).
// Education: Plus là gói CÁ NHÂN (billing/user_<uid>) – người mua dùng Plus ở mọi nhóm học tập mình tham gia;
// Pro gắn theo NHÓM (billing/project_<pid>) – nhóm trưởng mua, mọi thành viên dùng chung (Pro đã gồm Plus).
// Work / Family: gói gắn theo workspace (billing/workspace_<id>).
// Dữ liệu ở billing/{billingWorkspaceId} – chỉ admin (sau này: máy chủ thanh toán) được ghi.
import { addDays, daysUntil, todayStr } from "./date.js";

// Chủ sở hữu ONTA: luôn là admin (theo UID, hoặc email đã xác minh). Phải khớp với isOwner() trong firestore.rules.
export const OWNER_UIDS = ["gmXrJXEAmchTTgce1PQILmLV4lN2"]; // lephuong7112006@gmail.com
export const OWNER_EMAILS = ["lephuong7112006@gmail.com"];
export const isOwnerEmail = email => OWNER_EMAILS.includes(String(email || "").toLowerCase());

export const TIERS = {
  free: {
    id: "free", name: "Free", rank: 0, price: 0, tagline: "Quản lý nhóm minh bạch, không bỏ sót việc.",
    audience: "Sinh viên học cá nhân và làm bài tập nhóm.",
    value: "Tổ chức việc học, quản lý nhóm minh bạch, biết trước nhóm có kịp hạn không và xử lý khi sắp trễ.",
    items: [
      "Quản lý bài tập cá nhân và nhóm, lịch và deadline",
      "Tạo nhóm, giao việc có đầu ra, nộp minh chứng – nhóm trưởng duyệt",
      "Theo dõi đóng góp từng người, in bảng đóng góp",
      "Cứu tiến độ đầy đủ: cảnh báo sớm có minh chứng, hồ sơ cứu, bàn giao có xác nhận, chia lại việc, cắt bớt phạm vi, thư xin gia hạn",
      "Nhật ký đóng góp có minh chứng, phản hồi ghi công, xuất báo cáo Word",
      "Pomodoro, đếm ngược kỳ thi, lên lịch ôn, tính GPA và mục tiêu điểm",
      "Không gian Work và Family"
    ]
  },
  plus: {
    id: "plus", name: "Plus", rank: 1, price: 29000, tagline: "Nhận việc khó, có công cụ để bắt đầu và làm ra bài.",
    audience: "Thành viên nhận phần bài khó, chưa biết bắt đầu từ đâu hoặc chưa có nguồn.",
    value: "Mở đúng phần bài bạn được giao: có dàn ý, lưu nguồn và trích dẫn, tự kiểm tra trước khi nộp; khi kẹt có kế hoạch làm tiếp từng ngày."
  },
  pro: {
    id: "pro", name: "Pro", rank: 2, price: 79000, tagline: "Không để trưởng nhóm phải tự gánh việc sửa và hoàn thiện bài chung.",
    audience: "Trưởng nhóm cần đưa cả nhóm tới bản nộp cuối, kể cả khi có người bỏ dở.",
    value: "Khi nhóm thiếu người, thiếu nội dung hoặc bài bị yêu cầu sửa, ONTA giúp tiếp nhận công việc, phát hiện thiếu sót và đưa cả nhóm đến bản nộp cuối."
  }
};
export const tierOf = id => TIERS[id] || TIERS.free;

// Trạng thái công bố: live = đang hoạt động, beta = thử nghiệm (dùng được, chưa có AI), soon = sắp phát triển, later = phát triển sau, hidden = không công bố.
export const STATUS_LABEL = { live: "Đang hoạt động", beta: "Thử nghiệm", dev: "Đang phát triển", soon: "Sắp phát triển", later: "Phát triển sau" };
// Mỗi dòng mô tả: [nội dung, "now" = dùng được ngay | "soon" = đang làm | "ai" = khi có AI]
// extra: công cụ kèm theo, không phải giá trị chính của gói (docs/GOI_DICH_VU.md)
export const FEATURES = [
  // ===================== PLUS – cho thành viên làm phần bài của mình =====================
  { id: "rescue_assist", tier: "plus", order: 1, status: "live", name: "Cứu phần bài đang kẹt (Rescue Assist)",
    what: "Dùng khi bạn bấm “Gặp khó khăn” ở một việc. Ngay trong hồ sơ cứu, ONTA chỉ ra phần bài còn thiếu gì và lên lịch làm tiếp cho bạn.",
    bullets: [["Thấy dàn ý phần của mình: ý nào đã có trong bản nháp (✓), ý nào còn thiếu", "now"], ["Nhận kế hoạch làm tiếp có ngày cụ thể tới trước hạn, theo đúng lý do bạn kẹt (thiếu nguồn, bị yêu cầu sửa…)", "now"], ["Biết ý nào chưa có nguồn phù hợp; tự kiểm tra 6 tiêu chí trước khi nộp", "now"], ["Lưu kế hoạch vào hồ sơ để nhóm trưởng theo dõi; đo được bạn mất bao lâu từ lúc báo kẹt tới lúc nộp", "now"]] },
  { id: "work_desk", tier: "plus", order: 2, status: "beta", name: "Bàn làm bài – viết phần của mình có nguồn",
    what: "Mở từ việc được giao hoặc từ Tài liệu chung. Viết, lưu nguồn, chèn trích dẫn và tự kiểm tra ở cùng một chỗ.",
    bullets: [["Bấm “Gợi ý dàn ý” → có dàn ý theo đề tài và loại phần (Mở đầu, Thực trạng, Giải pháp, Kết luận…)", "now"], ["Lưu nguồn (tên, tác giả, năm, đoạn trích) → chèn trích dẫn [1], tự tạo danh mục tài liệu tham khảo APA", "now"], ["Bấm “Khung bản nháp” → ghép đúng đoạn trích từ nguồn bạn đã lưu vào từng ý; ý chưa có nguồn để trống, không bịa nguồn", "now"], ["Tự kiểm tra: độ dài, chỗ còn trống, bám dàn ý, có trích dẫn, câu quá dài → “Sẵn sàng gửi duyệt” hoặc “Cần bổ sung”", "now"], ["Hỏi ONTA về bài nhóm (“Phần nào chưa xong?”, “Ai đang trễ?”) – trả lời từ dữ liệu nhóm", "now"], ["Đọc hiểu đề tài, tìm nguồn thật trên mạng, viết nháp có dấu vết nguồn", "ai"]] },
  { id: "study_engine", tier: "plus", order: 6, status: "beta", extra: true, name: "Ôn thi cả nhóm (Exam Mission)",
    what: "Cả nhóm góp câu hỏi chung, mỗi người làm bài chẩn đoán và ôn đúng phần mình còn yếu.",
    bullets: [["Ngân hàng câu hỏi chung của nhóm, câu nào cũng ghi rõ lấy từ tài liệu nào", "now"], ["Dán ghi chú, đánh dấu từ khoá **như thế này** → tự tạo câu hỏi điền khuyết", "now"], ["Làm bài chẩn đoán → biết chủ đề nào mình chưa vững; làm sai thì xem giải thích theo nguồn và luyện lại đúng câu đó", "now"], ["Chủ đề yếu tự thành việc ôn trước ngày thi, hiện trong Lịch và Pomodoro", "now"], ["Tải file tài liệu, ONTA tự tạo câu hỏi kèm đoạn trích căn cứ", "ai"]] },
  { id: "document_repair", tier: "plus", order: 7, status: "beta", extra: true, name: "Rà lỗi trình bày trước khi nộp",
    what: "Dán bài vào, ONTA đánh dấu từng chỗ nên sửa và nói lý do; bạn tự chọn sửa hay bỏ qua, bản gốc được giữ.",
    bullets: [["Bắt lỗi khoảng trắng, dấu câu, viết tắt, lặp từ, quên viết hoa đầu câu", "now"], ["Chỉ ra câu quá dài, văn nói, thiếu dấu đóng ngoặc, câu bị trùng khi ghép bài", "now"], ["Chấp nhận / bỏ qua từng đề xuất, giữ nguyên bản gốc", "now"], ["Viết lại câu diễn đạt chưa rõ", "ai"]] },
  { id: "library", tier: "plus", order: 8, status: "beta", extra: true, name: "Thư viện tài liệu nhóm – hỏi là tìm đúng đoạn",
    what: "Cả nhóm góp tài liệu vào một chỗ; gõ câu hỏi bằng lời thường, ONTA chỉ ra đúng đoạn và nguồn.",
    bullets: [["Tài liệu chung của nhóm, sắp theo chủ đề, ghi rõ nguồn", "now"], ["Hỏi bằng câu thường, gõ không dấu cũng được – ONTA chỉ ra đúng đoạn trong tài liệu", "now"], ["Không tìm thấy thì nói rõ là không có, không đoán", "now"], ["Tóm tắt câu trả lời từ nhiều đoạn; đọc trực tiếp file PDF, Word", "ai"]] },
  // ===================== PRO – cho nhóm trưởng đưa cả nhóm tới bản nộp cuối =====================
  { id: "rescue_mission", tier: "pro", order: 3, status: "live", name: "Cứu nhiều phần cùng lúc (Rescue Mission)",
    what: "Dùng khi bài nộp chung đang nguy cơ vì nhiều phần cùng chậm. Nhóm trưởng duyệt một phương án, ONTA gửi việc tới từng người và theo dõi tới khi xong.",
    bullets: [["ONTA gom các việc nguy cơ cao, hồ sơ cứu đang mở và việc đang chặn việc khác", "now"], ["Mỗi việc có phương án kèm lý do: giữ người làm + hỗ trợ / bàn giao cho ai / tạm gác / duyệt ngay", "now"], ["Nhóm trưởng sửa và duyệt một lần → ONTA gửi yêu cầu; bàn giao chỉ có hiệu lực khi người nhận đồng ý", "now"], ["Theo dõi Mission #M-001: x/y việc đã xong; chỉ kết thúc khi từng việc được duyệt đạt, tạm gác hoặc đóng có lý do", "now"]] },
  { id: "group_delivery", tier: "pro", order: 4, status: "beta", name: "Bàn giao và hoàn thiện bài nhóm",
    what: "Khi có người bỏ dở hoặc bài bị góp ý, Pro giúp chọn đúng người nhận, không mất phần đã làm và sửa đúng chỗ.",
    bullets: [["Đề xuất người nhận bàn giao phù hợp: từng làm việc tương tự đã được duyệt, còn thời gian, đã hỗ trợ chính việc này (chỉ là đánh giá, không bảo đảm)", "now"], ["Tự điền hồ sơ bàn giao từ bài đang viết: phần đã xong, ý còn thiếu, yêu cầu chưa đáp ứng", "now"], ["Dán góp ý của giảng viên → thành việc sửa giao cho đúng người", "now"], ["Ghép các phần ra file Word, đánh số lại trích dẫn, kèm bảng lỗi cuối", "now"], ["Nhận xét trước khi nhóm trưởng duyệt: chỉ đúng chỗ còn dang dở, thiếu nguồn, lệch phạm vi", "now"], ["Đọc hiểu nội dung, phát hiện số liệu mâu thuẫn giữa các phần", "ai"]] },
  { id: "ai_planning", tier: "pro", order: 4.5, status: "beta", name: "Lập kế hoạch từ đề bài & chốt bộ khung chung",
    what: "Dán đề bài và rubric: ONTA tách yêu cầu, dựng dàn ý tổng có liên kết giữa các phần, tạo việc và mốc nháp; cả nhóm xác nhận bộ khung trước khi làm.",
    bullets: [["Tách đề bài thành mục tiêu, nội dung bắt buộc, phương pháp, quy cách, căn cứ – điều đề không nói thì ghi “chưa rõ”, không tự bịa", "now"], ["Dàn ý tổng: phần nào cần kết quả của phần nào, đầu ra chuyển tiếp, ưu tiên theo rubric", "now"], ["Kiểm tra kế hoạch bằng logic: không quá hạn, mốc nháp trước hạn, không phụ thuộc vòng tròn, không trùng việc, yêu cầu nào cũng có người làm", "now"], ["Mỗi thành viên thấy phần của mình, phải chờ ai, ai chờ mình – đồng ý hoặc đề nghị điều chỉnh trước khi viết", "now"]] },
  { id: "requirement_checker", tier: "pro", order: 5, status: "beta", name: "Kiểm tra bài có đáp ứng đề bài",
    what: "Dán đề bài / rubric, ONTA tách thành từng yêu cầu và cho biết yêu cầu nào đã có bằng chứng trong bài, yêu cầu nào còn thiếu.",
    bullets: [["Dán đề bài, rubric (hoặc mở thẳng đề tài giảng viên đăng) → tách thành danh sách yêu cầu sửa được", "now"], ["Gắn mỗi yêu cầu với việc và bài nộp làm bằng chứng", "now"], ["Yêu cầu còn thiếu → tạo việc bổ sung cho đúng người → nộp → nhóm trưởng duyệt → kiểm tra lại", "now"], ["Bảng đối chiếu yêu cầu – bằng chứng, sao chép được để đưa vào báo cáo", "now"], ["Đọc bài làm và tự đối chiếu với từng yêu cầu", "ai"]] },
  { id: "project_studio", tier: "pro", order: 9, status: "beta", name: "Kiểm tra sẵn sàng nộp và xuất hồ sơ đồ án",
    what: "Trước ngày nộp, một trang cho biết bài đã đủ điều kiện nộp chưa và xuất hồ sơ hoàn chỉnh.",
    bullets: [["Kiểm tra sẵn sàng nộp: việc đã duyệt, minh chứng, yêu cầu đề bài, đóng góp – mục nào chưa ổn chỉ thẳng tới việc và người cần xử lý", "now"], ["Sắp dàn ý báo cáo từ các phần đã duyệt", "now"], ["Xuất hồ sơ đồ án ra Word: bìa, mục lục, từng phần, bảng yêu cầu, bảng đóng góp", "now"], ["Phát hiện trùng lặp, chưa nhất quán giữa các phần; tạo slide PowerPoint", "ai"]] },
  { id: "change_control", tier: "pro", order: 10, status: "beta", extra: true, name: "Sổ số liệu chung – đổi một số, biết chỗ cần sửa",
    what: "Ghi các số liệu nhóm dùng chung; khi một số thay đổi, ONTA tìm chỗ còn dùng số cũ và giao việc cập nhật.",
    bullets: [["Sổ số liệu chung: giá trị, nguồn, phần nào đang dùng", "now"], ["Đổi một số → tìm việc, bài nộp, tài liệu trong ONTA còn dùng số cũ", "now"], ["Giao việc cập nhật đúng người, theo dõi tới khi xong; lưu ai đổi, khi nào, vì sao", "now"], ["Đọc file báo cáo, slide để tìm chỗ bị ảnh hưởng", "ai"]] }
];
export const publicFeatures = () => FEATURES.filter(f => f.status !== "hidden").sort((a, b) => a.order - b.order);

/** Định danh chung cho đối tượng được nâng cấp: nhóm học tập (Education) hoặc workspace (Work / Family). */
export const billingWorkspaceId = (kind, id) => `${kind === "project" ? "project" : kind === "user" ? "user" : "workspace"}_${id}`;
/** Loại lưu trong billing.kind: project | user | workspace. */
export const billingKind = kind => (kind === "project" ? "project" : kind === "user" ? "user" : "workspace");
/** Gói cá nhân (Plus) của một người. */
export const personalBillingId = uid => `user_${uid}`;

/**
 * Quyền thực tế của một người trong một nhóm học tập: Pro của nhóm (gồm cả Plus) > Plus cá nhân > gói cũ của nhóm.
 * personal: true khi quyền Plus đến từ gói cá nhân.
 */
export function combinePlans(groupSub, personalSub, today = todayStr()) {
  const g = effectivePlan(groupSub, today);
  const p = effectivePlan(personalSub, today);
  if (g.tier === "pro") return g;
  if (p.tier !== "free") return { ...p, tier: "plus", personal: true };
  return g;
}

/** Gói đang có hiệu lực: Plus/Pro còn hiệu lực tới hết ngày `until`, sau đó về Free (không mất dữ liệu). */
export function effectivePlan(sub, today = todayStr()) {
  if ((sub?.tier === "plus" || sub?.tier === "pro") && sub.until && daysUntil(sub.until, today) >= 0) {
    return { tier: sub.tier, until: sub.until, daysLeft: daysUntil(sub.until, today) };
  }
  return { tier: "free", until: null, daysLeft: null, expired: sub?.tier === "plus" || sub?.tier === "pro" };
}

/** Quyền dùng tính năng: gói đủ hạng VÀ tính năng đã mở (hoạt động hoặc thử nghiệm). */
export function canUse(featureId, plan) {
  const f = FEATURES.find(x => x.id === featureId);
  return Boolean(f && (f.status === "live" || f.status === "beta") && tierOf(plan?.tier).rank >= tierOf(f.tier).rank);
}

/** Gia hạn: cùng hạng và còn hạn thì cộng tiếp từ ngày hết hạn; đổi hạng hoặc đã hết hạn thì tính từ hôm nay. */
export function extendUntil(sub, tier, days, today = todayStr()) {
  const cur = effectivePlan(sub, today);
  return cur.tier === tier ? addDays(cur.until, days) : addDays(today, days - 1);
}

/** Số liệu tổng quan cho trang quản trị. */
export function groupStats(groups, plans, today = todayStr()) {
  const eff = groups.map(g => effectivePlan(plans[g.bid], today));
  return {
    total: groups.length,
    plus: eff.filter(p => p.tier === "plus").length,
    pro: eff.filter(p => p.tier === "pro").length,
    expiring: eff.filter(p => p.tier !== "free" && p.daysLeft <= 7).length
  };
}

/** Thời điểm hết hạn (hết ngày `until`) dạng số – quy tắc Firestore so sánh với request.time. */
export const untilMsOf = until => (until ? new Date(`${until}T23:59:59`).getTime() : 0);

export const formatVnd = n => `${n.toLocaleString("vi-VN")}đ`;
