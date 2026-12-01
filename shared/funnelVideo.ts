// Funnel video section helpers: turn a pasted URL or a picked hosted video into an iframe src.

export const HOSTED_EMBED_PATH = "/embed/";

/** Absolute embed URL for a hosted video id. */
export function hostedEmbedUrl(origin: string, videoId: string): string {
  return `${origin.replace(/\/+$/, "")}${HOSTED_EMBED_PATH}${encodeURIComponent(videoId)}`;
}

/** Returns the hosted video id if the URL is an Oravini /embed/:id link, else null. */
export function parseHostedVideoId(url: string | undefined | null): string | null {
  if (!url) return null;
  const m = url.trim().match(/^(?:https?:\/\/[^/\s]+)?\/embed\/([A-Za-z0-9_-]+)\/?(?:[?#].*)?$/);
  return m ? m[1] : null;
}

/** Iframe src for a funnel video section value (YouTube, Vimeo, hosted embed, or any other URL). */
export function funnelVideoEmbedSrc(url: string | undefined | null, opts: { youtubeParams?: string } = {}): string {
  const u = (url || "").trim();
  if (!u) return "";
  const yt = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\s]+)/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}?${opts.youtubeParams ?? "rel=0&modestbranding=1"}`;
  const vm = u.match(/vimeo\.com\/(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return u;
}

export type HostedVideoOption = { id: string; title: string; thumbnailUrl?: string | null; duration?: number | null };

/** Case-insensitive title filter for the picker. */
export function filterHostedVideos<T extends { title?: string | null }>(videos: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return videos;
  return videos.filter(v => (v.title || "").toLowerCase().includes(q));
}

export function formatVideoDuration(sec?: number | null): string {
  if (!sec || sec <= 0) return "";
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}
