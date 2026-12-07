/**
 * Thank-you video for people who just bought a plan.
 * By default it plays the approved clip shipped with the app (client/public/oravini-thankyou.mp4).
 * Optional override: set VITE_THANK_YOU_VIDEO_URL at build time to an https link: a direct .mp4/.webm file, a YouTube or a Vimeo link.
 * If the video cannot load (file missing or blocked), the page shows a clean "coming soon" placeholder instead.
 */
export type ThankYouVideo =
  | { kind: "file"; src: string; poster?: string }
  | { kind: "embed"; src: string }
  | null;

export function parseThankYouVideo(raw: string | undefined | null): ThankYouVideo {
  const url = (raw || "").trim();
  if (!/^https:\/\//i.test(url)) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") return { kind: "embed", src: `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}` };
    if (host === "youtube.com" || host === "m.youtube.com") {
      const id = u.searchParams.get("v") || (u.pathname.startsWith("/embed/") ? u.pathname.split("/")[2] : "");
      return id ? { kind: "embed", src: `https://www.youtube-nocookie.com/embed/${id}` } : null;
    }
    if (host === "vimeo.com") {
      const id = u.pathname.split("/").filter(Boolean)[0];
      return /^\d+$/.test(id || "") ? { kind: "embed", src: `https://player.vimeo.com/video/${id}` } : null;
    }
    if (/\.(mp4|webm|mov)$/i.test(u.pathname)) return { kind: "file", src: url };
  } catch { /* not a URL */ }
  return null;
}

export const DEFAULT_THANK_YOU_VIDEO: ThankYouVideo = { kind: "file", src: "/oravini-thankyou.mp4", poster: "/oravini-thankyou-poster.jpg" };

/** The override from the environment when it is a valid https link, otherwise the bundled clip. */
export function resolveThankYouVideo(raw: string | undefined | null): ThankYouVideo {
  return parseThankYouVideo(raw) ?? DEFAULT_THANK_YOU_VIDEO;
}

export const THANK_YOU_VIDEO: ThankYouVideo = resolveThankYouVideo((import.meta as any).env?.VITE_THANK_YOU_VIDEO_URL);
