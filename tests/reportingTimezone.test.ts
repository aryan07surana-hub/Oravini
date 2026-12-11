/** Run: npm test. Pure, no DB or network. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveReportingZone, reportingZoneLabel } from "../client/src/lib/reportingTimezone";

test("reporting zone: a valid browser zone is used and labelled; UTC only as a real fallback", () => {
  assert.deepEqual(resolveReportingZone("Asia/Dubai"), { zone: "Asia/Dubai", source: "browser" });
  assert.deepEqual(resolveReportingZone("UTC"), { zone: "UTC", source: "browser" }, "a browser that really is UTC is not a fallback");
  for (const bad of [undefined, null, "", "Not/AZone", 42]) assert.deepEqual(resolveReportingZone(bad), { zone: "UTC", source: "fallback" });
  assert.match(reportingZoneLabel({ zone: "Asia/Dubai", source: "browser" }), /^Asia\/Dubai \(your browser's time zone\)$/);
  assert.match(reportingZoneLabel({ zone: "UTC", source: "fallback" }), /did not report/);
});

test("the reporting zone changes which day a timestamp belongs to (boundary that differs from UTC)", () => {
  const ts = new Date("2026-12-09T20:30:00Z");
  const day = (zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: resolveReportingZone(zone).zone }).format(ts);
  assert.equal(day("UTC"), "2026-12-09"); assert.equal(day("Asia/Dubai"), "2026-12-10"); assert.equal(day("Pacific/Kiritimati"), "2026-12-10"); assert.equal(day("America/Los_Angeles"), "2026-12-09");
});
