/**
 * Pure planning logic for the clip-to-everywhere pipeline. No DB, no network.
 * Everything here is deterministic so it can be unit tested.
 */
export type Platform = "youtube" | "instagram" | "x" | "linkedin";
/** Platforms with a working publisher adapter today. Others are rejected at approve time. */
export const SUPPORTED_PLATFORMS: Platform[] = ["youtube"];

export type PlanCaps = { maxClipsPerBatch: number; maxClipsPerMonth: number };
const CAPS: Record<string, PlanCaps> = {
  free: { maxClipsPerBatch: 0, maxClipsPerMonth: 0 },
  growth: { maxClipsPerBatch: 10, maxClipsPerMonth: 30 },
  pro: { maxClipsPerBatch: 20, maxClipsPerMonth: 100 },
  growth_video: { maxClipsPerBatch: 20, maxClipsPerMonth: 100 },
};
/** Unknown plans get the free caps (fail closed): heavy render/publish work is never granted by accident. */
export function capsForPlan(planId: string | null | undefined): PlanCaps {
  return CAPS[String(planId || "free")] ?? CAPS.free;
}

export type ClipInput = { title: string; startSeconds: number; endSeconds: number; clipUrl?: string; hook?: string; caption?: string };

export function validateClips(clips: ClipInput[], caps: PlanCaps, usedThisMonth: number): string | null {
  if (!Array.isArray(clips) || clips.length === 0) return "at least one clip is required";
  if (caps.maxClipsPerBatch === 0) return "your plan does not include clip auto-posting";
  if (clips.length > caps.maxClipsPerBatch) return `your plan allows ${caps.maxClipsPerBatch} clips per batch`;
  if (usedThisMonth + clips.length > caps.maxClipsPerMonth) return `monthly clip limit reached (${caps.maxClipsPerMonth})`;
  for (const c of clips) {
    const d = c.endSeconds - c.startSeconds;
    if (!c.title?.trim()) return "every clip needs a title";
    if (!(d > 0 && d <= 180)) return "clip length must be between 1 and 180 seconds";
  }
  return null;
}

/**
 * Spread clips over days: `perDay` clips per day at the given hours (UTC), starting at the next
 * slot after `from`. Returns one Date per clip, strictly increasing.
 */
export function planSlots(count: number, from: Date, opts: { perDay?: number; hoursUtc?: number[] } = {}): Date[] {
  const hours = (opts.hoursUtc?.length ? [...opts.hoursUtc] : [13, 17, 21]).sort((a, b) => a - b);
  const perDay = Math.max(1, Math.min(opts.perDay ?? 1, hours.length));
  const used = hours.slice(0, perDay);
  const out: Date[] = [];
  const day = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  while (out.length < count) {
    for (const h of used) {
      const t = new Date(day.getTime() + h * 3600_000);
      if (t.getTime() > from.getTime() + 5 * 60_000 && out.length < count) out.push(t);
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return out;
}

/** YouTube Shorts metadata: title <= 100 chars, #Shorts tag so the clip is treated as a Short. */
export function youtubeMeta(item: { title: string; hook?: string | null; caption?: string | null }) {
  const title = (item.hook?.trim() || item.title.trim()).slice(0, 92).trimEnd();
  const base = (item.caption?.trim() || "").slice(0, 4800);
  return { title: title.includes("#Shorts") ? title : `${title} #Shorts`.slice(0, 100), description: `${base}${base ? "\n\n" : ""}#Shorts`, tags: ["Shorts"] };
}
