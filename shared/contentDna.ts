// Content DNA: the winning patterns of a set of posts (a competitor, a watchlist, or your own account).
// Pure and deterministic: built only from post data we already store, no AI call, no credits.

export type DnaPost = {
  url?: string | null;
  caption?: string | null;
  format?: string | null; // reel | video | carousel | post | image
  views?: number | null;
  likes?: number | null;
  comments?: number | null;
  saves?: number | null;
  shares?: number | null;
  postedAt?: string | number | Date | null;
};

export type HookPattern = "question" | "number" | "how_to" | "story" | "bold_claim" | "curiosity" | "command" | "other";

export const HOOK_LABELS: Record<HookPattern, string> = {
  question: "Question",
  number: "Number / list",
  how_to: "How-to / tutorial",
  story: "Personal story",
  bold_claim: "Bold or contrarian claim",
  curiosity: "Curiosity gap",
  command: "Direct command",
  other: "Other",
};

export type DnaStat = { key: string; label: string; count: number; share: number; avgScore: number; winnerShare: number; lift: number; example?: string };

export type ContentDna = {
  sampleSize: number;
  winnersCount: number;
  hooks: DnaStat[];
  formats: DnaStat[];
  topics: DnaStat[];
  length: DnaStat[];
  rhythm: {
    datedPosts: number;
    postsPerWeek: number | null;
    medianGapDays: number | null;
    byWeekday: { day: string; count: number; avgScore: number }[];
    bestDay: string | null;
    bestDayPart: string | null;
  };
  topPosts: { url: string | null; hook: string; format: string; score: number }[];
  summary: string[];
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STOP = new Set(("the a an and or but if then so to of in on at for with from by is are was were be been being it its this that these those you your yours we our i me my he she they them his her their as not no yes do does did done have has had can could will would should just more most very really about into over out up down than too also how what why when where who which whom get got make made like need want here there one all any some new now").split(/\s+/));

export const postScore = (p: DnaPost) =>
  Math.max(0, Number(p.likes) || 0) + 3 * Math.max(0, Number(p.comments) || 0) + 2 * Math.max(0, Number(p.saves) || 0) + 3 * Math.max(0, Number(p.shares) || 0);

export function firstLine(caption: string | null | undefined): string {
  const text = (caption || "").replace(/\r/g, "").trim();
  if (!text) return "";
  const line = text.split("\n").map(l => l.trim()).find(Boolean) || "";
  const sentence = line.match(/^.+?[.!?](\s|$)/)?.[0]?.trim() || line;
  return sentence.length > 140 ? sentence.slice(0, 137).trimEnd() + "..." : sentence;
}

export function classifyHook(hook: string): HookPattern {
  const h = hook.trim().toLowerCase();
  if (!h) return "other";
  if (/\?\s*$/.test(h) || /^(why|what|how come|did you|do you|are you|is it|have you|ever)\b/.test(h)) return "question";
  if (/^(how to|how i|how we|the (exact )?(steps|way) to|step[- ]by[- ]step|tutorial|guide)\b/.test(h)) return "how_to";
  if (/^\(?\d+[\s).:-]|^(top\s+)?\d+\s+(ways|things|tips|steps|mistakes|reasons|tools|ideas|lessons|rules)|\b\d+\s+(ways|things|tips|steps|mistakes|reasons|tools|ideas|lessons|rules)\b/.test(h)) return "number";
  if (/^(i|we|my|when i|last (year|month|week)|yesterday|\d+ (years|months|days) ago)\b/.test(h) && /\b(i|my|we|me)\b/.test(h)) return "story";
  if (/\b(secret|nobody|no one|never|stop|mistake|wrong|truth|myth|lie|hidden|unpopular|don'?t|nobody tells)\b/.test(h)) return /\b(stop|don'?t|wrong|myth|lie|unpopular)\b/.test(h) ? "bold_claim" : "curiosity";
  if (/^(stop|start|try|use|save|watch|read|follow|steal|copy|do this|listen|look|forget|quit)\b/.test(h)) return "command";
  if (/\b(is dead|is over|is a scam|doesn'?t work|will fail|overrated|is the only|best way|biggest)\b/.test(h)) return "bold_claim";
  return "other";
}

const norm = (f?: string | null) => {
  const x = (f || "").toLowerCase();
  if (/reel|video|clip|short/.test(x)) return "reel";
  if (/carousel|sidecar|album|slide/.test(x)) return "carousel";
  return x ? "post" : "post";
};

const lengthBucket = (caption: string) => {
  const w = caption.trim() ? caption.trim().split(/\s+/).length : 0;
  if (w === 0) return { key: "none", label: "No caption" };
  if (w <= 20) return { key: "short", label: "Short (1-20 words)" };
  if (w <= 60) return { key: "medium", label: "Medium (21-60 words)" };
  return { key: "long", label: "Long (60+ words)" };
};

function topicsOf(caption: string): string[] {
  const tags = (caption.match(/#[\p{L}\p{N}_]{3,}/gu) || []).map(t => t.toLowerCase());
  const words = (caption.toLowerCase().replace(/#[\p{L}\p{N}_]+/gu, " ").replace(/https?:\/\/\S+/g, " ").match(/[\p{L}][\p{L}'-]{3,}/gu) || []).filter(w => !STOP.has(w));
  return Array.from(new Set([...tags, ...words]));
}

function groupStats<T>(items: { p: DnaPost; score: number; win: boolean; keys: T[] }[], total: number, winTotal: number, label: (k: T) => string, example: (k: T) => string | undefined): DnaStat[] {
  const map = new Map<T, { count: number; sum: number; wins: number }>();
  for (const it of items) for (const k of it.keys) {
    const m = map.get(k) || { count: 0, sum: 0, wins: 0 };
    m.count++; m.sum += it.score; if (it.win) m.wins++;
    map.set(k, m);
  }
  return [...map.entries()].map(([k, m]) => {
    const share = total ? m.count / total : 0;
    const winnerShare = winTotal ? m.wins / winTotal : 0;
    return { key: String(k), label: label(k), count: m.count, share, avgScore: m.count ? Math.round(m.sum / m.count) : 0, winnerShare, lift: share > 0 ? winnerShare / share : 0, example: example(k) };
  });
}

export function buildContentDna(posts: DnaPost[]): ContentDna {
  const n = posts.length;
  const scored = posts.map(p => ({ p, score: postScore(p) }));
  const ranked = [...scored].sort((a, b) => b.score - a.score);
  const winnersCount = n === 0 ? 0 : Math.max(1, Math.round(n * 0.25));
  const winSet = new Set(ranked.slice(0, winnersCount).map(x => x.p));
  const rows = scored.map(s => ({ ...s, win: winSet.has(s.p) }));

  const hookOf = new Map<DnaPost, string>(posts.map(p => [p, firstLine(p.caption)]));
  const hookRows = rows.map(r => ({ ...r, keys: [classifyHook(hookOf.get(r.p) || "")] as HookPattern[] }));
  const bestHookExample = (k: HookPattern) => hookRows.filter(r => r.keys[0] === k && hookOf.get(r.p)).sort((a, b) => b.score - a.score)[0];
  const hooks = groupStats(hookRows, n, winnersCount, k => HOOK_LABELS[k], k => hookOf.get(bestHookExample(k)?.p as DnaPost))
    .sort((a, b) => b.count - a.count);

  const formats = groupStats(rows.map(r => ({ ...r, keys: [norm(r.p.format)] })), n, winnersCount, k => (k === "reel" ? "Reels" : k === "carousel" ? "Carousels" : "Image posts"), () => undefined)
    .sort((a, b) => b.count - a.count);

  const lenRows = rows.map(r => ({ ...r, keys: [lengthBucket(r.p.caption || "").key] }));
  const lenLabels: Record<string, string> = { none: "No caption", short: "Short (1-20 words)", medium: "Medium (21-60 words)", long: "Long (60+ words)" };
  const length = groupStats(lenRows, n, winnersCount, k => lenLabels[k], () => undefined)
    .sort((a, b) => ["none", "short", "medium", "long"].indexOf(a.key) - ["none", "short", "medium", "long"].indexOf(b.key));

  const topicRows = rows.map(r => ({ ...r, keys: topicsOf(r.p.caption || "") }));
  const minTopic = n >= 12 ? 3 : 2;
  const topics = groupStats(topicRows, n, winnersCount, k => k, () => undefined)
    .filter(t => t.count >= minTopic)
    .sort((a, b) => b.winnerShare - a.winnerShare || b.count - a.count || b.avgScore - a.avgScore)
    .slice(0, 12);

  // Posting rhythm
  const dated = posts
    .map(p => ({ p, t: p.postedAt ? new Date(p.postedAt as any).getTime() : NaN, score: postScore(p) }))
    .filter(x => Number.isFinite(x.t) && x.t > 0)
    .sort((a, b) => a.t - b.t);
  let postsPerWeek: number | null = null;
  let medianGapDays: number | null = null;
  if (dated.length >= 2) {
    const spanDays = (dated[dated.length - 1].t - dated[0].t) / 86400000;
    if (spanDays > 0) postsPerWeek = Math.round(((dated.length - 1) / spanDays) * 7 * 10) / 10;
    const gaps = dated.slice(1).map((x, i) => (x.t - dated[i].t) / 86400000).sort((a, b) => a - b);
    medianGapDays = Math.round(gaps[Math.floor(gaps.length / 2)] * 10) / 10;
  }
  const byWeekday = WEEKDAYS.map((day, i) => {
    const xs = dated.filter(x => new Date(x.t).getUTCDay() === i);
    return { day, count: xs.length, avgScore: xs.length ? Math.round(xs.reduce((a, x) => a + x.score, 0) / xs.length) : 0 };
  });
  const bestDayRow = [...byWeekday].filter(d => d.count >= 2).sort((a, b) => b.avgScore - a.avgScore)[0];
  const parts = [["Morning (5-12 UTC)", 5, 12], ["Afternoon (12-17 UTC)", 12, 17], ["Evening (17-23 UTC)", 17, 23], ["Night (23-5 UTC)", 23, 29]] as const;
  const partStats = parts.map(([label, a, b]) => {
    const xs = dated.filter(x => { let h = new Date(x.t).getUTCHours(); if (h < 5) h += 24; return h >= a && h < b; });
    return { label, count: xs.length, avg: xs.length ? xs.reduce((s, x) => s + x.score, 0) / xs.length : 0 };
  }).filter(p => p.count >= 2).sort((a, b) => b.avg - a.avg);

  const topPosts = ranked.slice(0, 3).map(r => ({ url: r.p.url || null, hook: hookOf.get(r.p) || "", format: norm(r.p.format), score: r.score }));

  const dna: ContentDna = {
    sampleSize: n, winnersCount, hooks, formats, topics, length,
    rhythm: { datedPosts: dated.length, postsPerWeek, medianGapDays, byWeekday, bestDay: bestDayRow?.day ?? null, bestDayPart: partStats[0]?.label ?? null },
    topPosts, summary: [],
  };
  dna.summary = summarizeDna(dna);
  return dna;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function summarizeDna(d: ContentDna): string[] {
  const out: string[] = [];
  if (d.sampleSize < 5) { out.push(`Only ${d.sampleSize} post${d.sampleSize === 1 ? "" : "s"} to learn from. Patterns get reliable at 10 or more.`); }
  const winHook = [...d.hooks].filter(h => h.count >= 2 && h.key !== "other").sort((a, b) => b.lift - a.lift || b.avgScore - a.avgScore)[0];
  if (winHook && winHook.lift > 1) out.push(`Winning hook style: ${winHook.label.toLowerCase()}. It is ${pct(winHook.share)} of posts but ${pct(winHook.winnerShare)} of the top performers.`);
  else if (d.hooks[0] && d.hooks[0].key !== "other") out.push(`Most used hook style: ${d.hooks[0].label.toLowerCase()} (${pct(d.hooks[0].share)} of posts).`);
  const winFmt = [...d.formats].filter(f => f.count >= 2).sort((a, b) => b.avgScore - a.avgScore)[0];
  if (winFmt) out.push(`Best format: ${winFmt.label.toLowerCase()}, averaging ${winFmt.avgScore.toLocaleString("en-US")} engagement points per post.`);
  const winLen = [...d.length].filter(l => l.count >= 2).sort((a, b) => b.avgScore - a.avgScore)[0];
  if (winLen) out.push(`Captions that work: ${winLen.label.toLowerCase()}.`);
  if (d.topics[0]) out.push(`Recurring topics: ${d.topics.slice(0, 4).map(t => t.label).join(", ")}.`);
  const r = d.rhythm;
  if (r.postsPerWeek != null) out.push(`Posting rhythm: about ${r.postsPerWeek} posts a week${r.medianGapDays != null ? `, typically ${r.medianGapDays} day${r.medianGapDays === 1 ? "" : "s"} apart` : ""}${r.bestDay ? `. Best day: ${r.bestDay}` : ""}${r.bestDayPart ? `, best window: ${r.bestDayPart.toLowerCase()}` : ""}.`);
  return out;
}

export type DnaGap = { area: string; mine: string; theirs: string; tip: string };

const top = (xs: DnaStat[], min = 1) => [...xs].filter(x => x.count >= min).sort((a, b) => b.share - a.share)[0];
const bestBy = (xs: DnaStat[]) => [...xs].filter(x => x.count >= 2).sort((a, b) => b.avgScore - a.avgScore)[0];

// Compare your DNA with a reference DNA (a competitor or the watchlist).
export function compareContentDna(mine: ContentDna, theirs: ContentDna): DnaGap[] {
  const gaps: DnaGap[] = [];
  if (!mine.sampleSize || !theirs.sampleSize) return gaps;
  const mh = top(mine.hooks), th = bestBy(theirs.hooks.filter(h => h.key !== "other")) || top(theirs.hooks);
  if (mh && th && mh.key !== th.key) gaps.push({ area: "Hooks", mine: `${mh.label} (${pct(mh.share)})`, theirs: `${th.label} wins for them`, tip: `Test ${th.label.toLowerCase()} openers${th.example ? `, for example: "${th.example}"` : ""}.` });
  const mf = top(mine.formats), tf = bestBy(theirs.formats) || top(theirs.formats);
  if (mf && tf && mf.key !== tf.key) gaps.push({ area: "Format", mine: `${mf.label} (${pct(mf.share)})`, theirs: `${tf.label} perform best`, tip: `Shift more of your mix toward ${tf.label.toLowerCase()}.` });
  const ml = bestBy(mine.length), tl = bestBy(theirs.length);
  if (ml && tl && ml.key !== tl.key) gaps.push({ area: "Caption length", mine: ml.label, theirs: tl.label, tip: `Their best posts use ${tl.label.toLowerCase()} captions. Try that length.` });
  const mt = new Set(mine.topics.map(t => t.key));
  const missing = theirs.topics.filter(t => !mt.has(t.key)).slice(0, 4).map(t => t.label);
  if (missing.length) gaps.push({ area: "Topics", mine: mine.topics.slice(0, 3).map(t => t.label).join(", ") || "None repeated yet", theirs: theirs.topics.slice(0, 3).map(t => t.label).join(", "), tip: `Topics they own that you do not cover: ${missing.join(", ")}.` });
  const mp = mine.rhythm.postsPerWeek, tp = theirs.rhythm.postsPerWeek;
  if (mp != null && tp != null && Math.abs(mp - tp) >= 1) gaps.push({ area: "Posting rhythm", mine: `${mp}/week`, theirs: `${tp}/week`, tip: tp > mp ? `They post ${Math.round((tp - mp) * 10) / 10} more times a week. Raise your cadence gradually.` : `You already post more often than they do. Quality matters more than volume here.` });
  return gaps;
}
