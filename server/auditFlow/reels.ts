/** Reel analysis for the audit. Pure: takes scraped Instagram posts, returns real numbers. No DB, no network, no AI. */

export type Reel = {
  shortCode: string; url: string; thumb: string | null; views: number; likes: number; comments: number;
  caption: string; hook: string; durationSec: number | null; postedAt: string | null; hashtags: number; hookType: string;
};
export type Cohort = { label: string; count: number; avgViews: number };
export type ReelStats = {
  count: number; medianViews: number; avgViews: number; avgLikes: number; avgComments: number; engagementRate: number | null;
  reelsPerWeek: number | null; spanDays: number | null; topShare: number; viewSpread: number;
  hooks: Cohort[]; durations: Cohort[]; best: Reel[]; worst: Reel[];
  working: string[]; notWorking: string[];
};
export type ReelAI = { summary: string; working: string[]; notWorking: string[]; notes: Record<string, string>; nextReels: string[] };
export type ReelAnalysis = { stats: ReelStats; reels: Reel[]; ai?: ReelAI | null };

const num = (v: any) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : 0);
const cleanText = (s: any, max: number) => String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const safeUrl = (u: any): string | null => { try { const x = new URL(String(u)); return x.protocol === "https:" ? x.toString() : null; } catch { return null; } };
const isoOrNull = (v: any): string | null => { const t = typeof v === "number" && v < 1e12 ? v * 1000 : Date.parse(String(v)); return Number.isFinite(t) ? new Date(t).toISOString() : null; };

export function hookTypeOf(line: string): string {
  const l = line.toLowerCase().trim();
  if (!l) return "No caption hook";
  if (/\?/.test(l.split(/[.!\n]/)[0]) || /^(do you|have you|why|how|what|are you|did you|ever)\b/.test(l)) return "Question";
  if (/^(\d+|here are|top \d)/.test(l) || /\b\d+ (ways|things|tips|mistakes|steps|reasons)\b/.test(l)) return "List / number";
  if (/^(stop|don't|dont|never|nobody|no one|you're|you are|the (biggest|real|truth)|most people|if you)/.test(l)) return "Bold claim / callout";
  if (/^(i |my |when i|how i|we |story)/.test(l)) return "Personal story";
  return "Statement";
}

/** Scraper rows -> reels. Keeps video posts only, newest first, at most `limit`. */
export function toReels(items: any[], limit = 30): Reel[] {
  const rows = (Array.isArray(items) ? items : []).filter(p => p && !p.error && (p.type === "Video" || p.productType === "clips" || p.videoUrl || p.videoPlayCount != null) && (p.shortCode || p.id));
  const reels = rows.map((p): Reel => {
    const caption = cleanText(p.caption, 600);
    const hook = cleanText(caption.split(/\n|(?<=[.!?])\s/)[0], 140);
    const sc = cleanText(p.shortCode || p.id, 40).replace(/[^A-Za-z0-9_-]/g, "");
    return {
      shortCode: sc, url: safeUrl(p.url) || `https://www.instagram.com/reel/${sc}/`, thumb: safeUrl(p.displayUrl || p.thumbnailUrl),
      views: num(p.videoPlayCount ?? p.videoViewCount ?? p.playsCount), likes: num(p.likesCount), comments: num(p.commentsCount),
      caption, hook, durationSec: typeof p.videoDuration === "number" && p.videoDuration > 0 ? Math.round(p.videoDuration) : null,
      postedAt: isoOrNull(p.timestamp), hashtags: (caption.match(/#\w+/g) || []).length, hookType: hookTypeOf(hook),
    };
  }).filter(r => r.shortCode);
  reels.sort((a, b) => Date.parse(b.postedAt || "0") - Date.parse(a.postedAt || "0"));
  return reels.slice(0, limit);
}

const avg = (a: number[]) => (a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : 0);
const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
export const fmtViews = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : String(n));
const fmt = fmtViews;
const MIN_COHORT = 3;

export function analyseReels(reels: Reel[], followers = 0): ReelStats | null {
  const withViews = reels.filter(r => r.views > 0);
  if (reels.length < 3 || withViews.length < 3) return null;
  const views = withViews.map(r => r.views), med = median(views), mean = avg(views);
  const byViews = [...withViews].sort((a, b) => b.views - a.views);
  const n3 = Math.min(3, Math.floor(byViews.length / 2));
  const best = byViews.slice(0, n3), worst = byViews.slice(-n3).reverse();
  const dates = reels.map(r => Date.parse(r.postedAt || "")).filter(Number.isFinite).sort((a, b) => a - b);
  const spanDays = dates.length > 1 ? Math.max(1, Math.round((dates[dates.length - 1] - dates[0]) / 86400000)) : null;
  const reelsPerWeek = spanDays ? +(((reels.length - 1) / spanDays) * 7).toFixed(1) : null;
  const topShare = Math.round((best.reduce((s, r) => s + r.views, 0) / Math.max(1, views.reduce((s, x) => s + x, 0))) * 100);
  const viewSpread = med ? +(byViews[0].views / med).toFixed(1) : 0;
  const cohorts = (key: (r: Reel) => string | null): Cohort[] => {
    const m = new Map<string, number[]>();
    for (const r of withViews) { const k = key(r); if (k) m.set(k, [...(m.get(k) || []), r.views]); }
    return [...m].filter(([, v]) => v.length >= MIN_COHORT).map(([label, v]) => ({ label, count: v.length, avgViews: avg(v) })).sort((a, b) => b.avgViews - a.avgViews);
  };
  const hooks = cohorts(r => r.hookType);
  const durations = cohorts(r => r.durationSec == null ? null : r.durationSec < 15 ? "Under 15s" : r.durationSec < 30 ? "15-30s" : r.durationSec < 60 ? "30-60s" : "60s+");
  const engagementRate = followers > 0 ? +((avg(withViews.map(r => r.likes + r.comments)) / followers) * 100).toFixed(2) : null;

  const working: string[] = [], notWorking: string[] = [];
  if (hooks.length >= 2) {
    const h = hooks[0], l = hooks[hooks.length - 1];
    if (h.avgViews > l.avgViews * 1.3) { working.push(`"${h.label}" openings average ${fmt(h.avgViews)} views (${h.count} reels), the best of your hook styles.`); notWorking.push(`"${l.label}" openings average only ${fmt(l.avgViews)} views (${l.count} reels).`); }
  }
  if (durations.length >= 2) {
    const d = durations[0], l = durations[durations.length - 1];
    if (d.avgViews > l.avgViews * 1.3) { working.push(`${d.label} reels do best: ${fmt(d.avgViews)} average views across ${d.count} reels.`); notWorking.push(`${l.label} reels lag at ${fmt(l.avgViews)} average views (${l.count} reels).`); }
  }
  const belowHalf = withViews.filter(r => r.views < med * 0.5).length;
  if (belowHalf / withViews.length >= 0.25) notWorking.push(`${belowHalf} of ${withViews.length} reels got under half your median views (${fmt(med)}). Inconsistent hooks or topics are the likely cause.`);
  if (viewSpread >= 3) working.push(`Your best reel got ${fmt(byViews[0].views)} views, ${viewSpread}x your median. That format can be repeated.`);
  else if (viewSpread > 0) notWorking.push(`No breakout yet: your best reel is only ${viewSpread}x your median.`);
  if (best.length && topShare >= 50) notWorking.push(`Your top ${n3} reels bring ${topShare}% of all views. A few hits are carrying the account.`);
  if (mean > 0 && avg(withViews.map(r => r.comments)) / mean < 0.002) notWorking.push(`Very few comments per view (${avg(withViews.map(r => r.comments))} on average). Ending reels with a question or a clear comment prompt would help.`);
  if (reelsPerWeek != null) (reelsPerWeek >= 3 ? working : notWorking).push(reelsPerWeek >= 3 ? `You post about ${reelsPerWeek} reels a week. That consistency helps reach.` : `You post about ${reelsPerWeek} reels a week. Under 3 a week makes it hard for the algorithm to learn your audience.`);
  const noCaption = reels.filter(r => r.caption.length < 20).length;
  if (noCaption / reels.length >= 0.3) notWorking.push(`${noCaption} of ${reels.length} reels have almost no caption, which wastes search and context.`);
  return { count: reels.length, medianViews: med, avgViews: mean, avgLikes: avg(withViews.map(r => r.likes)), avgComments: avg(withViews.map(r => r.comments)), engagementRate, reelsPerWeek, spanDays, topShare, viewSpread, hooks, durations, best, worst, working: working.slice(0, 5), notWorking: notWorking.slice(0, 5) };
}

/** Compact data block for the AI prompt. Numbers only come from the scrape. */
export function reelPromptBlock(reels: Reel[], s: ReelStats): string {
  const line = (r: Reel) => `[${r.shortCode}] ${fmt(r.views)} views, ${r.likes} likes, ${r.comments} comments, ${r.durationSec ?? "?"}s, hook (${r.hookType}): "${r.hook.slice(0, 90)}"`;
  return `REEL DATA (real, last ${s.count} reels): median ${fmt(s.medianViews)} views, average ${fmt(s.avgViews)}, ~${s.reelsPerWeek ?? "?"} reels/week.
BEST: ${s.best.map(line).join(" | ")}
WORST: ${s.worst.map(line).join(" | ")}
ALL: ${reels.slice(0, 30).map(r => `${r.shortCode}:${fmt(r.views)}`).join(" ")}`;
}

export function parseReelAI(j: any, reels: Reel[]): ReelAI | null {
  if (!j || typeof j !== "object") return null;
  const list = (v: any, n: number, m: number) => (Array.isArray(v) ? v : []).map(x => cleanText(x, m).replace(/\$\s?\d[\d,.]*/g, "")).filter(Boolean).slice(0, n);
  const known = new Set(reels.map(r => r.shortCode));
  const notes: Record<string, string> = {};
  for (const [k, v] of Object.entries(j.notes && typeof j.notes === "object" ? j.notes : {})) if (known.has(k)) { const t = cleanText(v, 220); if (t) notes[k] = t; }
  const out = { summary: cleanText(j.summary, 500), working: list(j.working, 5, 260), notWorking: list(j.notWorking, 5, 260), notes, nextReels: list(j.nextReels, 5, 240) };
  return out.summary && out.working.length && out.notWorking.length ? out : null;
}

/** What an anonymous visitor sees: headline numbers, 3 best and 2 worst reels, 2 findings each. Everything else is locked. */
export function reelTeaser(a: ReelAnalysis) {
  const s = a.stats, pub = (r: Reel) => ({ shortCode: r.shortCode, url: r.url, thumb: r.thumb, views: r.views, likes: r.likes, comments: r.comments, hook: r.hook, durationSec: r.durationSec });
  const w = a.ai?.working?.length ? a.ai.working : s.working, nw = a.ai?.notWorking?.length ? a.ai.notWorking : s.notWorking;
  const worst = s.worst.slice(0, 2);
  return {
    count: s.count, medianViews: s.medianViews, avgViews: s.avgViews, reelsPerWeek: s.reelsPerWeek, spanDays: s.spanDays, summary: a.ai?.summary || "",
    best: s.best.map(pub), worst: worst.map(pub), working: w.slice(0, 2), notWorking: nw.slice(0, 2),
    lockedCount: Math.max(0, s.count - s.best.length - worst.length),
  };
}
