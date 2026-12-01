import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseTimestampToSec,
  parseRangeSec,
  fmtClock,
  fmtTimecode,
  frameNumber,
  niceTickStep,
  buildTimelineModel,
  buildSmartCutItems,
} from "../client/src/lib/editPlanTimeline";

test("parseTimestampToSec handles common AI label formats", () => {
  assert.equal(parseTimestampToSec("0:05"), 5);
  assert.equal(parseTimestampToSec("1:30"), 90);
  assert.equal(parseTimestampToSec("1:02:30"), 3750);
  assert.equal(parseTimestampToSec("5s"), 5);
  assert.equal(parseTimestampToSec("5.5s"), 5.5);
  assert.equal(parseTimestampToSec("~12 sec"), 12);
  assert.equal(parseTimestampToSec("1m 5s"), 65);
  assert.equal(parseTimestampToSec("0-5s"), 0); // range → start
  assert.equal(parseTimestampToSec("0:05–0:12"), 5); // range → start
  assert.equal(parseTimestampToSec("45"), 45);
});

test("parseTimestampToSec returns null on junk", () => {
  assert.equal(parseTimestampToSec(undefined), null);
  assert.equal(parseTimestampToSec(""), null);
  assert.equal(parseTimestampToSec("later"), null);
  assert.equal(parseTimestampToSec("--"), null);
});

test("parseRangeSec combines start/end labels", () => {
  assert.deepEqual(parseRangeSec("0:05", "0:12"), { start: 5, end: 12 });
  assert.deepEqual(parseRangeSec("0-5s", undefined), { start: 0, end: 5 });
  assert.equal(parseRangeSec("soon", "0:12"), null);
  assert.equal(parseRangeSec("0:12", "0:05"), null); // end must exceed start
});

test("fmtClock and fmtTimecode format seconds", () => {
  assert.equal(fmtClock(65), "1:05");
  assert.equal(fmtClock(0), "0:00");
  assert.equal(fmtTimecode(5.5, 30), "0:05:15");
  assert.equal(fmtTimecode(65, 30), "1:05:00");
  assert.equal(frameNumber(5.5, 30), 165);
});

test("niceTickStep picks readable steps", () => {
  assert.equal(niceTickStep(30), 5);
  assert.equal(niceTickStep(60), 10);
  assert.equal(niceTickStep(600), 120);
});

const PLAN = [
  { id: 1, startLabel: "0:00", endLabel: "0:05", label: "Hook", type: "hook", action: "KEEP" },
  { id: 2, startLabel: "0:05", endLabel: "0:25", label: "Body", type: "body", action: "TRIM" },
  { id: 3, startLabel: "0:25", endLabel: "0:30", label: "CTA", type: "cta", action: "ADD" },
];

test("buildTimelineModel is proportional and time-accurate when times parse", () => {
  const m = buildTimelineModel(PLAN as any, [], []);
  assert.equal(m.accurate, true);
  assert.equal(m.totalSec, 30);
  assert.equal(m.segments.length, 3);
  // Hook 0-5s of 30s → left 0%, width ~16.67%
  assert.equal(m.segments[0].leftPct, 0);
  assert.ok(Math.abs(m.segments[0].widthPct - (5 / 30) * 100) < 0.01);
  // Body 5-25s → left ~16.67%, width ~66.67%
  assert.ok(Math.abs(m.segments[1].leftPct - (5 / 30) * 100) < 0.01);
  assert.ok(Math.abs(m.segments[1].widthPct - (20 / 30) * 100) < 0.01);
  assert.ok(m.ticks.length >= 4 && m.ticks[0] === 0);
});

test("buildTimelineModel positions cut and visual markers on the time axis", () => {
  const m = buildTimelineModel(
    PLAN as any,
    [{ timestamp: "0:10", reason: "dead air", severity: "high", fix: "jump cut" }],
    [{ timestamp: "0:03", type: "zoom", description: "punch in" }] as any,
  );
  assert.equal(m.cutMarkers.length, 1);
  assert.ok(Math.abs(m.cutMarkers[0].posPct - (10 / 30) * 100) < 0.01);
  assert.equal(m.visualMarkers.length, 1);
  assert.ok(Math.abs(m.visualMarkers[0].sec - 3) < 0.001);
});

test("buildTimelineModel falls back to equal widths when times are missing", () => {
  const m = buildTimelineModel(
    [{ label: "A" }, { label: "B" }] as any,
    [],
    [],
  );
  assert.equal(m.accurate, false);
  assert.equal(m.segments[0].widthPct, 50);
  assert.equal(m.segments[1].leftPct, 50);
});

test("buildSmartCutItems merges cuts and visuals, time-sorted, with timecodes", () => {
  const items = buildSmartCutItems(
    [
      { timestamp: "0:20", reason: "long pause", severity: "high", fix: "cut it" },
      { timestamp: "0:08", reason: "filler word", severity: "medium", fix: "trim" },
    ],
    [
      { timestamp: "0:03", type: "zoom", description: "zoom on reaction" },
      { timestamp: "0:12", type: "broll", description: "product close-up" },
    ] as any,
  );
  assert.equal(items.length, 4);
  assert.deepEqual(
    items.map((i) => [i.kind, i.sec]),
    [["zoom", 3], ["cut", 8], ["broll", 12], ["cut", 20]],
  );
  assert.equal(items[1].timecode, "0:08:00");
  assert.equal(items[1].severity, "medium");
  assert.equal(items[0].title, "zoom on reaction");
});

test("buildSmartCutItems keeps unparseable timestamps last", () => {
  const items = buildSmartCutItems(
    [{ timestamp: "mid-video", reason: "something", severity: "low", fix: "x" }],
    [{ timestamp: "0:02", type: "zoom", description: "punch" }] as any,
  );
  assert.equal(items[0].kind, "zoom");
  assert.equal(items[1].sec, null);
  assert.equal(items[1].timecode, "mid-video");
});
