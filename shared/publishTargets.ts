// Shared rules for the multi-platform publish queue. Pure functions only, no I/O,
// so the client and server use the same limits and the same state machine.

export const PUBLISH_PLATFORMS = ["youtube", "instagram", "tiktok"] as const;
export type PublishPlatform = (typeof PUBLISH_PLATFORMS)[number];

export const PUBLISH_STATUSES = [
  "scheduled", // waiting for its time
  "publishing", // claimed by a worker
  "published", // done, external id stored
  "failed", // definite failure, safe to retry by creating a new target
  "needs_attention", // ambiguous (e.g. process died after a write). Never auto-replayed.
  "cancelled",
] as const;
export type PublishStatus = (typeof PUBLISH_STATUSES)[number];

const TRANSITIONS: Record<PublishStatus, PublishStatus[]> = {
  scheduled: ["publishing", "cancelled"],
  publishing: ["published", "failed", "needs_attention"],
  published: [],
  failed: [],
  needs_attention: ["published", "failed"], // only a human resolves these
  cancelled: [],
};

export function canTransition(from: PublishStatus, to: PublishStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export const PLATFORM_LIMITS: Record<PublishPlatform, { caption: number; title: number; maxSeconds: number }> = {
  youtube: { caption: 5000, title: 100, maxSeconds: 180 }, // Shorts
  instagram: { caption: 2200, title: 0, maxSeconds: 90 }, // Reels
  tiktok: { caption: 2200, title: 0, maxSeconds: 180 },
};

export interface PublishRequest {
  clipUrl: string;
  title?: string;
  caption?: string;
  platforms: PublishPlatform[];
  scheduledAt?: string; // ISO with offset; omitted means "as soon as possible"
  captions?: Partial<Record<PublishPlatform, string>>; // per-platform override
}

export interface NormalizedTarget {
  platform: PublishPlatform;
  clipUrl: string;
  title: string;
  caption: string;
  scheduledAt: string;
}

export class PublishValidationError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

const len = (s: string) => [...s].length;

export function validatePublishRequest(input: any, now = Date.now()): NormalizedTarget[] {
  if (!input || typeof input !== "object") throw new PublishValidationError("request_invalid");
  let url: URL;
  try {
    url = new URL(String(input.clipUrl));
  } catch {
    throw new PublishValidationError("clip_url_invalid");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.href.length > 4096) {
    throw new PublishValidationError("clip_url_invalid");
  }
  // Server-disk uploads vanish on redeploy, and Instagram/TikTok must fetch a stable public URL.
  if (url.pathname.startsWith("/uploads/")) throw new PublishValidationError("durable_media_required");

  const platforms = Array.isArray(input.platforms) ? [...new Set<string>(input.platforms)] : [];
  if (!platforms.length || platforms.length > PUBLISH_PLATFORMS.length) throw new PublishValidationError("platforms_invalid");
  for (const p of platforms) if (!(PUBLISH_PLATFORMS as readonly string[]).includes(p)) throw new PublishValidationError("platforms_invalid");

  let at = now;
  if (input.scheduledAt != null) {
    if (typeof input.scheduledAt !== "string" || !/(Z|[+-]\d{2}:\d{2})$/.test(input.scheduledAt)) throw new PublishValidationError("time_invalid");
    at = Date.parse(input.scheduledAt);
    if (!Number.isFinite(at) || at < now - 60_000 || at > now + 90 * 86_400_000) throw new PublishValidationError("time_invalid");
    if (at < now) at = now;
  }

  const title = typeof input.title === "string" ? input.title.trim() : "";
  const baseCaption = typeof input.caption === "string" ? input.caption.trim() : "";

  return (platforms as PublishPlatform[]).map((platform) => {
    const lim = PLATFORM_LIMITS[platform];
    const override = input.captions?.[platform];
    const caption = typeof override === "string" ? override.trim() : baseCaption;
    if (len(caption) > lim.caption) throw new PublishValidationError(`caption_too_long_${platform}`);
    if (platform === "youtube" && (!title || len(title) > lim.title)) throw new PublishValidationError("youtube_title_required");
    return { platform, clipUrl: url.href, title, caption, scheduledAt: new Date(at).toISOString() };
  });
}
