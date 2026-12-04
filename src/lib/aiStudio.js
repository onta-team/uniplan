// ONTA AI (gói Pro) – phần dùng chung cho máy chủ (api/ai.js) và giao diện: chế độ, ngữ cảnh gửi AI, cấu trúc kết quả,
// làm sạch kết quả (nguồn chỉ giữ link có thật trong kết quả tìm kiếm), và ví dụ minh hoạ cho bản demo (ghi rõ là minh hoạ).
// Không gửi tên / email thành viên cho AI – chỉ đề tài, tên các phần, yêu cầu đề bài và nội dung phần đang làm.

export const AI_MODES = [
  { id: "outline", label: "Gợi ý dàn ý", icon: "search", hint: "Dàn ý chi tiết cho phần này, bám đề tài và yêu cầu đề bài" },
  { id: "sources", label: "Tìm nguồn", icon: "search", hint: "Tìm nguồn thật trên mạng (có link) phù hợp với phần này" },
  { id: "write", label: "Hỗ trợ viết", icon: "edit", hint: "Viết nháp / viết tiếp / sửa đoạn theo yêu cầu – chỗ cần số liệu sẽ đánh dấu [cần nguồn]" },
  { id: "check", label: "Kiểm tra nội dung", icon: "check", hint: "Đọc phần bài, chỉ ra chỗ thiếu, chỗ yếu, chỗ lệch đề và cách sửa" }
];
// Giới hạn nội bộ (bản Beta, giữ trong hạn mức miễn phí): Pro 20 lượt/ngày dùng chung cả nhóm (mỗi người tối đa 10),
// Plus cá nhân 5 lượt/ngày. Đổi bằng ONTA_AI_DAILY_LIMIT (nhóm Pro) / ONTA_AI_PLUS_LIMIT (Plus).
export const AI_DAILY_LIMIT = 20;
export const AI_USER_LIMIT = 10;
export const AI_PLUS_LIMIT = 5;
// Đồng ý gửi nội dung tới AI miễn phí (Gemini): đổi phiên bản khi điều khoản thay đổi để hỏi lại
export const AI_CONSENT_V = "2026-12-01";
export const PRO_ONLY_MODES = ["sources", "crosscheck", "plan"]; // tìm web, đối chiếu các phần: chỉ nhóm Pro
// Chế độ thêm (không hiện thành nút riêng): crosscheck = đối chiếu phần đang làm với các phần khác và số liệu chung (Pro)
export const EXTRA_MODES = ["chat", "crosscheck", "plan"]; // plan = F08 lập kế hoạch từ đề bài (cấp nhóm, nhóm trưởng Pro)
export const MAX_DRAFT = 14000; // ký tự nội dung phần bài gửi AI

const clip = (s, n) => String(s ?? "").replace(/\s+\n/g, "\n").trim().slice(0, n);
const arr = (x, n) => (Array.isArray(x) ? x.slice(0, n) : []);

/** Ngữ cảnh gửi AI: đề tài, các phần của bài (không có tên người), yêu cầu đề bài, phần đang làm và nội dung đã viết. */
export function buildContext({ project = {}, task = {}, parts = [], reqs = [], draft = null, others = [], facts = [] }) {
  const lines = [
    `Đề tài / tên nhóm: ${clip(project.name, 200)}`,
    project.course ? `Môn học: ${clip(project.course, 120)}` : "",
    project.description ? `Mô tả bài: ${clip(project.description, 800)}` : "",
    project.deadline ? `Hạn nộp: ${project.deadline}` : "",
    parts.length ? `Các phần của bài:\n${parts.map((p, i) => `${i + 1}. ${clip(p.title, 160)} – ${p.status}`).join("\n")}` : "",
    reqs.length ? `Yêu cầu đề bài / rubric:\n${reqs.slice(0, 30).map((r, i) => `${i + 1}. ${clip(r.text, 300)}`).join("\n")}` : "Nhóm chưa nhập yêu cầu đề bài.",
    `PHẦN ĐANG LÀM: ${clip(task.title, 200)}`,
    task.expectedOutput ? `Đầu ra mong đợi của phần: ${clip(task.expectedOutput, 400)}` : "",
    task.description ? `Mô tả phần: ${clip(task.description, 800)}` : "",
    (draft?.sources || []).length ? `Nguồn nhóm đã lưu cho phần này:\n${draft.sources.slice(0, 15).map((s, i) => `[${i + 1}] ${clip(s.title, 160)}${s.origin ? ` – ${clip(s.origin, 80)}` : ""}${s.url ? ` (${clip(s.url, 200)})` : ""}`).join("\n")}` : "",
    (task.outline || []).length ? `Dàn ý nhóm trưởng giao cho phần này:\n${task.outline.slice(0, 12).map((x, i) => `${i + 1}. ${clip(x.title, 160)}${x.hint ? ` – ${clip(x.hint, 200)}` : ""}`).join("\n")}` : "",
    facts.length ? `SỐ LIỆU / THUẬT NGỮ NHÓM ĐÃ THỐNG NHẤT:\n${facts.slice(0, 30).map(f => `- ${clip(f.name, 120)}: ${clip(f.value, 160)}${f.source ? ` (nguồn: ${clip(f.source, 120)})` : ""}`).join("\n")}` : "",
    others.length ? `NỘI DUNG CÁC PHẦN KHÁC (rút gọn):\n${others.slice(0, 8).map(o => `### ${clip(o.title, 160)}\n${clip(o.text, 1600)}`).join("\n\n")}` : "",
    draft?.text ? `NỘI DUNG ĐÃ VIẾT CỦA PHẦN NÀY:\n"""\n${clip(draft.text, MAX_DRAFT)}\n"""` : "Phần này chưa có nội dung viết trong ONTA."
  ];
  return lines.filter(Boolean).join("\n\n");
}

const STR = { type: "string" };
const obj = (props, req = Object.keys(props)) => ({ type: "object", properties: props, required: req, additionalProperties: false });
export const SCHEMAS = {
  outline: obj({ items: { type: "array", items: obj({ heading: STR, points: { type: "array", items: STR } }) }, note: STR }),
  sources: obj({ items: { type: "array", items: obj({ title: STR, url: STR, why: STR }) }, note: STR }),
  write: obj({ text: STR, note: STR }),
  check: obj({ completeness: { type: "integer" }, summary: STR, issues: { type: "array", items: obj({ kind: { type: "string", enum: ["missing", "weak", "offtopic", "source", "format"] }, title: STR, detail: STR, fix: STR }) }, strengths: { type: "array", items: STR } }),
  chat: obj({ answer: STR }),
  crosscheck: obj({ summary: STR, items: { type: "array", items: obj({ status: { type: "string", enum: ["ok", "warn", "unknown"] }, kind: { type: "string", enum: ["conflict", "duplicate", "link", "scope", "stale", "other"] }, title: STR, detail: STR, where: STR, quote: STR }) } }),
  plan: obj({
    goal: STR,
    requirements: { type: "array", items: obj({ id: STR, type: { type: "string", enum: ["goal", "content", "method", "format", "evidence"] }, text: STR }) },
    unclear: { type: "array", items: STR },
    rubric: { type: "array", items: obj({ name: STR, weight: { type: "number" } }) },
    chapters: { type: "array", items: obj({ key: STR, title: STR, content: STR, inputs: STR, outputs: STR, expectedOutputs: { type: "array", items: STR }, requirementIds: { type: "array", items: STR }, dependsOn: { type: "array", items: STR }, startDay: { type: "integer" }, draftDay: { type: "integer" }, deadlineDay: { type: "integer" }, priority: { type: "string", enum: ["high", "medium", "low"] } }) },
    note: STR
  })
};

const BASE = "Bạn là ONTA AI, trợ lý giúp một nhóm sinh viên Việt Nam hoàn thiện bài làm nhóm. Trả lời bằng tiếng Việt, rõ ràng, ngắn gọn, dùng đúng thuật ngữ của môn học. "
  + "Chỉ dựa trên ngữ cảnh được cung cấp và kiến thức phổ thông đáng tin cậy. Không bịa số liệu, không bịa tên tài liệu, tác giả, năm hay đường link. "
  + "Khi một ý cần số liệu hoặc trích dẫn mà ngữ cảnh không có, ghi rõ [cần nguồn] thay vì tự điền. Không viết hộ toàn bộ bài để nộp; mục tiêu là giúp sinh viên tự làm tốt hơn. "
  + "Trả về đúng cấu trúc JSON được yêu cầu, không thêm chữ ngoài JSON.";
export const SYSTEM = {
  outline: BASE + " Nhiệm vụ: lập dàn ý chi tiết cho PHẦN ĐANG LÀM (3–6 mục, mỗi mục 2–4 ý), bám đề tài, liên kết với các phần khác của bài và đáp ứng yêu cầu đề bài. Nếu phần đã có nội dung, dàn ý giữ những ý đã có và bổ sung ý còn thiếu. note: 1 câu lưu ý ngắn (hoặc chuỗi rỗng).",
  sources: BASE + " Nhiệm vụ: dùng công cụ tìm kiếm web để tìm 3–6 nguồn đáng tin cậy (cơ quan nhà nước, tổ chức quốc tế, báo cáo ngành, tạp chí, báo lớn) phù hợp với PHẦN ĐANG LÀM. Chỉ đưa nguồn có trong kết quả tìm kiếm, giữ nguyên đường link. why: 1–2 câu nói nguồn dùng cho ý nào. note: lưu ý ngắn về cách trích dẫn.",
  write: BASE + " Nhiệm vụ: hỗ trợ viết cho PHẦN ĐANG LÀM theo yêu cầu của người dùng (viết nháp đoạn, viết tiếp, diễn đạt lại, rút gọn). Văn phong học thuật, đoạn văn hoàn chỉnh, không dùng markdown. Dùng trích dẫn [1], [2]… chỉ khi khớp nguồn nhóm đã lưu; số liệu chưa có nguồn ghi [cần nguồn]. note: 1–2 câu nói người viết cần kiểm tra / bổ sung gì.",
  check: BASE + " Nhiệm vụ: đọc NỘI DUNG ĐÃ VIẾT của phần và đánh giá so với đề tài, đầu ra mong đợi và yêu cầu đề bài. completeness: mức hoàn thiện ước tính 0–100 (phần chưa viết = 0). issues: 2–6 vấn đề quan trọng nhất (missing = thiếu ý, weak = lập luận yếu, offtopic = lệch đề, source = thiếu nguồn / số liệu, format = trình bày), mỗi vấn đề có cách sửa cụ thể. strengths: 0–3 điểm tốt. summary: 1–2 câu tổng quát.",
  crosscheck: BASE + " Nhiệm vụ (F09): đối chiếu NỘI DUNG ĐÃ VIẾT của phần đang làm với BỘ KHUNG / SỐ LIỆU NHÓM ĐÃ THỐNG NHẤT và NỘI DUNG CÁC PHẦN KHÁC. Tìm tối đa 6 điểm, mỗi điểm một kind: conflict = hai con số cho CÙNG một chỉ tiêu, cùng đối tượng, cùng kỳ, cùng đơn vị nhưng khác nhau (giá hiện tại khác giá dự kiến, ngân sách marketing khác tổng ngân sách thì KHÔNG phải mâu thuẫn); duplicate = hai phần thực sự viết cùng một nội dung / cùng nhiệm vụ (dùng chung định nghĩa hay chung từ khoá thì KHÔNG tính); link = phần này cần kết quả của phần khác nhưng lập luận không dựa trên kết quả đó (VD khảo sát nói khách ưu tiên độ bền mà chiến lược chỉ nói giảm giá); scope = lệch phạm vi đã thống nhất mà không giải thích; stale = dùng số liệu cũ khi nhóm đã cập nhật. Phải có nhiều trường hợp không phải lỗi: chỉ báo khi có bằng chứng. quote: chép NGUYÊN VĂN (≤ 20 từ) câu làm bằng chứng từ phần đang làm hoặc phần khác – không có câu thật thì để trống và status = unknown. where: tên phần liên quan. status: ok = đã thống nhất, warn = cần xem lại, unknown = chưa đủ dữ liệu (VD phần kia chưa viết). Không kết luận ai sai. summary: 1–2 câu.",
  chat: BASE + " Nhiệm vụ: trả lời câu hỏi của sinh viên về PHẦN ĐANG LÀM trong 2–8 câu, có thể kèm gạch đầu dòng bằng ký tự “- ”. Nếu câu hỏi không liên quan tới bài, trả lời ngắn và gợi ý quay lại phần bài."
};
SYSTEM.plan = BASE + " Nhiệm vụ (F08): lập kế hoạch bài nhóm từ ĐỀ BÀI và RUBRIC theo 5 công đoạn. "
  + "(1) Trích xuất yêu cầu: phân loại goal (mục tiêu), content (nội dung bắt buộc – mỗi nội dung một dòng), method (phương pháp), format (quy cách), evidence (căn cứ / nguồn). Mã R01, R02… CHỈ ghi điều đề bài có; điều đề bài không nói (số người khảo sát, chuẩn trích dẫn, số đối thủ…) đưa vào unclear, tuyệt đối không tự bổ sung. "
  + "(2) Rubric: chép đúng tên và trọng số %; dùng để xếp priority (trọng số cao → high), nhưng trọng số điểm KHÔNG đồng nghĩa khối lượng việc – vẫn xét thời gian, độ khó, dữ liệu cần chuẩn bị. "
  + "(3) Dàn ý tổng: mỗi chapter là một việc làm được độc lập (key C1, C2…), có content (làm gì), inputs (đầu vào cần – dữ liệu hoặc kết quả chương nào), outputs (đầu ra chuyển tiếp cho chương sau). Chương dùng kết quả của chương khác phải ghi key đó trong dependsOn (VD kết quả khảo sát khách hàng là đầu vào của chiến lược marketing). "
  + "(4) Lịch: ngày 1 = hôm nay, ngày cuối = SỐ NGÀY TỚI HẠN. startDay ≤ draftDay < deadlineDay ≤ số ngày; việc tiếp nối bắt đầu sau mốc nháp và kết thúc sau hạn của việc nó cần; không phụ thuộc vòng tròn; không tạo hai việc trùng nhau; có một việc cuối tổng hợp, ghép bài và duyệt. "
  + "(5) Mọi yêu cầu content và method phải nằm trong requirementIds của ít nhất một chapter; format và evidence gắn vào việc tổng hợp. Tối đa 9 chapter, tên việc ngắn gọn. note: 1–2 câu lưu ý cho nhóm trưởng (VD thông tin cần hỏi giảng viên).";
export const EFFORT = { outline: "low", sources: "low", write: "medium", check: "medium", chat: "low", crosscheck: "medium", plan: "medium" };

/** Tìm JSON trong văn bản (khi không dùng được định dạng cấu trúc). */
export function parseJson(text) {
  const s = String(text || "").trim();
  try { return JSON.parse(s); } catch { /* thử cắt */ }
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch { /* bỏ qua */ } }
  return null;
}

const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
/** Làm sạch kết quả AI theo chế độ. found: danh sách link có thật từ công cụ tìm kiếm (chế độ Tìm nguồn). */
export function normalize(mode, o, found = []) {
  if (!o || typeof o !== "object") return null;
  if (mode === "outline") return { items: arr(o.items, 8).map(x => ({ heading: clip(x.heading, 160), points: arr(x.points, 6).map(p => clip(p, 300)).filter(Boolean) })).filter(x => x.heading), note: clip(o.note, 300) };
  if (mode === "sources") {
    const real = new Map(found.map(f => [String(f.url).replace(/\/$/, ""), f]));
    const items = arr(o.items, 8).map(x => ({ title: clip(x.title, 200), url: clip(x.url, 400), why: clip(x.why, 400) }))
      .filter(x => /^https?:\/\//.test(x.url) && (!found.length || real.has(x.url.replace(/\/$/, ""))))
      .map(x => ({ ...x, origin: host(x.url), title: x.title || real.get(x.url.replace(/\/$/, ""))?.title || host(x.url) }));
    return { items, note: clip(o.note, 300) };
  }
  if (mode === "write") return { text: clip(o.text, 6000), note: clip(o.note, 400) };
  if (mode === "check") {
    const KIND = ["missing", "weak", "offtopic", "source", "format"];
    return { completeness: Math.max(0, Math.min(100, Math.round(Number(o.completeness) || 0))), summary: clip(o.summary, 500), issues: arr(o.issues, 8).map(x => ({ kind: KIND.includes(x.kind) ? x.kind : "weak", title: clip(x.title, 160), detail: clip(x.detail, 500), fix: clip(x.fix, 500) })).filter(x => x.title), strengths: arr(o.strengths, 4).map(s => clip(s, 300)).filter(Boolean) };
  }
  if (mode === "chat") return { answer: clip(o.answer, 3000) };
  if (mode === "plan") {
    const TYPES = ["goal", "content", "method", "format", "evidence"];
    const ids = a => arr(a, 12).map(x => clip(x, 12)).filter(Boolean);
    return {
      goal: clip(o.goal, 300),
      requirements: arr(o.requirements, 30).map((r, i) => ({ id: clip(r.id, 8) || `R${String(i + 1).padStart(2, "0")}`, type: TYPES.includes(r.type) ? r.type : "content", text: clip(r.text, 300) })).filter(r => r.text),
      unclear: arr(o.unclear, 10).map(x => clip(x, 200)).filter(Boolean),
      rubric: arr(o.rubric, 12).map(r => ({ name: clip(r.name, 120), weight: Math.max(0, Math.min(100, Number(r.weight) || 0)) })).filter(r => r.name),
      chapters: arr(o.chapters, 9).map((c, i) => ({ key: clip(c.key, 8) || `C${i + 1}`, title: clip(c.title, 120), content: clip(c.content, 400), inputs: clip(c.inputs, 300), outputs: clip(c.outputs, 300), expectedOutputs: arr(c.expectedOutputs, 5).map(x => clip(x, 200)).filter(Boolean), requirementIds: ids(c.requirementIds), dependsOn: ids(c.dependsOn), startDay: Math.round(Number(c.startDay) || 1), draftDay: Math.round(Number(c.draftDay) || 0), deadlineDay: Math.round(Number(c.deadlineDay) || 0), priority: ["high", "medium", "low"].includes(c.priority) ? c.priority : "medium" })).filter(c => c.title),
      note: clip(o.note, 400)
    };
  }
  if (mode === "crosscheck") return { summary: clip(o.summary, 500), items: arr(o.items, 8).map(x => ({ status: ["ok", "warn", "unknown"].includes(x.status) ? x.status : "unknown", title: clip(x.title, 160), detail: clip(x.detail, 500), kind: ["conflict", "duplicate", "link", "scope", "stale"].includes(x.kind) ? x.kind : "other", quote: clip(x.quote, 240), where: clip(x.where, 160) })).filter(x => x.title) };
  return null;
}

/** Văn bản thuần của một kết quả (để sao chép / chèn vào bài). */
export function resultText(mode, r) {
  if (!r) return "";
  if (mode === "outline") return r.items.map((x, i) => `${i + 1}. ${x.heading}\n${x.points.map(p => `   - ${p}`).join("\n")}`).join("\n");
  if (mode === "sources") return r.items.map((x, i) => `[${i + 1}] ${x.title} – ${x.origin}. ${x.url}`).join("\n");
  if (mode === "write") return r.text;
  if (mode === "check") return [`Mức hoàn thiện ước tính: ${r.completeness}%`, r.summary, ...r.issues.map(x => `- ${x.title}: ${x.detail} → ${x.fix}`)].join("\n");
  if (mode === "chat") return r.answer;
  if (mode === "crosscheck") return [r.summary, ...r.items.map(x => `- ${x.title}: ${x.detail}${x.where ? ` (${x.where})` : ""}`)].join("\n");
  return "";
}

/** Gợi ý ở cột phải: lấy từ lần Kiểm tra nội dung gần nhất (không gọi AI thêm). */
export function suggestionsOf(check) {
  if (!check) return [];
  return [...check.issues.map(x => ({ tone: x.kind === "missing" || x.kind === "offtopic" || x.kind === "source" ? "warn" : "idea", title: x.title, detail: x.fix || x.detail })),
    ...check.strengths.slice(0, 1).map(s => ({ tone: "ok", title: "Điểm tốt", detail: s }))];
}

/** Bản demo: ví dụ minh hoạ có sẵn (ghi rõ không phải AI thật) dựa trên tên phần, để người xem thấy AI sẽ làm gì. */
export function demoResult(mode, { task = {}, project = {}, draft = null, prompt = "" }) {
  const t = task.title || "phần này", topic = project.name || "đề tài";
  if (mode === "outline") return { items: [
    { heading: `Bối cảnh của ${t.toLowerCase()}`, points: [`Vì sao ${t.toLowerCase()} quan trọng với ${topic}`, "Phạm vi và giới hạn phân tích"] },
    { heading: "Thực trạng / số liệu chính", points: ["Quy mô, tốc độ tăng trưởng 3–5 năm gần đây [cần nguồn]", "Xu hướng nổi bật"] },
    { heading: "Phân tích", points: ["Điểm mạnh – điểm yếu", "Nguyên nhân và tác động"] },
    { heading: "Liên kết với phần tiếp theo", points: ["Rút ra vấn đề để phần sau đề xuất giải pháp"] }
  ], note: "Ví dụ minh hoạ – bản demo không gọi AI thật." };
  if (mode === "sources") return { items: [
    { title: "Tổng cục Thống kê – Số liệu thống kê", url: "https://www.gso.gov.vn/", origin: "gso.gov.vn", why: "Số liệu chính thức về quy mô, tăng trưởng." },
    { title: "Ngân hàng Thế giới – Dữ liệu Việt Nam", url: "https://data.worldbank.org/country/vietnam", origin: "data.worldbank.org", why: "Số liệu so sánh quốc tế." }
  ], note: "Ví dụ minh hoạ – bản chính tìm nguồn thật trên mạng theo đúng phần bài." };
  if (mode === "write") return { text: `${prompt ? `(Yêu cầu: ${prompt})\n` : ""}Trong bối cảnh ${topic}, ${t.toLowerCase()} giữ vai trò làm rõ thực trạng trước khi đề xuất giải pháp. Quy mô thị trường đã tăng đáng kể trong giai đoạn gần đây [cần nguồn], cho thấy nhu cầu ngày càng lớn của người tiêu dùng.`, note: "Ví dụ minh hoạ – bản chính viết theo nội dung thật của phần bài." };
  if (mode === "check") return { completeness: draft?.text ? Math.min(80, 20 + Math.round(draft.text.length / 60)) : 0, summary: draft?.text ? "Ví dụ minh hoạ: phần đã có ý chính nhưng còn thiếu số liệu và nguồn." : "Ví dụ minh hoạ: phần chưa có nội dung trong ONTA.", issues: [
    { kind: "source", title: "Còn thiếu số liệu thị trường", detail: "Chưa có số liệu quy mô và tốc độ tăng trưởng.", fix: "Bổ sung số liệu 3–5 năm gần đây, ghi nguồn." },
    { kind: "missing", title: "Thiếu phân tích khách hàng", detail: "Chưa nói rõ nhóm khách hàng mục tiêu.", fix: "Thêm đặc điểm, nhu cầu, hành vi của khách hàng mục tiêu." }
  ], strengths: ["Bố cục rõ ràng"] };
  if (mode === "crosscheck") return { summary: "Ví dụ minh hoạ: ONTA AI so phần này với số liệu chung và các phần khác của bài.", items: [
    { status: "ok", title: "Thuật ngữ “khách hàng mục tiêu” thống nhất", detail: "Phần này dùng đúng tên gọi nhóm đã chốt.", where: t },
    { status: "warn", title: "Năm số liệu khác nhau", detail: "Phần này dùng số liệu 2024, phần khác dùng 2025 cho cùng chỉ tiêu – kiểm tra lại nguồn.", where: "Các phần khác" }
  ] };
  return { answer: `Ví dụ minh hoạ – bản demo không gọi AI thật. Với câu hỏi "${prompt}", ONTA AI sẽ trả lời dựa trên đề tài, yêu cầu đề bài và nội dung ${t.toLowerCase()}.` };
}
