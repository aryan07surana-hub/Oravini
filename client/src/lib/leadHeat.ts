/**
 * Lead temperature from onboarding answers.
 * Each question gets a heat of 0 (cold) to 3 (hot). A weighted average of the answered
 * questions becomes a 0-100 score. Option lists mirror pages/Onboarding.tsx and are ordered
 * low → high, so an answer's position in the list is its heat. Unknown answers are skipped
 * rather than counted as cold.
 */
export type Temp = "hot" | "warm" | "cold" | "none";

const REVENUE = ["$0 (not monetised yet)", "Under $500/mo", "$500 – $2,000/mo", "$2,000 – $10,000/mo", "$10,000+/mo"];
const FOLLOWERS = ["0 – 500", "500 – 2,000", "2,000 – 10,000", "10,000 – 50,000", "50,000 – 200,000", "200,000 – 1 million", "1 million+"];
const WEEKLY = ["Under 2 hours", "2–5 hours", "5–10 hours", "10–20 hours", "20+ hours"];
const EXPERIENCE = ["Just starting out (less than 1 month)", "Less than 6 months", "6 months – 1 year", "1–2 years", "2–5 years", "5+ years"];
const AWARENESS = [
  "Complete beginner — I'm just starting to explore it",
  "I know the basics but haven't really started yet",
  "I've been creating content for a while but still learning",
  "I'm experienced — I know what works and what doesn't",
  "I do this professionally — I need execution support, not education",
];
const GOAL_HEAT: Record<string, number> = {
  "Grow my audience fast": 2, "Land brand deals & sponsorships": 2.5, "Sell digital products or courses": 3,
  "Replace my 9–5 income": 3, "Build a loyal community": 1.5, "Become a full-time content creator": 3, "All of the above": 3,
};
const BUYER_MODELS = ["Online courses", "Coaching & consulting", "Digital products (ebooks, presets, templates)", "Community / membership"];

/** Lowest recognised survey buckets that count toward HOT (index into FOLLOWERS / REVENUE). */
const HOT_MIN_FOLLOWERS = FOLLOWERS.indexOf("10,000 – 50,000");
const HOT_MIN_REVENUE = REVENUE.indexOf("$2,000 – $10,000/mo");
/** Shown wherever HOT appears. HOT is built only from what the person typed into the survey. */
export const HOT_RULE_TEXT = "Hot = self-reported 10,000+ followers AND $2,000+/month revenue (from the survey, not verified).";

/**
 * HOT needs BOTH answers to be a recognised bucket at or above the cut-off. Missing or unrecognised
 * values never qualify, and neither does Tier 5 interest or a high score on its own.
 */
export function meetsHotCriteria(s: { follower_count?: string | null; monthly_revenue?: string | null } | null | undefined): boolean {
  const f = s?.follower_count ? FOLLOWERS.indexOf(s.follower_count) : -1;
  const r = s?.monthly_revenue ? REVENUE.indexOf(s.monthly_revenue) : -1;
  return f >= HOT_MIN_FOLLOWERS && r >= HOT_MIN_REVENUE;
}

export interface HeatCell { key: string; label: string; heat: number | null; text: string; weight: number }
export interface LeadHeat { score: number; temp: Temp; cells: HeatCell[] }

const ladder = (list: string[], v?: string | null) => {
  if (!v) return null;
  const i = list.indexOf(v);
  return i < 0 ? null : (i / (list.length - 1)) * 3;
};
const arr = (v: any): string[] => (Array.isArray(v) ? v.filter(Boolean) : []);

export const HEAT_COLUMNS: { key: string; label: string; weight: number }[] = [
  { key: "elite", label: "Tier 5 interest", weight: 3 },
  { key: "revenue", label: "Revenue", weight: 2 },
  { key: "followers", label: "Followers", weight: 1.5 },
  { key: "goal", label: "Goal", weight: 1.5 },
  { key: "weekly", label: "Time / week", weight: 1 },
  { key: "monetize", label: "Monetization", weight: 1 },
  { key: "experience", label: "Experience", weight: 0.5 },
  { key: "awareness", label: "Awareness", weight: 0.5 },
  { key: "phone", label: "Phone", weight: 1 },
  { key: "social", label: "Social link", weight: 0.5 },
];

/** `s` is a row shaped like /api/admin/onboarding-surveys or /api/admin/all-clients. */
export function scoreLead(s: any): LeadHeat {
  const elite = s.answers?.eliteInterest as string | undefined;
  const models = arr(s.monetization_models);
  const buyerHits = models.filter(m => BUYER_MODELS.includes(m)).length;
  const hasSurvey = !!(s.completed_at || s.awareness || s.monthly_revenue || s.primary_goal || elite);

  const raw: Record<string, { heat: number | null; text: string }> = {
    elite: { heat: elite === "yes" ? 3 : elite === "maybe" ? 1.5 : elite === "not_now" ? 0 : null, text: elite === "yes" ? "Yes" : elite === "maybe" ? "Maybe later" : elite === "not_now" ? "Not now" : "" },
    revenue: { heat: ladder(REVENUE, s.monthly_revenue), text: s.monthly_revenue || "" },
    followers: { heat: ladder(FOLLOWERS, s.follower_count), text: s.follower_count || "" },
    goal: { heat: s.primary_goal ? (GOAL_HEAT[s.primary_goal] ?? null) : null, text: s.primary_goal || "" },
    weekly: { heat: ladder(WEEKLY, s.weekly_time), text: s.weekly_time || "" },
    monetize: { heat: models.length ? (models.length === 1 && models[0] === "Not sure yet" ? 0.5 : Math.min(3, 1 + buyerHits * 0.7 + (models.length > 2 ? 0.3 : 0))) : null, text: models.join(", ") },
    experience: { heat: ladder(EXPERIENCE, s.experience), text: s.experience || "" },
    awareness: { heat: ladder(AWARENESS, s.awareness), text: s.awareness || "" },
    phone: { heat: s.user_phone ? 3 : 0, text: s.user_phone || "Missing" },
    social: { heat: s.instagram_link || s.youtube_link ? 3 : hasSurvey ? 0 : null, text: s.instagram_link || s.youtube_link || (hasSurvey ? "None" : "") },
  };

  const cells: HeatCell[] = HEAT_COLUMNS.map(c => ({ ...c, heat: raw[c.key].heat, text: raw[c.key].text }));
  const answered = cells.filter(c => c.heat !== null);
  if (!hasSurvey) return { score: 0, temp: "none", cells };
  const wSum = answered.reduce((n, c) => n + c.weight, 0);
  const score = wSum ? Math.round((answered.reduce((n, c) => n + (c.heat as number) * c.weight, 0) / (wSum * 3)) * 100) : 0;
  // Score still orders leads; it no longer decides HOT. Tier 5 interest is only a column in the score.
  const temp: Temp = meetsHotCriteria(s) ? "hot" : score >= 35 ? "warm" : "cold";
  return { score, temp, cells };
}

export const TEMP_STYLE: Record<Temp, { label: string; color: string; bg: string }> = {
  hot: { label: "Hot", color: "#fb923c", bg: "rgba(251,146,60,0.15)" },
  warm: { label: "Warm", color: "#facc15", bg: "rgba(250,204,21,0.12)" },
  cold: { label: "Cold", color: "#60a5fa", bg: "rgba(96,165,250,0.12)" },
  none: { label: "No survey", color: "#71717a", bg: "rgba(113,113,122,0.12)" },
};

/** Cell colour: grey for unanswered, blue (cold) → amber → red-orange (hot). */
export function heatColor(heat: number | null): string {
  if (heat === null) return "rgba(255,255,255,0.04)";
  const t = heat / 3;
  const hue = 215 - t * 190; // 215 (blue) → 25 (orange)
  return `hsla(${hue}, 80%, ${45 + t * 5}%, ${0.18 + t * 0.55})`;
}
