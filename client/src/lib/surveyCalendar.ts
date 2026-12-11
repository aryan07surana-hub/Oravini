/** Pure helpers for the admin Survey Responses list and calendar (no React, no network). */

export const SURVEY_NAME = "Onboarding survey";

/** Current plan -> label. Anything that is not one of the five known plans is shown explicitly as Other. */
export function tierLabel(plan?: string | null): string {
  switch (plan) {
    case "free": return "Free";
    case "starter": return "Tier 2 · Starter";
    case "growth": return "Tier 3 · Growth";
    case "pro": return "Tier 4 · Pro";
    case "elite": return "Elite (Tier 5)";
    case undefined: case null: case "": return "Unknown tier";
    default: return `Other: ${plan}`;
  }
}

/** Local calendar day (YYYY-MM-DD) of a timestamp in `tz`. Missing or invalid timestamps have no day. */
export function dayKey(ts: unknown, tz: string): string | null {
  if (ts === null || ts === undefined || ts === "") return null;
  const d = new Date(ts as any);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

const toUtc = (k: string) => { const [y, m, d] = k.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (k: string, n: number) => { const d = toUtc(k); d.setUTCDate(d.getUTCDate() + n); return fromUtc(d); };
/** Sunday-first, like the signup calendar. */
export const weekStart = (k: string) => addDays(k, -toUtc(k).getUTCDay());
export const weekDays = (k: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(k), i));
export const monthOf = (k: string) => k.slice(0, 7);
export const addMonthKey = (k: string, n: number) => { const d = toUtc(`${monthOf(k)}-01`); d.setUTCMonth(d.getUTCMonth() + n); return fromUtc(d); };
/** Month grid: null pads, then every day key of the month. */
export function monthCells(k: string): (string | null)[] {
  const first = `${monthOf(k)}-01`, last = addDays(addMonthKey(first, 1), -1);
  const lead = toUtc(first).getUTCDay(), days = Number(last.slice(8));
  return [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${monthOf(k)}-${String(i + 1).padStart(2, "0")}`)];
}

export type Grouped<T> = { byDay: Record<string, T[]>; dated: number; undated: number };
/** Groups by the local day of completed_at (latest saved response). Rows without a usable date stay out of the calendar. */
export function groupByDay<T extends { completed_at?: unknown }>(rows: T[], tz: string): Grouped<T> {
  const byDay: Record<string, T[]> = {}; let undated = 0;
  for (const r of rows) { const k = dayKey(r.completed_at, tz); if (!k) { undated++; continue; } (byDay[k] ??= []).push(r); }
  return { byDay, dated: rows.length - undated, undated };
}
export const countInRange = (g: Grouped<unknown>, keys: (string | null)[]) => keys.reduce((n, k) => n + (k ? g.byDay[k]?.length ?? 0 : 0), 0);

/** `answers` may be an object, a JSON string from older saves, or missing. Nothing is dropped silently. */
export function parseAnswers(raw: unknown): { entries: [string, unknown][]; unparsed: string | null } {
  let v = raw;
  if (typeof v === "string") { const t = v.trim(); if (!t) return { entries: [], unparsed: null }; try { v = JSON.parse(t); } catch { return { entries: [], unparsed: t }; } }
  if (v && typeof v === "object" && !Array.isArray(v)) return { entries: Object.entries(v as object), unparsed: null };
  if (v === null || v === undefined) return { entries: [], unparsed: null };
  return { entries: [], unparsed: JSON.stringify(v) };
}

export const display = (v: unknown): string => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length) ? "" : Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v);

/** Every stored survey column in a fixed order. `value` is "" when missing so the UI can say "Not answered". */
export function answerRows(s: any): { label: string; value: string }[] {
  const list = (a: any, single?: any) => display(Array.isArray(a) && a.length ? a : single);
  return [
    ["How well they know the topic", display(s.awareness)], ["Describes them", display(s.descriptor)], ["Experience", display(s.experience)],
    ["Fields", list(s.fields, s.field)], ["Struggles", list(s.struggles)], ["Content types", list(s.content_types)],
    ["Platforms", list(s.platforms, s.platform)], ["Followers", display(s.follower_count)], ["Monthly revenue", display(s.monthly_revenue)],
    ["Primary goal", display(s.primary_goal)], ["Weekly time", display(s.weekly_time)], ["Monetization", list(s.monetization_models)],
    ["Heard about us", list(s.heard_about)], ["Instagram", display(s.instagram_link)], ["YouTube", display(s.youtube_link)],
  ].map(([label, value]) => ({ label, value }));
}
