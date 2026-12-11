/** Run: npm test. Pure helpers, no DB or network. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { tierLabel, dayKey, groupByDay, countInRange, weekDays, monthCells, addMonthKey, parseAnswers, answerRows } from "../client/src/lib/surveyCalendar";

test("tier labels: five known plans, explicit Other and Unknown", () => {
  assert.deepEqual(["free", "starter", "growth", "pro", "elite"].map(tierLabel), ["Free", "Tier 2 · Starter", "Tier 3 · Growth", "Tier 4 · Pro", "Elite (Tier 5)"]);
  assert.equal(tierLabel("growth_video"), "Other: growth_video"); assert.equal(tierLabel(null), "Unknown tier"); assert.equal(tierLabel(""), "Unknown tier");
});

test("completed_at is bucketed by the viewer's local day; unknown dates stay out", () => {
  const ts = "2026-12-09T20:30:00Z";
  assert.equal(dayKey(ts, "UTC"), "2026-12-09"); assert.equal(dayKey(ts, "Asia/Dubai"), "2026-12-10"); assert.equal(dayKey(ts, "America/Los_Angeles"), "2026-12-09");
  assert.equal(dayKey(null, "UTC"), null); assert.equal(dayKey("", "UTC"), null); assert.equal(dayKey("not a date", "UTC"), null);
  const g = groupByDay([{ completed_at: ts }, { completed_at: "2026-12-09T01:00:00Z" }, { completed_at: null }, { completed_at: "garbage" }], "Asia/Dubai");
  assert.equal(g.dated, 2); assert.equal(g.undated, 2); assert.deepEqual(Object.keys(g.byDay).sort(), ["2026-12-09", "2026-12-10"]);
  assert.equal(countInRange(g, weekDays("2026-12-10")), 2); assert.equal(countInRange(g, [null, "2026-12-10"]), 1);
});

test("week and month ranges", () => {
  assert.deepEqual(weekDays("2026-12-10"), ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
  assert.deepEqual(weekDays("2026-12-31").slice(-1), ["2027-01-02"]);
  const cells = monthCells("2026-12-15"); assert.equal(cells.filter(Boolean).length, 31); assert.equal(cells.findIndex(Boolean), 2); // Dec 1 2026 is a Tuesday
  assert.equal(monthCells("2028-02-10").filter(Boolean).length, 29);
  assert.equal(addMonthKey("2026-12-15", 1), "2027-01-01"); assert.equal(addMonthKey("2026-01-31", -1), "2025-12-01");
});

test("answers: object, legacy JSON string, unparseable text and missing are all kept or reported", () => {
  assert.deepEqual(parseAnswers({ eliteInterest: "yes" }).entries, [["eliteInterest", "yes"]]);
  assert.deepEqual(parseAnswers('{"a":1,"old_q":["x"]}').entries, [["a", 1], ["old_q", ["x"]]]);
  assert.equal(parseAnswers("free text not json").unparsed, "free text not json");
  assert.deepEqual(parseAnswers(null), { entries: [], unparsed: null }); assert.deepEqual(parseAnswers(""), { entries: [], unparsed: null });
  assert.equal(parseAnswers(42).unparsed, "42");
  const rows = answerRows({ field: "Fitness", platform: "Instagram", follower_count: "0 – 500", struggles: ["Consistency"] });
  const by = Object.fromEntries(rows.map(r => [r.label, r.value]));
  assert.equal(by["Fields"], "Fitness"); assert.equal(by["Platforms"], "Instagram"); assert.equal(by["Struggles"], "Consistency"); assert.equal(by["Monthly revenue"], ""); assert.equal(rows.length, 15);
});
