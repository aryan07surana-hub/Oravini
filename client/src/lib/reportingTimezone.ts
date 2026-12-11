/**
 * The ONE place the admin UI decides which timezone day counts are reported in.
 * The Overview scorecard, Overview stats and the Signup Calendar all import it, so they cannot disagree.
 * It is the viewer's browser zone. UTC is used only when the browser gives no usable zone (source = "fallback").
 */
export type ReportingZone = { zone: string; source: "browser" | "fallback" };

const valid = (z: unknown): z is string => {
  if (typeof z !== "string" || !z) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: z }); return true; } catch { return false; }
};

/** Pure, for tests: pick the zone from whatever the runtime reported. */
export function resolveReportingZone(candidate: unknown): ReportingZone {
  return valid(candidate) ? { zone: candidate, source: "browser" } : { zone: "UTC", source: "fallback" };
}

export function getReportingTimezone(): ReportingZone {
  let z: unknown;
  try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { z = undefined; }
  return resolveReportingZone(z);
}

export const REPORTING_TZ: ReportingZone = getReportingTimezone();
/** Short label for UI, e.g. "Asia/Dubai (your browser's time zone)" or "UTC (browser gave no time zone)". */
export const reportingZoneLabel = (r: ReportingZone = REPORTING_TZ) => r.source === "browser" ? `${r.zone} (your browser's time zone)` : "UTC (your browser did not report a time zone)";
