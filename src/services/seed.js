// Dữ liệu mẫu cho CHẾ ĐỘ DEMO. Ngày được tính tương đối so với hôm nay để luôn có tình huống cảnh báo.
import { addDays, todayStr } from "../lib/date.js";
import { untilMsOf } from "../lib/plans.js";

// Bản demo V4: dùng đúng tên nhân vật trong giao diện V4 (Long – nhóm trưởng; Bình, An, Chi – thành viên)
const V4 = Boolean(import.meta.env?.VITE_V4_DEMO);
export const DEMO_USERS = V4 ? [
  { id: "u_anh", name: "Long", email: "long@onta.demo", hint: "Nhóm trưởng · Marketing TMĐT" },
  { id: "u_phuong", name: "Bình", email: "binh@onta.demo", hint: "Thành viên · Marketing TMĐT" },
  { id: "u_dat", name: "An", email: "an@onta.demo", hint: "Thành viên" },
  { id: "u_lan", name: "Chi", email: "chi@onta.demo", hint: "Thành viên · giữ quỹ nhóm" },
  { id: "u_hanh", name: "Cô Thu Hạnh", email: "thuhanh@onta.demo", hint: "Giảng viên" },
  { id: "u_admin", name: "Quản trị ONTA", email: "admin@onta.demo", hint: "Tài khoản quản trị (demo)" }
] : [
  { id: "u_anh", name: "Ngọc Ánh", email: "ngocanh@uniplan.demo", hint: "Nhóm trưởng Marketing 01" },
  { id: "u_phuong", name: "Phương", email: "phuong@uniplan.demo", hint: "Thành viên" },
  { id: "u_dat", name: "Đạt", email: "dat@uniplan.demo", hint: "Nhóm trưởng Khởi nghiệp số" },
  { id: "u_lan", name: "Lan", email: "lan@uniplan.demo", hint: "Thành viên" },
  { id: "u_hanh", name: "Cô Thu Hạnh", email: "thuhanh@uniplan.demo", hint: "Giảng viên" },
  { id: "u_admin", name: "Quản trị ONTA", email: "admin@uniplan.demo", hint: "Tài khoản quản trị (demo)" }
];

// Dữ liệu demo cho gói theo nhóm + trang quản trị (chỉ chế độ demo, không bao giờ có trên Firebase thật).
export function buildDemoBilling() {
  const T = todayStr();
  const d = n => addDays(T, n);
  const now = new Date().toISOString();
  const by = { source: "admin", updatedBy: "u_admin", updatedAt: now };
  const m = (id, role) => { const u = DEMO_USERS.find(x => x.id === id); return { name: u.name, email: u.email, role }; };
  const wsId = "w_demo_work";
  const issue = (id, seq, title, status, priority, assigneeId, due) => [id, { id, kind: "issue", seq, title, status, priority, assigneeId, due: d(due), projectId: "", desc: "", createdAt: now, by: "u_anh" }];
  return {
    admins: { u_admin: true },
    billing: {
      project_p_mkt01: { tier: "plus", until: d(29), untilMs: untilMsOf(d(29)), kind: "project", targetId: "p_mkt01", ...by },
      project_p_ks: { tier: "pro", until: d(5), untilMs: untilMsOf(d(5)), kind: "project", targetId: "p_ks", ...by },
      [`workspace_${wsId}`]: { tier: "pro", until: d(90), untilMs: untilMsOf(d(90)), kind: "workspace", targetId: wsId, ...by }
    },
    adminLogs: [
      { id: "log_d1", adminId: "u_admin", adminEmail: "admin@uniplan.demo", targetId: "project_p_mkt01", targetEmail: "Marketing 01", action: "set_plus", detail: "Plus +30 ngày (demo)", at: now },
      { id: "log_d2", adminId: "u_admin", adminEmail: "admin@uniplan.demo", targetId: "project_p_ks", targetEmail: "Khởi nghiệp số", action: "set_pro", detail: "Pro – sắp hết hạn để xem cảnh báo (demo)", at: now }
    ],
    workspace: {
      id: wsId, type: "work", name: "Team Marketing (demo)", ownerId: "u_anh", memberIds: ["u_anh", "u_phuong", "u_lan"],
      members: { u_anh: m("u_anh", "owner"), u_phuong: m("u_phuong", "member"), u_lan: m("u_lan", "member") }, inviteCode: "DEMO01", createdAt: now
    },
    items: Object.fromEntries([
      issue("i_d1", 1, "Viết landing page chiến dịch", "doing", "high", "u_anh", 1),
      issue("i_d2", 2, "Thiết kế banner Facebook", "todo", "medium", "u_phuong", 3),
      issue("i_d3", 3, "Kịch bản video ngắn", "review", "urgent", "u_lan", 0)
    ])
  };
}

export function buildSeed() {
  const T = todayStr();
  const d = n => addDays(T, n);
  const at = (n, h = 9) => {
    const x = new Date(`${d(n)}T00:00:00`);
    x.setHours(h);
    return x.toISOString();
  };
  const users = Object.fromEntries(DEMO_USERS.map(u => [u.id, { id: u.id, name: u.name, email: u.email }]));
  const m = (id, role) => ({ name: users[id].name, email: users[id].email, role });

  const p1 = {
    id: "p_mkt01",
    name: V4 ? "Marketing TMĐT" : "Nhóm Marketing 01",
    course: "Marketing căn bản",
    description: "Thuyết trình giữa kỳ: Phân tích hành vi người tiêu dùng Gen Z",
    deadline: d(5),
    leaderId: "u_anh",
    memberIds: ["u_anh", "u_phuong", "u_dat", "u_lan", "u_hanh"],
    members: {
      u_anh: m("u_anh", "leader"),
      u_phuong: m("u_phuong", "member"),
      u_dat: m("u_dat", "member"),
      u_lan: m("u_lan", "member"),
      u_hanh: m("u_hanh", "teacher")
    },
    inviteCode: "MKT001",
    teacherCode: "GVMKT1",
    materials: [
      { id: "m1", name: "Đề bài & barem chấm điểm", url: "https://drive.google.com/", category: "Yêu cầu đề bài", addedBy: "u_anh", addedAt: at(-6) },
      { id: "m2", name: "Nội dung báo cáo (bản làm việc)", url: "https://docs.google.com/document/", category: "Bản làm việc", addedBy: "u_anh", addedAt: at(-6) },
      { id: "m3", name: "Slide thuyết trình", url: "https://www.canva.com/", category: "Thiết kế", addedBy: "u_lan", addedAt: at(-4) },
      { id: "m4", name: "Nghiên cứu Gen Z – Decision Lab", url: "https://scholar.google.com/", category: "Tài liệu tham khảo", addedBy: "u_phuong", addedAt: at(-5) }
    ],
    announcements: [
      {
        id: "an1", kind: "topic", pinned: true, by: "u_hanh", byName: "Cô Thu Hạnh", byRole: "teacher", at: at(-7, 8),
        title: "Đề tài thuyết trình giữa kỳ – Hành vi người tiêu dùng Gen Z",
        body: "Mỗi nhóm thuyết trình 15 phút + 5 phút hỏi đáp.\nYêu cầu: có khảo sát thực tế (≥ 30 người), phân tích ít nhất 2 mô hình hành vi, đề xuất 3 giải pháp marketing.\nBài nộp: slide + báo cáo Word, nộp trước buổi thuyết trình 1 ngày.",
        dueDate: d(4),
        links: [
          { id: "l1", name: "De_tai_giua_ky_MKT.pdf", url: "https://drive.google.com/file/d/de-tai-giua-ky/view" },
          { id: "l2", name: "Barem chấm điểm thuyết trình", url: "https://docs.google.com/spreadsheets/d/barem" }
        ]
      },
      {
        id: "an2", kind: "material", by: "u_hanh", byName: "Cô Thu Hạnh", byRole: "teacher", at: at(-5, 14),
        title: "Slide bài giảng chương 3 & tài liệu đọc thêm",
        body: "Các em đọc trước chương 3 (Hành vi người tiêu dùng) để áp dụng vào bài thuyết trình.",
        links: [
          { id: "l3", name: "Chuong3_Hanh_vi_NTD.pptx", url: "https://docs.google.com/presentation/d/chuong-3" },
          { id: "l4", name: "Báo cáo Gen Z Việt Nam 2025", url: "https://drive.google.com/file/d/genz-report/view" }
        ]
      },
      {
        id: "an3", kind: "notice", by: "u_hanh", byName: "Cô Thu Hạnh", byRole: "teacher", at: at(-1, 19),
        title: "Đổi phòng thuyết trình sang B204",
        body: "Buổi thuyết trình vẫn giữ nguyên giờ, chỉ đổi phòng sang B204. Các nhóm đến sớm 10 phút để kiểm tra máy chiếu.",
        links: []
      }
    ],
    finalSubmission: null,
    createdAt: at(-7),
    updatedAt: at(-1)
  };

  const p1Tasks = [
    {
      id: "t_m1", title: "Tìm tài liệu tham khảo", assigneeId: "u_anh", dueDate: d(-2), checkpointDate: d(-4),
      priority: "high", status: "approved", expectedOutput: "Danh sách ≥ 8 nguồn có link",
      handoffs: [{ id: "h1", url: "https://docs.google.com/document/", note: "Đã có 10 nguồn, xếp theo chủ đề", by: "u_anh", at: at(-3, 20) }],
      reviews: [{ id: "r1", decision: "approved", comment: "Ok, đủ nguồn", by: "u_anh", at: at(-2, 8) }]
    },
    {
      id: "t_m2", title: "Khảo sát 30 người tiêu dùng Gen Z", assigneeId: "u_dat", dueDate: d(-1), checkpointDate: d(-3),
      priority: "high", status: "doing", hours: 8, lastUpdateAt: at(-4, 20), expectedOutput: "File Google Sheets kết quả khảo sát (≥ 30 phản hồi)",
      checkins: [{ id: "c1", by: "u_dat", at: at(-4, 20), pct: 30, eta: d(-1), note: "Mới có 9 phản hồi" }],
      nudges: [{ id: "n1", by: "u_anh", at: at(-2, 9), level: 1 }]
    },
    {
      id: "t_m3", title: "Viết phần phân tích thị trường", assigneeId: "u_phuong", dueDate: d(1), checkpointDate: d(-1),
      priority: "high", status: "doing", hours: 6, lastUpdateAt: at(-1, 21), expectedOutput: "Mục 2 trong Google Docs (≥ 2 trang)",
      checkins: [{ id: "c2", by: "u_phuong", at: at(-1, 21), pct: 50, eta: d(1), note: "Xong phần quy mô thị trường" }],
      checklist: [
        { id: "k1", text: "Quy mô thị trường", done: true },
        { id: "k2", text: "Xu hướng tiêu dùng Gen Z", done: true },
        { id: "k3", text: "Phân tích 3 đối thủ", done: false },
        { id: "k4", text: "Kết luận & nguồn trích dẫn", done: false }
      ]
    },
    {
      id: "t_m4", title: "Tổng hợp số liệu & biểu đồ", assigneeId: "u_lan", dueDate: d(2), checkpointDate: d(1),
      priority: "medium", status: "help", hours: 4, lastUpdateAt: at(-1, 9), dependsOn: ["t_m2"], helpNote: "Chưa có số liệu khảo sát từ Đạt nên chưa vẽ biểu đồ được",
      expectedOutput: "3 biểu đồ chèn vào báo cáo"
    },
    {
      id: "t_m5", title: "Viết kịch bản thuyết trình", assigneeId: "u_phuong", dueDate: d(3), checkpointDate: d(1),
      priority: "medium", status: "submitted", hours: 4, lastUpdateAt: at(-1, 22), expectedOutput: "Kịch bản nói cho 4 người",
      handoffs: [{ id: "h2", url: "https://docs.google.com/document/", note: "Em viết xong bản 1, chị xem giúp", by: "u_phuong", at: at(-1, 22) }]
    },
    {
      id: "t_m6", title: "Thiết kế slide", assigneeId: "u_lan", dueDate: d(3), checkpointDate: d(2),
      priority: "medium", status: "todo", hours: 6, lastUpdateAt: at(-1, 9), dependsOn: ["t_m3", "t_m4"], expectedOutput: "Link Canva bản hoàn chỉnh"
    },
    {
      id: "t_m7", title: "Luyện tập thuyết trình", assigneeId: "all", dueDate: d(5), checkpointDate: "",
      priority: "high", status: "todo", hours: 2, expectedOutput: "Tập dượt ít nhất 1 lần trước buổi thuyết trình"
    }
  ];

  const p2 = {
    id: "p_ks",
    name: "Nhóm Khởi nghiệp số",
    course: "Khởi nghiệp & Đổi mới sáng tạo",
    description: "Dự án cuối kỳ: xây dựng ý tưởng sản phẩm số cho sinh viên",
    deadline: d(14),
    leaderId: "u_dat",
    memberIds: ["u_dat", "u_anh", "u_phuong"],
    members: { u_dat: m("u_dat", "leader"), u_anh: m("u_anh", "member"), u_phuong: m("u_phuong", "member") },
    inviteCode: "KSO123",
    teacherCode: "GVKS01",
    materials: [{ id: "m5", name: "Google Drive – Tài liệu nhóm", url: "https://drive.google.com/", category: "Bản làm việc", addedBy: "u_dat", addedAt: at(-3) }],
    announcements: [
      {
        id: "an4", kind: "deadline", by: "u_dat", byName: "Đạt", byRole: "leader", at: at(-2, 21),
        title: "Thầy giao: nộp bản kế hoạch kinh doanh (Business Model Canvas)",
        body: "Chuyển tiếp từ nhóm Zalo lớp: Thầy yêu cầu mỗi nhóm nộp 1 bản Business Model Canvas, file PDF, đặt tên Nhom_TenNhom_BMC.pdf.",
        dueDate: d(7),
        links: [{ id: "l5", name: "Mẫu Business Model Canvas", url: "https://www.canva.com/templates/business-model-canvas" }]
      }
    ],
    finalSubmission: null,
    createdAt: at(-4),
    updatedAt: at(-1)
  };

  const p2Tasks = [
    {
      id: "t_k1", title: "Xác định vấn đề khách hàng", assigneeId: "u_dat", dueDate: d(-1), checkpointDate: d(-2),
      priority: "high", status: "approved", hours: 3, expectedOutput: "Problem statement 1 trang",
      handoffs: [{ id: "h3", url: "https://docs.google.com/document/", note: "", by: "u_dat", at: at(-2, 15) }],
      reviews: [{ id: "r2", decision: "approved", comment: "", by: "u_dat", at: at(-2, 16) }]
    },
    {
      id: "t_k2", title: "Bảng khảo sát nhu cầu", assigneeId: "u_anh", dueDate: d(2), checkpointDate: d(0),
      priority: "medium", status: "changes", hours: 3, lastUpdateAt: at(-1, 10), expectedOutput: "Google Form ≥ 10 câu",
      handoffs: [{ id: "h4", url: "https://forms.google.com/", note: "Bản đầu tiên", by: "u_anh", at: at(-1, 10) }],
      reviews: [{ id: "r3", decision: "changes", comment: "Thêm câu hỏi về mức giá sẵn sàng chi trả nhé", by: "u_dat", at: at(-1, 18) }]
    },
    {
      id: "t_k3", title: "Phân tích đối thủ", assigneeId: "u_anh", dueDate: d(4), checkpointDate: d(2),
      priority: "medium", status: "doing", hours: 5, lastUpdateAt: at(-1, 15), expectedOutput: "Bảng so sánh 3 đối thủ",
      checkins: [{ id: "c3", by: "u_anh", at: at(-1, 15), pct: 40, eta: d(3), note: "Xong 2/3 đối thủ" }]
    },
    {
      id: "t_k4", title: "Thiết kế prototype", assigneeId: "u_phuong", dueDate: d(9), checkpointDate: d(6),
      priority: "high", status: "todo", hours: 8, lastUpdateAt: at(-2, 20), dependsOn: ["t_k3"], expectedOutput: "Link Figma có thể bấm thử"
    }
  ];

  const norm = (pid, list) => Object.fromEntries(list.map(t => [t.id, {
    description: "", dependsOn: [], handoffs: [], reviews: [], helpNote: "", ...t,
    projectId: pid, createdAt: at(-5), updatedAt: at(-1)
  }]));

  return {
    version: 2,
    annSeeded: true,
    users,
    projects: { [p1.id]: p1, [p2.id]: p2 },
    tasks: { [p1.id]: norm(p1.id, p1Tasks), [p2.id]: norm(p2.id, p2Tasks) },
    activity: {
      [p1.id]: [
        { id: "a1", at: at(-1, 22), by: "u_phuong", byName: "Phương", text: "đã bàn giao \"Viết kịch bản thuyết trình\"" },
        { id: "a2", at: at(-1, 9), by: "u_lan", byName: "Lan", text: "báo cần hỗ trợ \"Tổng hợp số liệu & biểu đồ\"" },
        { id: "a3", at: at(-2, 8), by: "u_anh", byName: "Ngọc Ánh", text: "đã duyệt \"Tìm tài liệu tham khảo\"" }
      ],
      [p2.id]: [
        { id: "a4", at: at(-1, 18), by: "u_dat", byName: "Đạt", text: "yêu cầu sửa \"Bảng khảo sát nhu cầu\"" }
      ]
    },
    personal: {
      u_anh: {
        pe1: { id: "pe1", title: "Ôn thi giữa kỳ Kinh tế vi mô", type: "Ôn thi", level: "Khó", dueDate: d(3), hours: 6, done: false },
        pe2: { id: "pe2", title: "Nộp bài tập cá nhân Tiếng Anh", type: "Bài tập", level: "Dễ", dueDate: d(0), hours: 2, done: false }
      }
    },
    invites: {
      MKT001: { projectId: p1.id, role: "member" },
      GVMKT1: { projectId: p1.id, role: "teacher" },
      KSO123: { projectId: p2.id, role: "member" },
      GVKS01: { projectId: p2.id, role: "teacher" }
    }
  };
}
