// Pure, I/O-free evidence logic shared by Competitor Study (breakouts) and Post Next (ideas).
// Rule: a view count is only compared with another view count that was OBSERVED at the same
// post age (48h) for the same account + platform + verified short-form. Nothing is interpolated,
// extrapolated, or inferred from duration/lifetime counts of differently aged posts.

export type Platform = "instagram" | "youtube";
export type TargetFormat = "reel" | "short" | "both";
export type AccountState = "ready" | "learning" | "unavailable";

export const SAME_AGE_HOURS = 48;
export const AGE_TOLERANCE_HOURS = 6; // an observation counts as "48h" only within 42h–54h
export const MIN_PRIOR_POSTS = 5;
export const BREAKOUT_MULTIPLE = 2; // views at 48h >= 2x same-age median
export const BREAKOUT_WINDOW_DAYS = 7;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Evidence tags that prove a post is short-form. Duration or view-count heuristics are NOT evidence. */
export const VERIFIED_SHORT_EVIDENCE: Record<Platform, readonly string[]> = {
  instagram: ["ig_clips"], // provider productType === "clips"
  youtube: [], // current YouTube data cannot confirm Shorts; duration and URL shape are never evidence
};

export interface Observation {
  postKey: string;
  postUrl: string;
  postedAt: string; // ISO — as reported by the provider
  observedAt: string; // ISO — when WE fetched it
  views: number | null;
  formatEvidence: string | null;
  caption?: string | null;
  thumbnail?: string | null;
}

export function isVerifiedShortForm(platform: Platform, evidence: string | null | undefined): boolean {
  return !!evidence && VERIFIED_SHORT_EVIDENCE[platform].includes(evidence);
}

export function ageHours(o: Pick<Observation, "postedAt" | "observedAt">): number {
  return (Date.parse(o.observedAt) - Date.parse(o.postedAt)) / HOUR;
}

/** The single observation closest to 48h within tolerance, or null. Never fabricates one. */
export function sameAgeObservation(obs: Observation[]): Observation | null {
  let best: Observation | null = null;
  let bestDist = Infinity;
  for (const o of obs) {
    if (o.views == null || !Number.isFinite(o.views)) continue;
    const a = ageHours(o);
    if (!Number.isFinite(a)) continue;
    const d = Math.abs(a - SAME_AGE_HOURS);
    if (d <= AGE_TOLERANCE_HOURS && d < bestDist) { best = o; bestDist = d; }
  }
  return best;
}

export function median(nums: number[]): number | null {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export interface PostGroup { postKey: string; postUrl: string; postedAt: string; observations: Observation[] }

export function groupByPost(obs: Observation[]): PostGroup[] {
  const map = new Map<string, PostGroup>();
  for (const o of obs) {
    const g = map.get(o.postKey);
    if (g) g.observations.push(o);
    else map.set(o.postKey, { postKey: o.postKey, postUrl: o.postUrl, postedAt: o.postedAt, observations: [o] });
  }
  return [...map.values()];
}

const postVerified = (platform: Platform, g: PostGroup) => g.observations.some((o) => isVerifiedShortForm(platform, o.formatEvidence));

export type VelocityReason =
  | "format_unverified" | "too_new" | "no_same_age_snapshot" | "baseline_building" | "zero_baseline";

export type Velocity =
  | { state: "ready"; views: number; medianViews: number; ratio: number; priorCount: number; ageHours: number; isBreakout: boolean; baselineKeys: string[] }
  | { state: "learning" | "unavailable"; reason: VelocityReason; have?: number; need?: number; hoursUntil?: number };

/**
 * Velocity of one candidate against the SAME account's earlier verified short-form posts, all
 * measured at the same observed age. `groups` must already be scoped to one account + platform.
 */
export function evaluateVelocity(platform: Platform, candidateKey: string, groups: PostGroup[], now = new Date()): Velocity {
  const cand = groups.find((g) => g.postKey === candidateKey);
  if (!cand || !postVerified(platform, cand)) return { state: "unavailable", reason: "format_unverified" };
  const candObs = sameAgeObservation(cand.observations);
  if (!candObs) {
    const ageNow = (now.getTime() - Date.parse(cand.postedAt)) / HOUR;
    if (ageNow < SAME_AGE_HOURS - AGE_TOLERANCE_HOURS) {
      return { state: "learning", reason: "too_new", hoursUntil: Math.ceil(SAME_AGE_HOURS - AGE_TOLERANCE_HOURS - ageNow) };
    }
    return { state: "unavailable", reason: "no_same_age_snapshot" };
  }
  const priors = groups
    .filter((g) => g.postKey !== candidateKey && Date.parse(g.postedAt) < Date.parse(cand.postedAt) && postVerified(platform, g))
    .map((g) => ({ key: g.postKey, o: sameAgeObservation(g.observations) }))
    .filter((p): p is { key: string; o: Observation } => !!p.o);
  if (priors.length < MIN_PRIOR_POSTS) return { state: "learning", reason: "baseline_building", have: priors.length, need: MIN_PRIOR_POSTS };
  const med = median(priors.map((p) => p.o.views as number)) as number;
  if (!(med > 0)) return { state: "unavailable", reason: "zero_baseline" };
  const views = candObs.views as number;
  const ratio = views / med;
  return { state: "ready", views, medianViews: med, ratio, priorCount: priors.length, ageHours: ageHours(candObs), isBreakout: ratio >= BREAKOUT_MULTIPLE, baselineKeys: priors.map((p) => p.key) };
}

export type AccountReason = "scan_error" | "no_snapshots" | "format_unverified" | "baseline_building" | "no_candidate_yet";
export interface AccountStatus { state: AccountState; reason?: AccountReason; detail?: string }

export const YOUTUBE_UNCONFIRMABLE_COPY =
  "Watching only. The data we can read today can't confirm which YouTube videos are Shorts, so we don't collect or compare their views. You can still draft a Short and link it in Tracking yourself.";

export function accountStatus(platform: Platform, obs: Observation[], lastScanError: string | null, now = new Date()): AccountStatus {
  if (platform === "youtube" && VERIFIED_SHORT_EVIDENCE.youtube.length === 0) {
    return { state: "unavailable", reason: "format_unverified", detail: YOUTUBE_UNCONFIRMABLE_COPY };
  }
  if (!obs.length) {
    return lastScanError
      ? { state: "unavailable", reason: "scan_error", detail: lastScanError }
      : { state: "learning", reason: "no_snapshots", detail: "No snapshots yet. The first scan hasn't recorded any posts." };
  }
  const groups = groupByPost(obs);
  const verified = groups.filter((g) => postVerified(platform, g));
  if (!verified.length) {
    return { state: "unavailable", reason: "format_unverified", detail: "No post has provider-verified reel evidence yet." };
  }
  const results = verified.map((g) => evaluateVelocity(platform, g.postKey, groups, now));
  if (results.some((r) => r.state === "ready")) return { state: "ready" };
  const best = Math.max(0, ...results.map((r) => (r.state === "learning" && r.reason === "baseline_building" ? r.have ?? 0 : 0)));
  const sameAge = verified.filter((g) => sameAgeObservation(g.observations)).length;
  return { state: "learning", reason: sameAge ? "baseline_building" : "no_candidate_yet",
    detail: sameAge ? `Learning: ${sameAge} verified post(s) observed at ~48h; need ${MIN_PRIOR_POSTS} earlier ones plus a newer post to compare${best ? ` (best baseline so far: ${best}/${MIN_PRIOR_POSTS})` : ""}.`
      : "Learning: no verified short-form post has been observed at ~48h yet. Snapshots are taken on each scan." };
}

export interface Breakout {
  postKey: string; postUrl: string; postedAt: string; caption: string | null; thumbnail: string | null;
  velocity: Extract<Velocity, { state: "ready" }>;
}

/** Breakouts this week: ready, >= 2x same-age median, posted within the last 7 days. Sorted by ratio. */
export function findBreakouts(platform: Platform, obs: Observation[], now = new Date()): Breakout[] {
  const groups = groupByPost(obs);
  const out: Breakout[] = [];
  for (const g of groups) {
    if (now.getTime() - Date.parse(g.postedAt) > BREAKOUT_WINDOW_DAYS * DAY) continue;
    const v = evaluateVelocity(platform, g.postKey, groups, now);
    if (v.state !== "ready" || !v.isBreakout) continue;
    const latest = [...g.observations].sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0];
    out.push({ postKey: g.postKey, postUrl: g.postUrl, postedAt: g.postedAt, caption: latest.caption ?? null, thumbnail: latest.thumbnail ?? null, velocity: v });
  }
  return out.sort((a, b) => b.velocity.ratio - a.velocity.ratio);
}

export function velocityText(v: Velocity): string {
  if (v.state === "ready") return `${v.views.toLocaleString("en-US")} views at ~48h vs ${Math.round(v.medianViews).toLocaleString("en-US")} median of ${v.priorCount} earlier posts (${v.ratio.toFixed(1)}×)`;
  switch (v.reason) {
    case "format_unverified": return "Short-form format not verified, so it isn't compared.";
    case "too_new": return `Learning: reaches the 48h mark in about ${v.hoursUntil}h.`;
    case "no_same_age_snapshot": return "Unavailable: this post was never observed at ~48h, so older or newer counts are not substituted.";
    case "baseline_building": return `Learning: ${v.have}/${v.need} comparable earlier posts observed at ~48h.`;
    case "zero_baseline": return "Unavailable: same-age median is 0, so no ratio.";
  }
}

// ── URL validation (no network) ───────────────────────────────────────────────

const IG_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com"]);
const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);

function parseHttps(raw: unknown): URL | null {
  if (typeof raw !== "string" || raw.length > 500) return null;
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  return u;
}

/** Canonical public post URL for a platform, or null. IG: /reel|p|tv/CODE. YT: shorts/ID, watch?v=ID, youtu.be/ID. */
export function canonicalPostUrl(platform: Platform, raw: unknown): { url: string; postKey: string; isShortsPath?: boolean } | null {
  const u = parseHttps(raw);
  if (!u) return null;
  if (platform === "instagram") {
    if (!IG_HOSTS.has(u.hostname.toLowerCase())) return null;
    const m = u.pathname.match(/^\/(?:[A-Za-z0-9._]+\/)?(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,20})\/?$/);
    if (!m) return null;
    const kind = m[1] === "reels" ? "reel" : m[1];
    return { url: `https://www.instagram.com/${kind}/${m[2]}/`, postKey: m[2] };
  }
  const host = u.hostname.toLowerCase();
  if (!YT_HOSTS.has(host)) return null;
  let id: string | null = null; let shorts = false;
  if (host === "youtu.be") id = u.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/)?.[1] ?? null;
  else if (u.pathname === "/watch") id = u.searchParams.get("v")?.match(/^[A-Za-z0-9_-]{11}$/)?.[0] ?? null;
  else { const m = u.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})\/?$/); if (m) { id = m[1]; shorts = true; } }
  if (!id) return null;
  return { url: shorts ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`, postKey: id, isShortsPath: shorts };
}

export const platformForFormat = (f: Exclude<TargetFormat, "both">): Platform => (f === "reel" ? "instagram" : "youtube");
export const formatsOf = (t: TargetFormat): Array<Exclude<TargetFormat, "both">> => (t === "both" ? ["reel", "short"] : [t]);

// ── Draft rules ───────────────────────────────────────────────────────────────

export interface DraftFields {
  angle: string; targetFormat: TargetFormat; editPlan: string;
  reelHook: string; reelCaption: string; shortHook: string; shortTitle: string;
}
export const DRAFT_LIMITS = { angle: 1000, editPlan: 6000, hook: 300, caption: 2200, title: 100 } as const;

/** Validates a partial patch; returns only known, trimmed, length-checked fields or an error. */
export function normalizeDraftPatch(input: any): { ok: true; value: Partial<DraftFields> } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "Body required" };
  const out: Partial<DraftFields> = {};
  const str = (k: keyof DraftFields, max: number) => {
    if (input[k] === undefined) return null;
    if (typeof input[k] !== "string") return `${k} must be text`;
    const v = input[k].trim();
    if (v.length > max) return `${k} is too long (max ${max})`;
    (out as any)[k] = v; return null;
  };
  const errs = [str("angle", DRAFT_LIMITS.angle), str("editPlan", DRAFT_LIMITS.editPlan), str("reelHook", DRAFT_LIMITS.hook),
    str("reelCaption", DRAFT_LIMITS.caption), str("shortHook", DRAFT_LIMITS.hook), str("shortTitle", DRAFT_LIMITS.title)].filter(Boolean);
  if (errs.length) return { ok: false, error: errs[0] as string };
  if (input.targetFormat !== undefined) {
    if (!["reel", "short", "both"].includes(input.targetFormat)) return { ok: false, error: "targetFormat must be reel, short or both" };
    out.targetFormat = input.targetFormat;
  }
  return { ok: true, value: out };
}

/** What is still missing before a draft can be marked Ready to record. Empty = ready. */
export function missingForReady(d: DraftFields): string[] {
  const m: string[] = [];
  if (!d.editPlan.trim()) m.push("edit / recording plan");
  const f = formatsOf(d.targetFormat);
  if (f.includes("reel")) { if (!d.reelHook.trim()) m.push("Reel hook"); if (!d.reelCaption.trim()) m.push("Reel caption"); }
  if (f.includes("short")) { if (!d.shortHook.trim()) m.push("Short hook"); if (!d.shortTitle.trim()) m.push("Short title"); }
  return m;
}

/** Why Tracking-based ideas and Tracking-post adaptation are off (shown to creators; see server/creatorWorkflow.ts). */
export const SELF_IDEAS_OFF_COPY =
  "Ideas from your own Tracking posts are off for now. Tracking dates and links are typed in by you and its checkpoint syncs aren't tied to a verified account, so we can't use them as evidence. You can still link posts in Tracking manually.";
