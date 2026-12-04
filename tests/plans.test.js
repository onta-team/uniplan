import test from "node:test";
import assert from "node:assert/strict";
import { effectivePlan, extendUntil, groupStats, canUse, billingWorkspaceId, publicFeatures } from "../src/lib/plans.js";

const today = "2026-11-01";

test("Plus/Pro còn hiệu lực tới hết ngày hết hạn, sau đó về Free", () => {
  assert.equal(effectivePlan({ tier: "plus", until: "2026-11-01" }, today).tier, "plus");
  assert.equal(effectivePlan({ tier: "pro", until: "2026-10-31" }, today).tier, "free");
  assert.equal(effectivePlan({ tier: "pro", until: "2026-10-31" }, today).expired, true);
  assert.equal(effectivePlan({ tier: "gold", until: "2027-01-01" }, today).tier, "free");
  assert.equal(effectivePlan(undefined, today).tier, "free");
});

test("gia hạn cùng hạng cộng tiếp; đổi hạng hoặc hết hạn tính từ hôm nay", () => {
  assert.equal(extendUntil(undefined, "plus", 30, today), "2026-11-30");
  assert.equal(extendUntil({ tier: "plus", until: "2026-11-10" }, "plus", 30, today), "2026-12-10");
  assert.equal(extendUntil({ tier: "plus", until: "2026-11-10" }, "pro", 30, today), "2026-11-30");
  assert.equal(extendUntil({ tier: "pro", until: "2026-10-01" }, "pro", 30, today), "2026-11-30");
});

test("tính năng thử nghiệm dùng được với gói đủ hạng; sắp có thì chưa; hạng thấp không dùng tính năng hạng cao", () => {
  assert.equal(canUse("study_engine", { tier: "plus" }), true);
  assert.equal(canUse("study_engine", { tier: "pro" }), true, "Pro kế thừa Plus");
  assert.equal(canUse("study_engine", { tier: "free" }), false);
  assert.equal(canUse("requirement_checker", { tier: "plus" }), false);
  assert.equal(canUse("requirement_checker", { tier: "pro" }), true);
  assert.equal(canUse("document_repair", { tier: "plus" }), true);
  assert.equal(canUse("library", { tier: "free" }), false);
  assert.equal(canUse("project_studio", { tier: "pro" }), true);
  assert.equal(canUse("project_studio", { tier: "plus" }), false);
  assert.equal(canUse("khong_co", { tier: "pro" }), false);
});

test("thứ tự công bố đúng như đã chốt; Change Control dành cho Pro", () => {
  assert.deepEqual(publicFeatures().map(f => f.id), ["rescue_assist", "work_desk", "rescue_mission", "group_delivery", "ai_planning", "requirement_checker", "study_engine", "document_repair", "library", "project_studio", "change_control"]);
  assert.deepEqual(publicFeatures().filter(f => f.extra).map(f => f.id), ["study_engine", "document_repair", "library", "change_control"]);
  assert.equal(canUse("group_delivery", { tier: "pro" }), true);
  assert.equal(canUse("group_delivery", { tier: "plus" }), false);
  assert.equal(canUse("change_control", { tier: "pro" }), true);
  assert.equal(canUse("change_control", { tier: "plus" }), false);
  assert.equal(canUse("ai_planning", { tier: "pro" }), true);
  assert.equal(canUse("ai_planning", { tier: "plus" }), false);
});

test("mỗi tính năng công bố đều ghi rõ phần nào có ngay, phần nào cần AI", () => {
  for (const f of publicFeatures()) {
    assert.ok(f.bullets.length > 0, f.id);
    assert.ok(f.bullets.every(([, k]) => ["now", "soon", "ai"].includes(k)), f.id);
    if (f.status === "dev") assert.ok(f.bullets.every(([, k]) => k !== "now"), `${f.id} chưa dùng được thì không ghi Có ngay`);
    if (f.status === "soon" || f.status === "later") assert.ok(f.bullets.every(([, k]) => k === "ai"), `${f.id} chưa có phần dùng ngay`);
  }
});

test("billingWorkspaceId dùng chung cho nhóm học tập và workspace", () => {
  assert.equal(billingWorkspaceId("project", "abc"), "project_abc");
  assert.equal(billingWorkspaceId("work", "xyz"), "workspace_xyz");
  assert.equal(billingWorkspaceId("family", "xyz"), "workspace_xyz");
});

test("thống kê nhóm cho trang quản trị", () => {
  const groups = [{ bid: "a" }, { bid: "b" }, { bid: "c" }, { bid: "d" }];
  const plans = { a: { tier: "plus", until: "2026-11-05" }, b: { tier: "pro", until: "2027-01-01" }, c: { tier: "pro", until: "2026-01-01" } };
  assert.deepEqual(groupStats(groups, plans, today), { total: 4, plus: 1, pro: 1, expiring: 1 });
});

test("Phản hồi #2: kiểm tra kế hoạch sau khi tạo nhóm – nêu vấn đề, không tự sửa", async () => {
  const { setupIssues } = await import("../src/lib/setupCheck.js");
  const project = { id: "p", deadline: "2026-12-20", leaderId: "l", members: { l: { role: "leader", name: "L" }, a: { role: "member", name: "An" }, b: { role: "member", name: "Bình" } }, memberIds: ["l", "a", "b"] };
  const tasks = [
    { id: "t1", title: "Số liệu", assigneeId: "a", dueDate: "2026-12-12", expectedOutput: "Bảng" },
    { id: "t2", title: "Phân tích", assigneeId: "", dueDate: "2026-12-11", dependsOn: ["t1"], expectedOutput: "" },
    { id: "t3", title: "Tổng hợp", assigneeId: "a", dueDate: "2026-12-20", expectedOutput: "Bài" }
  ];
  const kinds = setupIssues(project, tasks).map(i => i.kind);
  for (const k of ["no_output", "dep_order", "no_review_time"]) assert.ok(kinds.includes(k), k);
  // Phần chưa giao = đang chờ thành viên tự nhận (Mission Card): còn xa hạn thì không báo lỗi; còn ≤ 3 ngày mà chưa ai nhận thì báo
  assert.ok(!kinds.includes("unassigned"));
  const soon = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  assert.ok(setupIssues(project, [...tasks, { id: "t4", title: "Kết luận", assigneeId: "", dueDate: soon, expectedOutput: "x" }]).some(i => i.kind === "unassigned" && i.taskId === "t4"));
  // Việc ghép bài cuối không phải phần để tự nhận → chưa giao là lỗi
  assert.ok(setupIssues(project, [{ id: "f", title: "Ghép bài", assigneeId: "", final: true, dueDate: "2026-12-18", expectedOutput: "x" }]).some(i => i.kind === "unassigned" && i.taskId === "f"));
  // Nhóm chọn "Giữ kế hoạch" cho một vấn đề → không nhắc lại vấn đề đó
  const kept = setupIssues({ ...project, setupKeep: { "no_review_time:p": true } }, tasks).map(i => i.kind);
  assert.ok(!kept.includes("no_review_time"));
  assert.equal(tasks[1].dueDate, "2026-12-11"); // không tự sửa dữ liệu
});
