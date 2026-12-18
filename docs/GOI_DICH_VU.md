# ONTA – Gói dịch vụ Free / Plus / Pro (bản đã chốt)

Tài liệu gốc cho phần thu phí. Mọi thay đổi về gói, giá, trạng thái tính năng phải cập nhật ở đây **và** trong `src/lib/plans.js`.

## 1. Nguyên tắc

- **Gói nào cũng làm nhóm được.** Khác biệt giữa các gói là năng lực giải quyết vấn đề, không phải số người được cộng tác.
- **Free giữ nguyên** toàn bộ tính năng đang hoạt động (Education, Work, Family, nhóm, giao việc – nộp – duyệt, Rescue, Pomodoro, lịch ôn, GPA, Radar, Standup, việc nhà, thực đơn, đi chợ, Bảng vàng). Không thu hồi.
- **Không quảng cáo tính năng chưa hoạt động** như thể đã có. Không hứa “không giới hạn”.
- Mọi tính năng trả phí mới phải trả lời được 3 câu:
  1. Giải quyết vấn đề gì mà Free chưa giải quyết?
  2. Có tạo kết quả sử dụng thật không?
  3. Có tận dụng dữ liệu nhóm ONTA đang có không?
  Không đạt cả ba thì không đưa vào Plus/Pro.

| | Free | Plus | Pro |
|---|---|---|---|
| Ý nghĩa | Tôi tự làm, ONTA giúp quản lý | Giảm thời gian học, sửa và làm bài | Giảm thời gian tổng hợp, kiểm tra, sửa và bàn giao |
| Giá (đã gồm VAT 10%) | 0đ | 39.000đ/người/tháng hoặc 119.000đ/4 tháng | 179.000đ/nhóm/4 tháng (50 nhóm đầu 139.000đ), tối đa 15 người |

## 2. Thu phí theo nhóm – `billingWorkspaceId`

- Gói gắn với **từng nhóm học tập (Education) hoặc workspace (Work/Family)**. Mọi thành viên của nhóm dùng chung quyền trả phí trong phạm vi nhóm đó.
- Định danh chung: `billingWorkspaceId = "project_<projectId>"` hoặc `"workspace_<workspaceId>"` (hàm `billingWorkspaceId()` trong `src/lib/plans.js`). Không đổi cấu trúc nhóm cũ.
- Dữ liệu: `billing/{billingWorkspaceId}` = `{ tier: free|plus|pro, until, kind: project|workspace, targetId, source, updatedBy, updatedAt }`.
  - Thành viên nhóm **đọc** được; **chỉ admin ghi** (sau này: máy chủ thanh toán). Kiểm tra trong `firestore.rules`.
- Hết hạn: nhóm về Free, **không mất dữ liệu** và kết quả đã tạo.
- Quyền dùng một tính năng = gói đủ hạng **và** tính năng ở trạng thái `live` (`canUse()`).

## 3. Thứ tự triển khai và trạng thái công bố

| # | Tính năng | Gói | Trạng thái công bố |
|---|---|---|---|
| 1 | Study Engine / Exam Mission | Plus | Đang phát triển → mở thử nghiệm |
| 2 | Requirement Checker | Pro | Đang phát triển → mở thử nghiệm |
| 3 | Document Repair | Plus | Thử nghiệm (chưa AI): rà lỗi bằng quy tắc, chấp nhận/bỏ qua từng đề xuất, giữ bản gốc. Phần viết lại diễn đạt cần AI |
| 4 | Thư viện nhóm | Plus | Thử nghiệm (chưa AI): tìm đoạn trong tài liệu nhóm. Thư viện cá nhân, đọc file PDF/Word, tóm tắt cần AI hoặc máy chủ |
| 5 | Project Studio | Pro | Thử nghiệm (chưa AI): điểm sẵn sàng nộp, dàn ý báo cáo, xuất hồ sơ Word. Phần AI (ghép nội dung, trùng lặp, slide) làm sau khi Requirement Checker được kiểm chứng |
| 6 | Change Control | Pro | Thử nghiệm (chưa AI): sổ số liệu, tìm số cũ trong ONTA, giao việc cập nhật, lịch sử. Đọc file ngoài cần AI |

### Study Engine (Plus)
Cả nhóm dùng chung tài liệu; mỗi người làm bài chẩn đoán, được xác định chủ đề chưa vững, giải thích lỗi sai **theo đoạn tài liệu**, luyện lại bằng câu khác. Kết quả: hồ sơ lỗi sai riêng từng người; chủ đề yếu thành buổi ôn trước ngày thi (nối với Góc học tập – Lên lịch ôn, Việc của tôi, Lịch, Pomodoro). Có nút báo câu hỏi sai.

### Requirement Checker (Pro)
Tách đề bài/rubric thành checklist **nhóm trưởng sửa và chốt được**; đối chiếu với bài nộp của cả nhóm; mỗi yêu cầu: Đạt / Thiếu / Cần xem, **kèm đoạn trích làm bằng chứng** hoặc ghi rõ “không tìm thấy”. Thiếu sót → việc bổ sung cho đúng thành viên → nộp → nhóm trưởng duyệt → kiểm tra lại. Đánh dấu số liệu mâu thuẫn; **không bao giờ tự tạo nguồn**. Không thay thế giảng viên.

### Cách trình bày trên Bảng giá
Mỗi gói có: **Dành cho** · danh sách tính năng · **Giá trị**. Mỗi dòng tính năng trả phí có nhãn **“Có ngay”** (dùng được ở bản thử nghiệm) hoặc **“Khi có AI”** (phần tự động sẽ có sau) – không trình bày phần cần AI như thể đã có. Nội dung nằm ở `TIERS` và `FEATURES` trong `src/lib/plans.js`; test bắt buộc tính năng “Sắp phát triển / Phát triển sau” chỉ có dòng “Khi có AI”.

## 4. Quyền riêng tư tài liệu

- **Minh bạch:** trước lần dùng AI đầu tiên, thông báo tài liệu gửi tới nhà cung cấp AI nào, để làm gì, chính sách lưu giữ.
- **Đúng phạm vi:** chỉ xử lý tài liệu người dùng chọn. Quyền truy cập tài liệu nhóm kiểm tra **trên server**. Lưu ý: backend dùng Admin SDK bỏ qua Security Rules nên phải tự kiểm tra quyền.
- **Quyền kiểm soát:** người dùng xoá được tài liệu, bản trích xuất, kết quả AI theo chính sách lưu trữ đã công bố; nêu rõ trường hợp không xoá ngay được phần đã đưa vào đầu ra chung của nhóm.

## 5. Dữ liệu, chi phí, hạn mức

- Hạn mức AI **chưa chốt** cho đến khi đo chi phí thật ở bản thử nghiệm.
- Ngay bản đầu vẫn phải có giới hạn an toàn: kích thước tài liệu, số lần gọi đồng thời, thời gian xử lý, ngân sách thử nghiệm.
- Firestore giới hạn 1 MiB/document → không lưu tài liệu dài trong một document; bản đầu chỉ lưu văn bản trích xuất đã chia nhỏ. Lưu file gốc (Firebase Storage) cần nâng project lên gói Blaze.
- Giới hạn AI, ghi chi phí, quyền truy cập dữ liệu và thanh toán **kiểm tra ở backend**.

## 6. Hiện trạng (05/11/2026)

- **Bảng giá theo định hướng mới:** Plus bán Bàn làm bài, Pro bán việc đưa cả nhóm tới bản nộp cuối. Ôn thi, Sửa tài liệu, Thư viện, Số liệu là "Công cụ kèm theo" (`extra` trong `FEATURES`). Nút mua vẫn là "Chưa mở bán": chỉ mở bán khi qua bài kiểm thử Plus và Pro.

- **Plus – Bàn làm bài (`projects/{pid}/drafts/{taskId}`) – bản nền, chưa AI, hiện trên bảng giá ở mức Thử nghiệm:** viết phần bài trong nhiệm vụ, tự lưu; câu hỏi phần bài; nguồn đủ 5 trường, lấy từ Thư viện nhóm; chèn trích dẫn [n]; “Kiểm tra phần của tôi” (`reviewPart` trong `src/lib/workDesk.js`) cho đúng 3 kết quả; nộp theo quy trình nộp – duyệt hiện tại. Chỉ mở bán khi qua bài kiểm thử Plus (tìm nguồn thật, bản nháp có dấu vết nguồn), việc đó cần AI.

- **Plus – Thư viện nhóm (`projects/{pid}/library`) – thử nghiệm, chưa AI:** dán tài liệu hoặc chọn file .txt/.md (tối đa 200.000 ký tự); tìm đoạn bằng BM25, gõ không dấu được (`searchLibrary` trong `src/lib/docTools.js`); chỉ trả đoạn chứa từ một nửa từ khoá trở lên, không đủ thì báo không tìm thấy. Không tự viết câu trả lời.
- **Plus – Sửa tài liệu – thử nghiệm, chưa AI:** `reviewDocument` rà khoảng trắng, dấu câu, viết tắt, lặp từ, viết hoa (có đề xuất sửa) và câu dài, văn nói, thiếu dấu đóng, câu trùng (chỉ gợi ý). Rà ngay trên trình duyệt; bản sửa lưu vào Thư viện kèm trường `original`.
- **Pro – Kiểm soát thay đổi (`projects/{pid}/facts`) – thử nghiệm, chưa AI:** sổ số liệu; khi đổi giá trị, `findImpacted` tìm việc đã gắn và chuỗi giá trị cũ trong nội dung việc, ghi chú bài nộp, Thư viện; giao việc cập nhật, theo dõi tới khi xong, lưu lịch sử. Không đọc được file ngoài ONTA nên việc được gắn tay luôn tính.

- **Free – Cứu tiến độ hoàn chỉnh:** dự báo về đích, việc hôm nay, đường nhanh hơn (chia lại việc), chỗ đang kẹt, nhắc leo thang, bản tin Zalo; **mới:** khi chia lại vẫn không kịp → gợi ý cắt bớt phạm vi (tạm gác việc phụ, xem trước ngày về đích, nhóm trưởng duyệt, khôi phục được; không tự chọn việc ưu tiên cao); khi đã quá deadline → nộp phần tối thiểu hoặc thư xin gia hạn soạn sẵn từ tiến độ thật.
- **Plus – Ôn tập nhóm (Study Engine) – bản thử nghiệm, chưa AI:** ngân hàng câu hỏi chung có nguồn (nhập từng câu hoặc nhập nhanh nhiều câu), bài chẩn đoán rải đều chủ đề, sổ lỗi sai riêng (`users/{uid}/study/{pid}`), luyện điểm yếu, “lỗi đã sửa”, độ thành thạo theo chủ đề, lên lịch ôn chủ đề yếu trước ngày thi, báo câu hỏi sai.
- **Pro – Kiểm tra yêu cầu đề bài (Requirement Checker) – bản thử nghiệm, chưa AI:** dán rubric hoặc mở từ đề tài của giảng viên trong Tủ tài liệu → tách thành checklist; gắn việc + bài nộp làm bằng chứng; nhóm trưởng đánh giá Đạt / Cần xem lại / Còn thiếu; giao việc bổ sung đúng người, theo dõi tới khi duyệt; sao chép bảng đối chiếu.
- **Exam Mission – tạo câu hỏi từ ghi chú (chưa AI):** dán ghi chú/tài liệu, đánh dấu `**từ khoá**` → câu hỏi điền khuyết, đáp án nhiễu là các từ khoá khác trong cùng ghi chú (`clozeFromNotes` trong `src/lib/paid.js`).
- **Pro – Project Studio (Phòng hoàn thiện đồ án) – thử nghiệm:** điểm sẵn sàng nộp từ 6 mục (việc đã duyệt, minh chứng, yêu cầu đề bài, việc bổ sung, kịp hạn, đóng góp – `readinessChecks`), mỗi mục chỉ thẳng tới việc/người cần xử lý; dàn ý báo cáo sắp xếp được; xuất hồ sơ đồ án ra Word (bìa, mục lục, từng phần + link bài gốc, bảng yêu cầu, bảng đóng góp, tài liệu tham khảo).
- Khoá theo gói ở giao diện và trong Firestore rules (`planActive()` đọc `billing/project_<pid>.untilMs`).

## 7. Hiện trạng nền tảng (01/11/2026)

- Đã có: logic gói + `billingWorkspaceId` (`src/lib/plans.js`, test `tests/plans.test.js`); trang Bảng giá `#/bang-gia`; nhãn gói cạnh tên nhóm (Education, Work, Family); trang quản trị tab “Nhóm & gói” để admin cấp Plus/Pro theo nhóm, có nhật ký; quy tắc `billing` trong `firestore.rules`.
- Chưa có: máy chủ gọi AI (cần khoá API nhà cung cấp AI + service account Firebase do chủ dự án tạo), thanh toán (PayOS), Study Engine, Requirement Checker.
- Bản demo có dữ liệu mẫu cho gói (tài khoản “Quản trị ONTA”, nhóm Marketing 01 = Plus, Khởi nghiệp số = Pro sắp hết hạn, workspace “Team Marketing (demo)” = Pro) – chỉ ở chế độ demo.
