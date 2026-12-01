import test from "node:test";
import assert from "node:assert/strict";
import { riskReasons, summarizeProjects, taskProgress, type Task } from "../client/src/lib/projectTracker";

const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };
const mk = (o: Partial<Task>): Task => ({ id: "x", title: "t", project: "P", assignee: "Me", due: "", stage: "doing", created: Date.now() - 10 * 86400000, ...o });

test("overdue open task is at risk, done task never is", () => {
  assert.deepEqual(riskReasons(mk({ due: day(-1) })), ["Overdue"]);
  assert.deepEqual(riskReasons(mk({ due: day(-1), stage: "done" })), []);
});
test("due within 2 days with low progress is at risk; high progress is not", () => {
  assert.ok(riskReasons(mk({ due: day(1), progress: 20 })).length === 1);
  assert.equal(riskReasons(mk({ due: day(1), progress: 80 })).length, 0);
  assert.equal(riskReasons(mk({ due: day(10), progress: 0 })).length, 0);
});
test("manual flag marks at risk", () => {
  assert.deepEqual(riskReasons(mk({ atRisk: true })), ["Flagged at risk"]);
});
test("progress defaults from stage and clamps", () => {
  assert.equal(taskProgress(mk({ stage: "review" })), 75);
  assert.equal(taskProgress(mk({ progress: 500 })), 100);
});
test("project health: off track, at risk, on track, complete", () => {
  const s = (ts: Task[]) => summarizeProjects(ts)[0];
  assert.equal(s([mk({ due: day(-2) })]).health, "off");
  assert.equal(s([mk({ atRisk: true }), mk({})]).health, "risk");
  assert.equal(s([mk({ due: day(30), progress: 40 })]).health, "ok");
  assert.equal(s([mk({ stage: "done" })]).health, "complete");
  // 10 days elapsed of 12 total, only 10% progress => behind schedule
  assert.equal(s([mk({ due: day(2), progress: 10, stage: "plan" })]).health, "off");
});
test("projects are grouped with rolled-up progress", () => {
  const r = summarizeProjects([mk({ project: "A", stage: "done" }), mk({ project: "A", stage: "plan" }), mk({ project: "B" })]);
  const a = r.find(p => p.name === "A")!;
  assert.equal(a.total, 2); assert.equal(a.done, 1); assert.equal(a.progress, 50);
  assert.equal(r.length, 2);
});
