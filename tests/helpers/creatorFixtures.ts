// Fixture-only data for tests and the local preview. Never imported by product code.
import type { Observation } from "../../shared/creatorEvidence";

export const NOW = new Date("2026-06-10T12:00:00Z");
const H = 3_600_000;
const iso = (d: number) => new Date(d).toISOString();

/** One verified short-form post observed at `ageH` hours old (plus a later, larger lifetime count that must never be used). */
export function post(key: string, postedHoursAgo: number, viewsAt48: number | null, opts: { evidence?: string | null; ageH?: number; platform?: "instagram" | "youtube" } = {}): Observation[] {
  const postedAt = NOW.getTime() - postedHoursAgo * H;
  const evidence = opts.evidence === undefined ? "ig_clips" : opts.evidence;
  const out: Observation[] = [];
  const url = (opts.platform ?? "instagram") === "youtube" ? `https://www.youtube.com/shorts/${key.padEnd(11, "x").slice(0, 11)}` : `https://www.instagram.com/reel/${key}/`;
  if (viewsAt48 !== null) out.push({ postKey: key, postUrl: url, postedAt: iso(postedAt), observedAt: iso(postedAt + (opts.ageH ?? 48) * H), views: viewsAt48, formatEvidence: evidence, caption: `caption ${key}` });
  // later lifetime snapshot: deliberately huge so any accidental use is caught
  if (postedHoursAgo > 200) out.push({ postKey: key, postUrl: url, postedAt: iso(postedAt), observedAt: iso(postedAt + 190 * H), views: 9_999_999, formatEvidence: evidence, caption: `caption ${key}` });
  return out;
}

/** 5 prior posts (median 1000 at 48h) + a breakout posted 3 days ago at 4200 at 48h. */
export const readyAccount: Observation[] = [
  ...post("p1", 600, 800), ...post("p2", 500, 1000), ...post("p3", 450, 1200), ...post("p4", 400, 900), ...post("p5", 350, 1100),
  ...post("hit", 72, 4200),
];
export const learningAccount: Observation[] = [...post("p1", 600, 800), ...post("p2", 500, 1000), ...post("p3", 450, 1200), ...post("hit", 72, 4200)];
