/**
 * Thank-you video for people who just bought a plan.
 * Set VITE_THANK_YOU_VIDEO_URL at build time to an https link: a direct .mp4/.webm file, a YouTube or a Vimeo link.
 * Leave it unset and the thank-you page shows a clean "coming soon" placeholder instead.
 */
export type ThankYouVideo =
  | { kind: "file"; src: string }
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

export const THANK_YOU_VIDEO: ThankYouVideo = parseThankYouVideo((import.meta as any).env?.VITE_THANK_YOU_VIDEO_URL);
