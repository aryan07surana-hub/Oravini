// Winners board: shared types + pure helpers (no I/O) used by server/routes/winners.ts and the /winners page.
//
// TODO(#131): the {hook, angle, proof, cta, whyItWorked} shape and a normalizer also live in
// shared/whyItWorked.ts on branch feat/why-it-worked (not merged into staging/combined-review yet).
// Once #131 merges, replace WinnerAnalysis / normalizeWinnerAnalysis below with that module.

export const WINNER_SOURCE_TYPES = ["url_youtube", "url_instagram", "url_page", "transcript", "pdf_text"] as const;
export type WinnerSourceType = (typeof WINNER_SOURCE_TYPES)[number];

export const URL_SOURCE_TYPES: readonly WinnerSourceType[] = ["url_youtube", "url_instagram", "url_page"];

export interface WinnerAnalysis {
  hook: string;
  angle: string;
  proof: string;
  cta: string;
  whyItWorked: string;
}

export interface WinnerItem {
  id: string;
  sourceType: WinnerSourceType;
  url: string | null;
  title: string | null;
  contentExcerpt: string | null;
  analysis: WinnerAnalysis | null;
  createdAt: string;
}

export const EXCERPT_MAX_CHARS = 6000;
export const FIELD_MAX_CHARS = 500;
export const WHY_MAX_CHARS = 800;

export function isWinnerSourceType(v: unknown): v is WinnerSourceType {
  return typeof v === "string" && (WINNER_SOURCE_TYPES as readonly string[]).includes(v);
}

export function isUrlSourceType(t: WinnerSourceType): boolean {
  return URL_SOURCE_TYPES.includes(t);
}

/** Cap stored/displayed excerpt text. */
export function capExcerpt(text: string, max = EXCERPT_MAX_CHARS): string {
  const clean = String(text ?? "").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return clean.length <= max ? clean : clean.slice(0, max).trimEnd();
}

/** YouTube video id from watch / youtu.be / shorts / embed / live URLs, else null. */
export function extractYoutubeId(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.split("/")[1] || null;
  else if (host === "youtube.com" || host === "music.youtube.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
      id = m ? m[1] : null;
    }
  }
  return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
}

export function isInstagramHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^www\./, "");
  return h === "instagram.com" || h.endsWith(".instagram.com") || h === "instagr.am";
}

/** Guess the source type from what the user dropped into the input bar. */
export function detectSourceType(input: string): WinnerSourceType {
  const t = (input || "").trim();
  if (/^https?:\/\/\S+$/i.test(t)) {
    if (extractYoutubeId(t)) return "url_youtube";
    try { if (isInstagramHost(new URL(t).hostname)) return "url_instagram"; } catch { /* fall through */ }
    return "url_page";
  }
  return "transcript";
}

function field(v: unknown, max: number): string {
  if (Array.isArray(v)) v = v.filter(x => typeof x === "string").join(" ");
  if (typeof v !== "string") return "";
  const s = v.replace(/\s+/g, " ").trim();
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + "…";
}

/**
 * Coerce whatever the model returned into the fixed shape. Missing fields become "".
 * Returns null when none of hook/angle/proof/cta could be recovered (treat as a failed analysis).
 */
export function normalizeWinnerAnalysis(raw: unknown): WinnerAnalysis | null {
  let o: any = raw;
  if (typeof raw === "string") { try { o = JSON.parse(raw); } catch { return null; } }
  if (!o || typeof o !== "object") return null;
  if (o.analysis && typeof o.analysis === "object") o = o.analysis;
  const a: WinnerAnalysis = {
    hook: field(o.hook, FIELD_MAX_CHARS),
    angle: field(o.angle, FIELD_MAX_CHARS),
    proof: field(o.proof, FIELD_MAX_CHARS),
    cta: field(o.cta, FIELD_MAX_CHARS),
    whyItWorked: field(o.whyItWorked ?? o.why_it_worked, WHY_MAX_CHARS),
  };
  return a.hook || a.angle || a.proof || a.cta ? a : null;
}
