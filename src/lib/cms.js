// ONTA CMS (Admin V5.0 – mục VI): nội dung công khai sửa được trong Admin, không cần sửa mã nguồn cho thay đổi nhỏ.
// Dữ liệu: cms/{key} = bản ĐÃ XUẤT BẢN (ai cũng đọc) · cmsDrafts/{key} = bản nháp, trạng thái, lịch sử phiên bản (chỉ admin)
// · cmsMedia/{id} = Media Library. Chưa xuất bản lần nào → website dùng nội dung mặc định dưới đây (chính là nội dung đang chạy).
// Quy trình: Bản nháp → Chờ duyệt → Đã xuất bản. Nội dung pháp lý / giá (sensitive) chỉ Super Admin xuất bản, có kiểm tra bổ sung.

export const CMS_STATUS = { draft: "Bản nháp", review: "Chờ duyệt", published: "Đã xuất bản" };
export const MAX_VERSIONS = 20;

/** Trang công khai mỗi mục hiển thị ở đâu (dùng cho xem trước desktop / mobile). */
export const CMS_PAGES = [
  { key: "home", area: "pages", name: "Trang chủ", desc: "Tiêu đề, nội dung giới thiệu, nút kêu gọi (CTA), hình ảnh", route: "/" },
  { key: "about", area: "pages", name: "Giới thiệu", desc: "Nội dung về ONTA", route: "/gioi-thieu" },
  { key: "pricing", area: "pages", name: "Bảng giá", desc: "Mô tả và bảng so sánh các gói (chỉ phần hiển thị)", route: "/bang-gia", sensitive: true },
  { key: "seo", area: "pages", name: "SEO Content", desc: "Meta title, description, ảnh chia sẻ của từng trang", route: "/" },
  { key: "faq", area: "faq", name: "FAQ", desc: "Thêm, sửa, xoá mềm, ẩn / hiện, sắp xếp", route: "/tro-giup" },
  { key: "help", area: "faq", name: "Trung tâm trợ giúp", desc: "Bài hướng dẫn và danh mục", route: "/tro-giup" },
  { key: "announcements", area: "notices", name: "Thông báo", desc: "Tạo, lên lịch, xuất bản, thu hồi", route: "/" },
  { key: "terms", area: "notices", name: "Điều khoản sử dụng", desc: "Chỉnh sửa và lưu lịch sử phiên bản", route: "/dieu-khoan", sensitive: true },
  { key: "privacy", area: "notices", name: "Chính sách quyền riêng tư", desc: "Nội dung, ngày hiệu lực và lịch sử", route: "/chinh-sach-bao-mat", sensitive: true }
];
export const CMS_KEYS = CMS_PAGES.map(p => p.key);
export const pageOf = key => CMS_PAGES.find(p => p.key === key);
export const SEO_PAGES = [["home", "Trang chủ"], ["pricing", "Bảng giá"], ["about", "Giới thiệu"], ["help", "Trợ giúp"], ["terms", "Điều khoản"], ["privacy", "Quyền riêng tư"]];
export const FAQ_CATS = [["home", "Trang chủ"], ["pricing", "Bảng giá"], ["help", "Trung tâm trợ giúp"]];

const PRIVACY = `## 1. Thông tin tài khoản
Khi đăng ký, ONTA lưu **tên hiển thị và email** để bạn đăng nhập, để thành viên trong nhóm nhận ra nhau và để gửi email nhắc việc (bạn tắt được trong Cài đặt). Mật khẩu do Firebase Authentication (Google) quản lý – ONTA không đọc và không lưu mật khẩu.
## 2. Dữ liệu bạn tạo trong nhóm
Nhóm, công việc, bài viết trong Tài liệu chung, nguồn tham khảo, tệp, bình luận, hồ sơ cứu tiến độ và nhật ký đóng góp được lưu để nhóm làm việc. **Chỉ thành viên của nhóm** xem được – quyền được kiểm tra trên máy chủ, không chỉ ẩn trên giao diện. Biết mã mời chưa đủ: người nhập mã phải được nhóm trưởng **đồng ý** mới thành thành viên. Nhóm trưởng có thể **khoá nhóm**, **đổi mã** và **xoá thành viên** bất cứ lúc nào. Trang quản trị của ONTA không hiển thị nội dung bài của nhóm.
## 3. Ghi nhận cách bạn dùng ONTA
Để biết người dùng gặp khó ở bước nào và sửa cho tốt hơn, ONTA tự ghi (lưu trong hệ thống của ONTA, không gửi cho công ty quảng cáo hay công cụ phân tích bên ngoài):
- Các mốc sử dụng: vào web, mở trang (đường dẫn đã bỏ mã nhóm / mã việc), đăng ký, đăng nhập, tạo hoặc tham gia nhóm, tạo việc, xem bảng giá, thanh toán, các bước cứu tiến độ.
- Tên các nút chính được bấm (do ONTA đặt sẵn), mã lỗi kỹ thuật nếu có.
- Mã phiên ngẫu nhiên, loại thiết bị (điện thoại / máy tính), nguồn vào web (ví dụ Google, Facebook, truy cập trực tiếp), và mã tài khoản nếu bạn đã đăng nhập.
**ONTA không ghi:** nội dung bài, tên nhóm, email, mật khẩu, những gì bạn gõ vào ô nhập, và không ghi lại màn hình của bạn.
## 4. Thanh toán
Bạn chuyển khoản qua ngân hàng của mình bằng mã QR; ONTA không nhận và không lưu số thẻ hay thông tin đăng nhập ngân hàng. Khi tiền vào, dịch vụ SePay báo cho ONTA mã giao dịch, số tiền, ngày giờ và nội dung chuyển khoản để ONTA bật gói cho đúng nhóm. Nội dung chuyển khoản có thể chứa tên người chuyển do ngân hàng tự thêm.
## 5. Biểu mẫu yêu cầu công khai (ONTA Work)
Khi bạn gửi yêu cầu qua link biểu mẫu của một doanh nghiệp dùng ONTA Work, ONTA lưu tên công ty / khách hàng, email hoặc số điện thoại, nội dung, hạn mong muốn và link bạn điền. **Chỉ thành viên workspace của doanh nghiệp đó** xem được, để kiểm tra và liên hệ lại; bài gửi không tự thành công việc. Bạn không cần tạo tài khoản ONTA.
## 6. Lưu trên trình duyệt
ONTA lưu một số lựa chọn trên chính trình duyệt của bạn (không gian đang dùng, chế độ xem, mã phiên ngẫu nhiên) để giữ trải nghiệm liền mạch. Xoá dữ liệu trình duyệt sẽ xoá các lựa chọn này.
## 7. Ai xem được và lưu ở đâu
Dữ liệu lưu trên Firebase (Google Cloud) và website chạy trên Vercel. Quản trị viên ONTA xem được thông tin tài khoản, các mốc sử dụng ở mục 3, đơn thanh toán và góp ý bạn gửi – mọi thao tác quản trị trên tài khoản (khoá, mở lại, thu hồi đăng nhập) đều được ghi nhật ký. ONTA không bán và không chia sẻ dữ liệu cho bên thứ ba để quảng cáo.
## 8. Trợ lý ONTA và AI
Hiện tại trợ lý chạy bằng quy tắc trên dữ liệu nhóm, **không gửi nội dung của bạn tới dịch vụ AI nào**. Nếu sau này ONTA tích hợp AI, trước lần dùng đầu tiên bạn sẽ được báo rõ tài liệu gửi tới đâu, để làm gì, lưu bao lâu – và chỉ tài liệu bạn chọn mới được xử lý.
## 9. Quyền của bạn
Bạn có thể sửa tên, tắt email nhắc việc trong Cài đặt, xoá bài và tài liệu của mình, rời nhóm. Muốn xem, xuất hoặc xoá toàn bộ dữ liệu tài khoản, hãy gửi yêu cầu qua nút **?** → **Góp ý / báo lỗi** → loại **Tài khoản**; quản trị viên sẽ xử lý và phản hồi.`;

const TERMS = `## 1. Phạm vi
ONTA là dự án phát triển bởi nhóm sinh viên, cung cấp công cụ lập kế hoạch cho học nhóm (Education), công việc (Work) và gia đình (Family). Khi tạo tài khoản, bạn đồng ý với các điều khoản dưới đây.
## 2. Tài khoản
Bạn chịu trách nhiệm giữ bí mật mật khẩu và mọi hoạt động trên tài khoản của mình. Không dùng ONTA để lưu nội dung vi phạm pháp luật hoặc xâm phạm quyền của người khác.
## 3. Nội dung của nhóm
Nội dung bạn tạo thuộc về bạn và nhóm của bạn. ONTA chỉ lưu và hiển thị nội dung đó cho thành viên được nhóm chấp nhận.
## 4. Gói trả phí
Gói Plus / Pro tính theo nhóm. Giá thu tiền là giá hiển thị khi tạo mã QR thanh toán. Hết hạn gói, nhóm trở về Free và không mất dữ liệu.
## 5. Thay đổi điều khoản
Khi điều khoản thay đổi, ONTA cập nhật ngày hiệu lực ở đầu trang này.`;

const ABOUT = `## ONTA là gì?
ONTA giúp mọi kế hoạch có một nơi duy nhất: học nhóm không chạy deadline, team làm việc không rơi việc, cả nhà không quên việc nhà.
## Ba không gian, một tài khoản
- **Education** – nhóm học tập: phân công, bàn giao, duyệt và cứu tiến độ.
- **Work** – nhóm nhỏ / doanh nghiệp: bảng việc, yêu cầu khách hàng, báo cáo.
- **Family** – gia đình: việc nhà, đi chợ, lịch chung.
## Ai làm ONTA?
ONTA là dự án phát triển bởi nhóm sinh viên. Mọi góp ý gửi qua nút **?** → **Góp ý / báo lỗi**.`;

const HOME_FAQ = [
  ["Có mất phí không?", "Không. Cả ba không gian đều miễn phí cho cá nhân, nhóm học tập, nhóm nhỏ và gia đình."],
  ["Một tài khoản dùng được cả ba không gian?", "Được. Đăng ký một lần, bấm nút chuyển không gian ở góc trái là sang Education, Work hoặc Family – không đăng nhập lại."],
  ["Dữ liệu các không gian có bị lẫn nhau không?", "Không. Nhóm học tập, workspace công việc và nhà của bạn là ba nơi lưu riêng; chỉ thành viên của từng nơi mới xem được."],
  ["Mời người khác vào bằng cách nào?", "Mỗi nhóm / workspace / nhà có một mã mời 6 ký tự. Gửi mã qua Zalo, người nhận đăng nhập rồi nhập mã là vào."]
];
const PRICING_FAQ = [
  ["ONTA tính phí theo người hay theo nhóm?", "Plus tính theo người: 39.000đ/tháng hoặc 119.000đ/4 tháng (~29.750đ/tháng), dùng Plus ở mọi nhóm học tập mình tham gia – làm nhóm trưởng 3 môn vẫn chỉ trả 1 lần, thành viên thường cũng tự mua được. Pro tính theo nhóm: 179.000đ/nhóm/4 tháng (50 nhóm đầu chỉ 139.000đ), nhóm tối đa 15 người dùng chung – mỗi bạn khoảng 12.000–36.000đ cho cả học kỳ, và Pro đã gồm toàn bộ Plus. Giá đã gồm VAT 10%."],
  ["Thanh toán như thế nào?", "Bấm nâng cấp, chọn gói (Plus cho bạn, hoặc Pro cho nhóm bạn làm trưởng) và số tháng (1, 3 hoặc 6) → ONTA tạo mã QR chuyển khoản có sẵn số tiền và nội dung. Quét bằng app ngân hàng bất kỳ; khi tiền vào, gói tự bật, thường trong 1 phút. Còn hạn mà gia hạn thì thời gian được cộng nối tiếp."],
  ["Trợ lý ONTA có phải trí tuệ nhân tạo không?", "Hiện tại chưa. Mọi tính năng ghi “Có ngay” chạy bằng quy tắc trên chính dữ liệu nhóm bạn nhập: không gọi AI, không tạo nguồn mới, câu nào không hiểu thì nói rõ. Các mục ghi “Khi có AI” (tìm nguồn thật, đọc file PDF/Word, viết nháp có dấu vết nguồn) chưa dùng được; khi có, ONTA sẽ công bố hạn mức sử dụng."],
  ["Hết hạn gói thì sao?", "Bạn (hoặc nhóm) trở về gói Free, giữ nguyên toàn bộ tính năng miễn phí. Bài, nguồn, hồ sơ cứu tiến độ và nhật ký đóng góp không bị xoá chỉ vì ngừng trả tiền. Trước khi hết hạn 3 ngày, người mua thấy lời nhắc gia hạn."],
  ["Tài liệu của nhóm có an toàn không?", "Chỉ thành viên trong nhóm xem được bài và tài liệu của nhóm; quyền được kiểm tra trên máy chủ. Trước lần dùng AI đầu tiên (khi có), ONTA sẽ nói rõ tài liệu được gửi tới đâu, để làm gì và lưu bao lâu."]
];
const HELP = [
  ["start", "Tạo nhóm và mời thành viên", "## Tạo nhóm\nĐăng ký → chọn **Education** → **Nhóm của tôi** → **Tạo nhóm**. Người tạo là nhóm trưởng.\n## Mời thành viên\nGửi **mã mời 6 ký tự** cho cả nhóm. Ai nhập mã sẽ hiện ở tab **Thành viên** → bấm **Đồng ý** nếu đúng người."],
  ["start", "Giao việc và bàn giao", "## Giao việc\nNhóm trưởng tạo việc, chọn người làm và hạn.\n## Bàn giao\nNgười làm mở việc của mình → **Bàn giao** kèm kết quả. Nhóm trưởng **Duyệt** hoặc **Yêu cầu sửa**."],
  ["rescue", "Cứu tiến độ khi trễ hạn", "Một thành viên mở việc của mình → **Gặp khó khăn** → chọn lý do. Nhóm trưởng vào tab **Cứu tiến độ** → **Bàn giao công việc** cho người khác; người nhận tick xác nhận rồi bấm **Tiếp nhận**."],
  ["account", "Tài khoản và dữ liệu", "Muốn xem, xuất hoặc xoá dữ liệu tài khoản: nút **?** → **Góp ý / báo lỗi** → loại **Tài khoản**."]
];

const id = (p, i) => `${p}${i + 1}`;
export const DEFAULTS = {
  home: { pill: "Một tài khoản · ba không gian", heroTitle: "Mọi kế hoạch.", heroHighlight: "Một nơi duy nhất.", heroSub: "Học nhóm không chạy deadline, team làm việc không rơi việc, cả nhà không quên việc nhà. Mỗi không gian một cách làm – cùng chung một tài khoản.", ctaLabel: "Bắt đầu miễn phí →", ctaLink: "/auth/education?tab=signup", heroImage: "" },
  about: { title: "Giới thiệu ONTA", intro: "Một tài khoản cho việc học, việc làm và việc nhà.", body: ABOUT, image: "" },
  pricing: { eyebrow: "BẢNG GIÁ ONTA", title: "Mọi gói đều làm nhóm được.", sub: "Gói cao hơn giúp nhóm giải quyết những công việc khó hơn.", desc: "Từ phân công nhiệm vụ, theo dõi tiến độ đến hỗ trợ làm bài và hoàn thiện bản nộp, ONTA đồng hành cùng nhóm trong từng giai đoạn.", planDesc: { free: "", plus: "", pro: "" }, compare: [], note: "" },
  seo: { pages: Object.fromEntries(SEO_PAGES.map(([k]) => [k, { title: "", description: "", image: "" }])) },
  faq: { items: [...HOME_FAQ.map(([q, a], i) => ({ id: id("h", i), q, a, cat: "home", hidden: false, deleted: false, order: i })), ...PRICING_FAQ.map(([q, a], i) => ({ id: id("p", i), q, a, cat: "pricing", hidden: false, deleted: false, order: i }))] },
  help: { cats: [{ id: "start", name: "Bắt đầu" }, { id: "rescue", name: "Cứu tiến độ" }, { id: "account", name: "Tài khoản" }], articles: HELP.map(([cat, title, body], i) => ({ id: id("a", i), cat, title, body, hidden: false, deleted: false, order: i })) },
  announcements: { items: [] },
  terms: { title: "Điều khoản sử dụng", effectiveDate: "2026-11-17", body: TERMS },
  privacy: { title: "Chính sách bảo mật", effectiveDate: "2026-11-16", body: PRIVACY }
};

const plain = v => v && typeof v === "object" && !Array.isArray(v);
/** Gộp nội dung đã xuất bản lên mặc định (trường thiếu → lấy mặc định). */
// Câu trả lời mặc định cũ (gói theo nhóm) → câu mới (Plus cá nhân, Pro theo nhóm). Chỉ thay khi nội dung còn y nguyên bản cũ.
const FAQ_UPDATES = {
  "Plus tính theo người: bạn mua một lần (29.000đ/tháng) là dùng Plus ở mọi nhóm học tập mình tham gia – làm nhóm trưởng 3 môn vẫn chỉ trả 1 lần, thành viên thường cũng tự mua được. Pro tính theo nhóm: nhóm trưởng mua (79.000đ/tháng), mọi thành viên trong nhóm đó dùng chung, và Pro đã gồm toàn bộ Plus.": "Plus tính theo người: 39.000đ/tháng hoặc 119.000đ/4 tháng (~29.750đ/tháng), dùng Plus ở mọi nhóm học tập mình tham gia – làm nhóm trưởng 3 môn vẫn chỉ trả 1 lần, thành viên thường cũng tự mua được. Pro tính theo nhóm: 179.000đ/nhóm/4 tháng (50 nhóm đầu chỉ 139.000đ), nhóm tối đa 15 người dùng chung – mỗi bạn khoảng 12.000–36.000đ cho cả học kỳ, và Pro đã gồm toàn bộ Plus. Giá đã gồm VAT 10%.",
  "Theo từng nhóm học tập. Khi nhóm trưởng nâng cấp, mọi thành viên trong nhóm đó dùng chung quyền của gói – không phải mỗi người mua riêng. Gói nào cũng làm nhóm được; gói cao hơn giúp nhóm giải quyết việc khó hơn.": "Plus tính theo người: 39.000đ/tháng hoặc 119.000đ/4 tháng (~29.750đ/tháng), dùng Plus ở mọi nhóm học tập mình tham gia – làm nhóm trưởng 3 môn vẫn chỉ trả 1 lần, thành viên thường cũng tự mua được. Pro tính theo nhóm: 179.000đ/nhóm/4 tháng (50 nhóm đầu chỉ 139.000đ), nhóm tối đa 15 người dùng chung – mỗi bạn khoảng 12.000–36.000đ cho cả học kỳ, và Pro đã gồm toàn bộ Plus. Giá đã gồm VAT 10%.",
  "Nhóm trưởng bấm nâng cấp, chọn nhóm, gói và số tháng (1, 3 hoặc 6) → ONTA tạo mã QR chuyển khoản có sẵn số tiền và nội dung. Quét bằng app ngân hàng bất kỳ; khi tiền vào, gói tự bật cho cả nhóm, thường trong 1 phút. Còn hạn mà gia hạn thì thời gian được cộng nối tiếp.": "Bấm nâng cấp, chọn gói (Plus cho bạn, hoặc Pro cho nhóm bạn làm trưởng) và số tháng (1, 3 hoặc 6) → ONTA tạo mã QR chuyển khoản có sẵn số tiền và nội dung. Quét bằng app ngân hàng bất kỳ; khi tiền vào, gói tự bật, thường trong 1 phút. Còn hạn mà gia hạn thì thời gian được cộng nối tiếp.",
  "Nhóm trở về gói Free, giữ nguyên toàn bộ tính năng miễn phí. Bài, nguồn, hồ sơ cứu tiến độ và nhật ký đóng góp không bị xoá chỉ vì ngừng trả tiền. Trước khi hết hạn 3 ngày, nhóm trưởng thấy lời nhắc gia hạn.": "Bạn (hoặc nhóm) trở về gói Free, giữ nguyên toàn bộ tính năng miễn phí. Bài, nguồn, hồ sơ cứu tiến độ và nhật ký đóng góp không bị xoá chỉ vì ngừng trả tiền. Trước khi hết hạn 3 ngày, người mua thấy lời nhắc gia hạn."
};

export function mergeContent(key, content) {
  const d = DEFAULTS[key] || {};
  if (!plain(content)) return structuredClone(d);
  const out = structuredClone(d);
  for (const [k, v] of Object.entries(content)) out[k] = plain(v) && plain(d[k]) ? { ...d[k], ...v } : v;
  if (key === "faq" && Array.isArray(out.items)) out.items = out.items.map(x => (x && FAQ_UPDATES[x.a] ? { ...x, a: FAQ_UPDATES[x.a] } : x));
  return out;
}

// ---------- Văn bản có định dạng tối giản (an toàn: không chèn HTML) ----------
/** "## Tiêu đề", "- gạch đầu dòng", "**đậm**", dòng thường = đoạn văn. */
export function parseRich(text = "") {
  const blocks = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("## ")) blocks.push({ t: "h", text: line.slice(3) });
    else if (/^[-•] /.test(line)) { const last = blocks[blocks.length - 1]; if (last?.t === "ul") last.items.push(line.slice(2)); else blocks.push({ t: "ul", items: [line.slice(2)] }); }
    else blocks.push({ t: "p", text: line });
  }
  return blocks;
}
/** Tách **đậm** thành các đoạn [{b: bool, s: string}]. */
export function boldParts(s = "") { return String(s).split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(x => (x.startsWith("**") && x.endsWith("**") ? { b: true, s: x.slice(2, -2) } : { b: false, s: x })); }

// ---------- FAQ / trợ giúp / thông báo ----------
const live = x => x && !x.deleted && !x.hidden;
export const faqFor = (content, cat) => (content?.items || []).filter(x => live(x) && (!cat || x.cat === cat)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
export const helpArticles = content => (content?.articles || []).filter(live).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
export const ANN_STATUS = { draft: "Nháp", scheduled: "Đã lên lịch", live: "Đang hiển thị", ended: "Đã hết hạn", revoked: "Đã thu hồi" };
/** Trạng thái hiển thị của một thông báo trong bản đã xuất bản. */
export function annState(a, now = Date.now()) {
  if (!a || a.deleted) return "revoked";
  if (a.revoked) return "revoked";
  if (!a.ready) return "draft";
  if (a.startAt && Date.parse(a.startAt) > now) return "scheduled";
  if (a.endAt && Date.parse(a.endAt) <= now) return "ended";
  return "live";
}
export const activeAnnouncements = (content, now = Date.now()) => (content?.items || []).filter(a => annState(a, now) === "live");

/** Thay đổi thứ tự (lên / xuống) trong danh sách có trường order. */
export function move(list, itemId, dir) {
  const arr = [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const i = arr.findIndex(x => x.id === itemId), j = i + dir;
  if (i < 0 || j < 0 || j >= arr.length) return list;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  return arr.map((x, k) => ({ ...x, order: k }));
}

// ---------- Kiểm tra trước khi lưu / xuất bản ----------
const URLISH = /^(https?:\/\/|\/|data:image\/)/;
export function validate(key, c = {}) {
  const issues = [];
  const need = (v, label, max = 300) => { if (!String(v || "").trim()) issues.push(`${label} không được để trống`); else if (String(v).length > max) issues.push(`${label} dài quá ${max} ký tự`); };
  const img = (v, label) => { if (v && !URLISH.test(v)) issues.push(`${label}: đường dẫn ảnh không hợp lệ`); };
  if (key === "home") { need(c.heroTitle, "Tiêu đề", 80); need(c.heroSub, "Nội dung giới thiệu", 400); need(c.ctaLabel, "Nút CTA", 40); if (c.ctaLink && !c.ctaLink.startsWith("/")) issues.push("Link CTA phải là đường dẫn trong ONTA, bắt đầu bằng /"); img(c.heroImage, "Ảnh"); }
  if (key === "about") { need(c.title, "Tiêu đề", 80); need(c.body, "Nội dung", 8000); img(c.image, "Ảnh"); }
  if (key === "pricing") { need(c.title, "Tiêu đề", 80); need(c.sub, "Mô tả ngắn", 200); (c.compare || []).forEach((r, i) => { if (!String(r?.f || "").trim()) issues.push(`Dòng so sánh ${i + 1}: thiếu tên tính năng`); }); }
  if (key === "terms" || key === "privacy") { need(c.title, "Tiêu đề", 80); need(c.body, "Nội dung", 20000); if (!/^\d{4}-\d{2}-\d{2}$/.test(c.effectiveDate || "")) issues.push("Ngày hiệu lực chưa hợp lệ"); }
  if (key === "faq") (c.items || []).filter(x => !x.deleted).forEach((x, i) => { if (!x.q?.trim() || !x.a?.trim()) issues.push(`Câu hỏi ${i + 1}: thiếu câu hỏi hoặc câu trả lời`); });
  if (key === "help") (c.articles || []).filter(x => !x.deleted).forEach((x, i) => { if (!x.title?.trim() || !x.body?.trim()) issues.push(`Bài ${i + 1}: thiếu tiêu đề hoặc nội dung`); if (!(c.cats || []).some(k => k.id === x.cat)) issues.push(`Bài “${x.title || i + 1}”: danh mục không tồn tại`); });
  if (key === "announcements") (c.items || []).filter(x => !x.deleted).forEach((x, i) => { if (!x.title?.trim()) issues.push(`Thông báo ${i + 1}: thiếu tiêu đề`); if (x.startAt && x.endAt && x.endAt <= x.startAt) issues.push(`Thông báo “${x.title}”: thời điểm kết thúc phải sau thời điểm bắt đầu`); if (x.link && !x.link.startsWith("/")) issues.push(`Thông báo “${x.title}”: link phải bắt đầu bằng /`); });
  if (key === "seo") Object.entries(c.pages || {}).forEach(([k, v]) => { if ((v.title || "").length > 70) issues.push(`SEO ${k}: meta title nên ≤ 70 ký tự`); if ((v.description || "").length > 170) issues.push(`SEO ${k}: description nên ≤ 170 ký tự`); img(v.image, `SEO ${k} – ảnh chia sẻ`); });
  return issues;
}

// ---------- Quyền & quy trình ----------
/** Ai được sửa / gửi duyệt: Super Admin; Operations / Support khi được cấp quyền "cms". */
export const canEditCms = (role, grants = []) => role === "super" || (["ops", "support"].includes(role) && grants.includes("cms"));
/** Ai được xuất bản: Super Admin; Operations được cấp "cms" (trừ nội dung pháp lý / giá – chỉ Super Admin). */
export const canPublishCms = (role, grants = [], key = "") => role === "super" || (role === "ops" && grants.includes("cms") && !pageOf(key)?.sensitive);

/** Thêm một phiên bản vào lịch sử (mới nhất trước, giữ tối đa MAX_VERSIONS). */
export function pushVersion(versions = [], entry) { return [entry, ...versions].slice(0, MAX_VERSIONS); }
export const nextVersion = (versions = []) => (versions[0]?.v || 0) + 1;

/** Tóm tắt khác biệt giữa hai bản (cho Audit Log và màn hình duyệt). */
export function diffKeys(a = {}, b = {}) {
  const keys = [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])];
  return keys.filter(k => JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k]));
}

// ---------- Media ----------
export const MEDIA_MAX = 700 * 1024; // ảnh lưu thẳng trong Firestore (data URL) – giới hạn để không vượt 1 MB / tài liệu
export const MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];
