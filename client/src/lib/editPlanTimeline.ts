/**
 * Edit-plan timeline math: parse the AI edit plan's timestamps into seconds,
 * build a proportional (time-accurate) timeline model, and merge cut / zoom /
 * b-roll suggestions into one time-sorted list.
 *
 * Pure functions, no DOM — unit-tested in tests/editPlanTimeline.test.ts.
 */

export const DEFAULT_FPS = 30;

export interface TimelineSegment {
  id?: number | string;
  startLabel?: string;
  endLabel?: string;
  label?: string;
  type?: string;
  action?: string;
  note?: string;
  energyLevel?: number;
}

export interface CutSuggestion {
  timestamp?: string;
  reason?: string;
  severity?: "high" | "medium" | "low" | string;
  fix?: string;
}

export interface VisualSuggestion {
  timestamp?: string;
  type?: "zoom" | "broll" | "text-overlay" | "transition" | "effect" | string;
  description?: string;
}

/** Parse a single timestamp label into seconds. Handles "0:05", "1:02:30",
 *  "5s", "5.5s", "~5 sec", "1m 5s" and ranges like "0-5s" (takes the start).
 *  Returns null when nothing numeric can be found. */
export function parseTimestampToSec(raw: string | null | undefined): number | null {
  if (!raw) return null;
  let s = String(raw).trim().toLowerCase();
  if (!s) return null;
  // A range ("0-5s", "0:05–0:12") — take the first value.
  const rangeM = s.match(/^[^0-9]*(\d+(?::\d+){0,2}(?:\.\d+)?)\s*[–—-]\s*\d/);
  if (rangeM) s = rangeM[1];
  s = s.replace(/^[~≈\s]+/, "").replace(/(sec(onds?)?|s)$/i, "").trim();

  // "1m 5s" style
  const ms = s.match(/^(?:(\d+)\s*m(?:in)?\s*)?(?:(\d+(?:\.\d+)?)\s*s?)?$/);
  if (ms && (ms[1] || ms[2])) {
    const minutes = ms[1] ? parseInt(ms[1], 10) : 0;
    const secs = ms[2] ? parseFloat(ms[2]) : 0;
    return minutes * 60 + secs;
  }
  // "h:mm:ss" / "mm:ss" / bare seconds
  if (/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(s)) {
    const parts = s.split(":");
    let sec = 0;
    for (const p of parts) sec = sec * 60 + parseFloat(p);
    return Number.isFinite(sec) ? sec : null;
  }
  return null;
}

/** Parse a segment's start/end labels into a second range. The start label may
 *  itself be a range ("0-5s"); otherwise endLabel supplies the end. */
export function parseRangeSec(startLabel?: string, endLabel?: string): { start: number; end: number } | null {
  const start = parseTimestampToSec(startLabel);
  if (start == null) return null;
  let end = parseTimestampToSec(endLabel);
  if (end == null && startLabel) {
    const m = String(startLabel).match(/[–—-]\s*(\d+(?::\d+){0,2}(?:\.\d+)?)/);
    if (m) end = parseTimestampToSec(m[1]);
  }
  if (end == null || end <= start) return null;
  return { start, end };
}

/** Seconds → "m:ss" clock label. */
export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** Seconds → "m:ss:ff" timecode at the given frame rate. */
export function fmtTimecode(sec: number, fps: number = DEFAULT_FPS): string {
  const total = Math.max(0, sec);
  const whole = Math.floor(total);
  const frame = Math.min(fps - 1, Math.round((total - whole) * fps));
  const m = Math.floor(whole / 60);
  return `${m}:${String(whole % 60).padStart(2, "0")}:${String(frame).padStart(2, "0")}`;
}

/** Absolute frame number at the given frame rate. */
export function frameNumber(sec: number, fps: number = DEFAULT_FPS): number {
  return Math.max(0, Math.round(sec * fps));
}

/** Pick a "nice" ruler step so ~6-10 ticks span the timeline. */
export function niceTickStep(totalSec: number, targetTicks = 8): number {
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  for (const st of steps) if (totalSec / st <= targetTicks + 1) return st;
  return steps[steps.length - 1];
}

export interface TimelineSegmentBar {
  index: number;
  start: number;
  end: number;
  leftPct: number;
  widthPct: number;
}

export interface TimelineMarker {
  index: number;
  sec: number;
  posPct: number;
}

export interface TimelineModel {
  /** True when every segment had parseable times (proportional layout). */
  accurate: boolean;
  totalSec: number;
  segments: TimelineSegmentBar[];
  cutMarkers: TimelineMarker[];
  visualMarkers: TimelineMarker[];
  /** Ruler tick positions in seconds. */
  ticks: number[];
}

/** Build the timeline model. Proportional when all segment times parse;
 *  otherwise falls back to equal-width segments (accurate = false). */
export function buildTimelineModel(
  timeline: TimelineSegment[],
  cuts: CutSuggestion[] = [],
  visuals: VisualSuggestion[] = [],
): TimelineModel {
  const segs = Array.isArray(timeline) ? timeline : [];
  const parsed = segs.map((s) => parseRangeSec(s.startLabel, s.endLabel));
  const accurate = segs.length > 0 && parsed.every((p) => p != null);

  let totalSec = 0;
  let segments: TimelineSegmentBar[] = [];

  if (accurate) {
    totalSec = Math.max(...(parsed as { start: number; end: number }[]).map((p) => p.end), 1);
    segments = (parsed as { start: number; end: number }[]).map((p, i) => ({
      index: i,
      start: p.start,
      end: p.end,
      leftPct: (p.start / totalSec) * 100,
      widthPct: Math.max(((p.end - p.start) / totalSec) * 100, 0.6),
    }));
  } else {
    // Fallback: equal widths; estimate total from any parseable ends.
    const ends = segs.map((s) => parseTimestampToSec(s.endLabel)).filter((n): n is number => n != null);
    totalSec = ends.length ? Math.max(...ends) : segs.length * 5;
    if (totalSec <= 0) totalSec = 1;
    const n = Math.max(segs.length, 1);
    segments = segs.map((_, i) => ({
      index: i,
      start: (i / n) * totalSec,
      end: ((i + 1) / n) * totalSec,
      leftPct: (i / n) * 100,
      widthPct: 100 / n,
    }));
  }

  const toMarker = (t: string | undefined, index: number): TimelineMarker | null => {
    const sec = parseTimestampToSec(t);
    if (sec == null) return null;
    const clamped = Math.min(Math.max(sec, 0), totalSec);
    return { index, sec, posPct: (clamped / totalSec) * 100 };
  };

  const cutMarkers = (Array.isArray(cuts) ? cuts : [])
    .map((c, i) => toMarker(c.timestamp, i))
    .filter((m): m is TimelineMarker => m != null);
  const visualMarkers = (Array.isArray(visuals) ? visuals : [])
    .map((v, i) => toMarker(v.timestamp, i))
    .filter((m): m is TimelineMarker => m != null);

  const step = niceTickStep(totalSec);
  const ticks: number[] = [];
  for (let t = 0; t <= totalSec + 1e-6; t += step) ticks.push(Math.round(t * 100) / 100);

  return { accurate, totalSec, segments, cutMarkers, visualMarkers, ticks };
}

export interface SmartCutItem {
  kind: "cut" | "zoom" | "broll" | "text-overlay" | "transition" | "effect" | string;
  sec: number | null;
  timecode: string;
  title: string;
  detail: string;
  severity?: string;
  sourceIndex: number;
}

/** Merge cut suggestions and visual moves (zooms, b-roll, …) into one
 *  time-sorted list for the Smart Cut Suggestions panel. */
export function buildSmartCutItems(
  cuts: CutSuggestion[] = [],
  visuals: VisualSuggestion[] = [],
  fps: number = DEFAULT_FPS,
): SmartCutItem[] {
  const items: SmartCutItem[] = [];
  (Array.isArray(cuts) ? cuts : []).forEach((c, i) => {
    const sec = parseTimestampToSec(c.timestamp);
    items.push({
      kind: "cut",
      sec,
      timecode: sec != null ? fmtTimecode(sec, fps) : (c.timestamp || "—"),
      title: c.reason || "Cut",
      detail: c.fix || "",
      severity: c.severity || "medium",
      sourceIndex: i,
    });
  });
  (Array.isArray(visuals) ? visuals : []).forEach((v, i) => {
    const sec = parseTimestampToSec(v.timestamp);
    items.push({
      kind: v.type || "effect",
      sec,
      timecode: sec != null ? fmtTimecode(sec, fps) : (v.timestamp || "—"),
      title: v.description || String(v.type || "visual"),
      detail: "",
      sourceIndex: i,
    });
  });
  items.sort((a, b) => {
    if (a.sec == null && b.sec == null) return 0;
    if (a.sec == null) return 1;
    if (b.sec == null) return -1;
    return a.sec - b.sec;
  });
  return items;
}
