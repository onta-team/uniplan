import test from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../src/lib/date.js";
import { extractRequirements, listedContents, parseRubric, rulePlan, validatePlan, planToTasks, frameOf, myFrame, ackStatus, kindOf } from "../src/lib/planF08.js";

const BRIEF = "Xây dựng kế hoạch kinh doanh thương mại điện tử cho một doanh nghiệp. Báo cáo gồm phân tích thị trường, khách hàng, đối thủ, chiến lược marketing, kế hoạch tài chính và đánh giá hiệu quả. Yêu cầu có dữ liệu khảo sát, nguồn tham khảo và báo cáo không quá 30 trang.";
const RUBRIC = "Phân tích thị trường và khách hàng 25%\nChiến lược marketing 30%\nKế hoạch tài chính 25%\nTrình bày và dẫn nguồn 20%";
const TODAY = "2026-12-01";

test("F08 công đoạn 1: tách nội dung viết liền trong câu", () => {
  const c = listedContents(BRIEF);
  assert.deepEqual(c, ["Phân tích thị trường", "Phân tích khách hàng", "Phân tích đối thủ", "Chiến lược marketing", "Kế hoạch tài chính", "Đánh giá hiệu quả"]);
});

test("F08 công đoạn 1: phân loại yêu cầu, không tự bịa thông tin, liệt kê điều chưa rõ", () => {
  const r = extractRequirements(BRIEF, TODAY);
  const types = r.requirements.map(x => x.type);
  assert.ok(types.includes("goal") && types.includes("method") && types.includes("format") && types.includes("evidence"));
  assert.equal(r.requirements.filter(x => x.type === "content").length, 6);
  assert.match(r.goal, /kế hoạch kinh doanh thương mại điện tử/i);
  assert.ok(r.unclear.includes("Số lượng người cần khảo sát"));
  assert.ok(r.unclear.some(u => /Chuẩn trích dẫn/.test(u)));
  assert.ok(r.unclear.some(u => /đối thủ/.test(u)));
  assert.ok(!JSON.stringify(r.requirements).includes("200"), "không tự bổ sung số người khảo sát");
});

test("F08 công đoạn 2: đọc rubric và kiểm tra tổng 100%", () => {
  const r = parseRubric(RUBRIC);
  assert.equal(r.items.length, 4);
  assert.equal(r.total, 100);
  assert.equal(r.ok, true);
  assert.equal(parseRubric("A 50%\nB 30%").ok, false);
  assert.deepEqual(parseRubric("25% – Kế hoạch tài chính").items[0], { name: "Kế hoạch tài chính", weight: 25 });
});

test("F08 công đoạn 3–4: dàn ý có liên kết, khảo sát là đầu vào của chiến lược, lịch nằm trong hạn", () => {
  const p = rulePlan({ brief: BRIEF, rubricText: RUBRIC, deadline: "2026-12-15", today: TODAY });
  assert.equal(p.days, 14);
  const by = t => p.chapters.find(c => c.title === t);
  const mk = by("Chiến lược marketing"), kh = by("Phân tích khách hàng"), tc = by("Kế hoạch tài chính");
  assert.ok(mk.dependsOn.includes(kh.key), "chiến lược cần kết quả nghiên cứu khách hàng");
  assert.ok(kh.feedsInto.includes(mk.key));
  assert.ok(tc.dependsOn.includes(mk.key), "tài chính dựa trên chiến lược marketing");
  assert.equal(kindOf("Kế hoạch tài chính"), "finance");
  assert.ok(p.chapters.some(c => c.kind === "final"));
  assert.equal(mk.priority, "high", "rubric 30% → ưu tiên cao");
  for (const c of p.chapters) { assert.ok(c.deadlineDay <= 14); assert.ok(c.draftDay < c.deadlineDay, c.title); }
  assert.ok(kh.deadlineDay < mk.deadlineDay);
  const v = validatePlan(p);
  assert.equal(v.ok, true, JSON.stringify(v.issues));
  assert.ok(!v.issues.some(i => i.code === "dep_timing"));
});

test("F08 kiểm tra kế hoạch AI: sửa hạn quá deadline, mốc nháp sau hạn, việc trùng, vòng tròn, yêu cầu chưa có người làm", () => {
  const bad = {
    days: 10,
    requirements: [{ id: "R01", type: "content", text: "Khảo sát" }, { id: "R02", type: "content", text: "Chiến lược" }, { id: "R03", type: "method", text: "Dùng khảo sát" }],
    chapters: [
      { key: "A", title: "Khảo sát khách hàng", dependsOn: ["B"], draftDay: 3, deadlineDay: 12, requirementIds: ["R01"] },
      { key: "B", title: "Chiến lược", dependsOn: ["A", "Z"], draftDay: 9, deadlineDay: 9, requirementIds: ["R02"] },
      { key: "C", title: "khảo sát  khách hàng", dependsOn: [], draftDay: 2, deadlineDay: 4 }
    ]
  };
  const { plan, issues, ok } = validatePlan(bad);
  const codes = issues.map(i => i.code);
  assert.ok(codes.includes("after_deadline"));
  assert.ok(codes.includes("draft_after_due"));
  assert.ok(codes.includes("duplicate"));
  assert.ok(codes.includes("cycle"));
  assert.ok(codes.includes("bad_dep"));
  assert.ok(codes.includes("uncovered"), "R03 chưa có việc");
  assert.equal(ok, false);
  assert.equal(plan.chapters.length, 2);
  for (const c of plan.chapters) { assert.ok(c.deadlineDay <= 10); assert.ok(c.draftDay < c.deadlineDay); }
  const a = plan.chapters.find(c => c.key === "A"), b = plan.chapters.find(c => c.key === "B");
  assert.ok(!(a.dependsOn.includes("B") && b.dependsOn.includes("A")), "không còn vòng tròn");
});

test("F08 tạo việc thật, bộ khung và cổng xác nhận", () => {
  const p = validatePlan(rulePlan({ brief: BRIEF, rubricText: RUBRIC, deadline: "2026-12-15", today: TODAY })).plan;
  const drafts = planToTasks(p, { today: TODAY, assign: { C1: "u1" } });
  assert.equal(drafts[0].assigneeId, "u1");
  assert.equal(drafts[0].dueDate > drafts[0].checkpointDate, true);
  assert.ok(drafts.every(d => d.dueDate <= "2026-12-15"));
  const mk = drafts.find(d => d.title === "Chiến lược marketing");
  assert.ok(mk.dependsOnKeys.length >= 1);
  assert.match(mk.description, /Đầu vào cần/);
  const ids = Object.fromEntries(drafts.map((d, i) => [d.key, `t${i}`]));
  const frame = frameOf(p, ids, { by: "lead", at: "2026-12-01T10:00:00.000Z" });
  const tasks = drafts.map((d, i) => ({ id: `t${i}`, assigneeId: i === 1 ? "binh" : "dung", status: "todo" }));
  const mine = myFrame(frame, ids[p.chapters.find(c => c.title === "Chiến lược marketing").key], tasks);
  assert.ok(mine.waitFor.some(w => w.title === "Phân tích khách hàng" && w.assigneeId === "binh"));
  assert.ok(mine.waitingOnMe.some(w => w.title === "Kế hoạch tài chính"));
  const st = ackStatus(frame, { t0: { frameAck: { v: frame.v, state: "ok" } }, t1: { frameAck: { v: "old", state: "ok" } }, t2: { frameAck: { v: frame.v, state: "change", note: "Cần thêm ngày" } } }, tasks);
  assert.equal(st.done, 1, "xác nhận phiên bản cũ không tính");
  assert.equal(st.changes, 1);
});

test("F08 lịch ngắn (6 ngày): mốc nháp luôn nằm giữa ngày bắt đầu và hạn; đã chọn hạn thì không báo thiếu hạn", () => {
  const p = rulePlan({ brief: BRIEF, rubricText: RUBRIC, deadline: "2026-12-07", today: TODAY });
  assert.equal(p.days, 6);
  assert.ok(!p.unclear.includes("Hạn nộp"));
  const v = validatePlan(p);
  for (const c of v.plan.chapters) { assert.ok(c.startDay <= c.draftDay, `${c.title}: bắt đầu ${c.startDay} > nháp ${c.draftDay}`); assert.ok(c.draftDay < c.deadlineDay, c.title); assert.ok(c.deadlineDay <= 6); }
  for (const d of [3, 4, 5, 8, 10, 21, 30]) {
    const q = validatePlan(rulePlan({ brief: BRIEF, deadline: addDays(TODAY, d), today: TODAY })).plan;
    for (const c of q.chapters) assert.ok(c.startDay <= c.draftDay && c.draftDay < c.deadlineDay && c.deadlineDay <= Math.max(3, d), `${d} ngày – ${c.title}: ${c.startDay}/${c.draftDay}/${c.deadlineDay}`);
  }
});

import { itemsFor, chapterV, bumpChapter, frameAcked, dayToDate, dateToDay } from "../src/lib/planF08.js";
test("F08 → F07: mỗi việc tạo ra có sẵn đầu mục (cần làm · đầu ra · đầu vào), không lộ mã nội bộ", () => {
  const p = validatePlan(rulePlan({ brief: BRIEF, rubricText: RUBRIC, deadline: "2026-12-15", today: TODAY })).plan;
  const tasks = planToTasks(p, { today: TODAY });
  for (const t of tasks) {
    assert.ok(t.outline.length >= 1, t.title);
    assert.ok(t.outline.every(o => o.id && o.title && !/\bR\d{2}\b|\bC\d\b/.test(o.title)));
    assert.ok(t.outline[t.outline.length - 1].output, `đầu mục cuối của "${t.title}" có đầu ra`);
  }
  const mk = tasks.find(t => t.title === "Chiến lược marketing");
  assert.match(mk.outline[0].input, /khách hàng/i, "đầu vào của chiến lược là kết quả phân tích khách hàng");
  // AI đưa sẵn đầu mục thì dùng đầu mục đó
  const own = itemsFor({ title: "X", items: [{ title: "Viết A", output: "Bảng A" }, { title: "Viết B" }], outputs: "Kết quả X" });
  assert.deepEqual(own.map(o => [o.title, o.output]), [["Viết A", "Bảng A"], ["Viết B", "Kết quả X"]]);
  // validatePlan không hiện mã yêu cầu cho người dùng
  const bad = validatePlan({ days: 10, requirements: [{ id: "R01", type: "content", text: "Phân tích đối thủ" }], chapters: [{ key: "C1", title: "Mở đầu", deadlineDay: 5 }] });
  assert.ok(bad.issues.some(i => i.code === "uncovered" && !/R01/.test(i.text)));
});

test("F08 cổng xác nhận: chỉ phần bị điều chỉnh phải xác nhận lại", () => {
  const p = validatePlan(rulePlan({ brief: BRIEF, deadline: "2026-12-15", today: TODAY })).plan;
  const ids = Object.fromEntries(p.chapters.map((c, i) => [c.key, `t${i}`]));
  const f = frameOf(p, ids, { at: "2026-12-01T00:00:00.000Z" });
  const drafts = Object.fromEntries(Object.values(ids).map(id => [id, { frameAck: { v: chapterV(f, id), state: "ok" } }]));
  const tasks = Object.values(ids).map(id => ({ id, assigneeId: "u" }));
  assert.equal(ackStatus(f, drafts, tasks).done, tasks.length);
  const f2 = bumpChapter(f, "t1", "2026-12-02T00:00:00.000Z");
  assert.equal(ackStatus(f2, drafts, tasks).done, tasks.length - 1);
  assert.equal(frameAcked(f2, "t0", drafts.t0), true);
  assert.equal(frameAcked(f2, "t1", drafts.t1), false);
});

test("F08 ngày trong kế hoạch ↔ ngày lịch khớp với hạn của việc tạo ra", () => {
  assert.equal(dayToDate(TODAY, 14), "2026-12-15");
  assert.equal(dateToDay(TODAY, "2026-12-15"), 14);
  const p = validatePlan(rulePlan({ brief: BRIEF, deadline: "2026-12-15", today: TODAY })).plan;
  const t = planToTasks(p, { today: TODAY });
  assert.equal(t[0].dueDate, dayToDate(TODAY, p.chapters[0].deadlineDay));
});
