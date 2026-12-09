/**
 * HOOKS LIBRARY — feeds the hook_library table from Competitor Study reports.
 * No AI calls, no schema change. Dedupe is exact hook text + niche.
 */
export type Query = (text: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }>;

export const HOOK_TYPES = ["curiosity", "authority", "storytelling", "controversy", "pain_point", "education", "proof", "question"] as const;
export type HookType = typeof HOOK_TYPES[number];
export const HOOK_PLATFORMS = ["instagram", "youtube"] as const;

export interface HookRow { hook: string; hookType: HookType; platform: "instagram"; niche: string; viralScore: number; avgViews: number; source: "ai_generated" }

const ALIASES: Record<string, HookType> = { story: "storytelling", "social_proof": "proof", results: "proof", pain: "pain_point", educational: "education", hot_take: "controversy" };

export function normalizeHookType(raw: unknown, hookText = ""): HookType {
  const t = String(raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if ((HOOK_TYPES as readonly string[]).includes(t)) return t as HookType;
  if (ALIASES[t]) return ALIASES[t];
  return hookText.trim().endsWith("?") ? "question" : "curiosity";
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Report `hookLibrary` → rows. Score: 6 by default. A hook that matches a Viral DNA item
 * (the competitor's top-viewed content) gets that item's views and a score of 9.5 - 0.5 per rank (min 7).
 */
export function extractReportHooks(report: any, niche: string): HookRow[] {
  const list: any[] = Array.isArray(report?.hookLibrary) ? report.hookLibrary : [];
  const dna: any[] = Array.isArray(report?.viralDNA) ? report.viralDNA : [];
  const seen = new Set<string>();
  const out: HookRow[] = [];
  for (const h of list) {
    const text = typeof h === "string" ? h : typeof h?.hook === "string" ? h.hook : "";
    const hook = text.replace(/\s+/g, " ").trim();
    if (hook.length < 8 || hook.length > 300 || seen.has(hook)) continue;
    seen.add(hook);
    const match = dna.find((d) => typeof d?.hook === "string" && norm(d.hook) === norm(hook));
    const rank = Number(match?.rank);
    const views = Number(match?.views);
    out.push({
      hook,
      hookType: normalizeHookType(h?.type, hook),
      platform: "instagram",
      niche: (niche || "general").trim() || "general",
      viralScore: match ? clamp(Math.round((9.5 - 0.5 * ((Number.isFinite(rank) && rank > 0 ? rank : 4) - 1)) * 10) / 10, 7, 10) : 6,
      avgViews: match && Number.isFinite(views) && views > 0 ? Math.round(views) : 0,
      source: "ai_generated",
    });
  }
  return out;
}

let lock: Promise<unknown> = Promise.resolve();

/** Insert new hooks; on exact hook+niche duplicate keep the max viralScore and usageCount+1. */
export function upsertReportHooks(query: Query, report: any, niche: string): Promise<{ inserted: number; bumped: number }> {
  const run = async () => {
    let inserted = 0, bumped = 0;
    for (const r of extractReportHooks(report, niche)) {
      const dup = await query(`SELECT id FROM hook_library WHERE hook = $1 AND niche = $2 LIMIT 1`, [r.hook, r.niche]);
      if (dup.rows[0]) {
        await query(
          `UPDATE hook_library SET viral_score = GREATEST(viral_score, $2), avg_views = GREATEST(avg_views, $3), usage_count = usage_count + 1 WHERE id = $1`,
          [dup.rows[0].id, r.viralScore, r.avgViews],
        );
        bumped++;
      } else {
        await query(
          `INSERT INTO hook_library (hook, hook_type, platform, niche, viral_score, avg_views, source) VALUES ($1, $2::hook_type, $3::platform, $4, $5, $6, 'ai_generated')`,
          [r.hook, r.hookType, r.platform, r.niche, r.viralScore, r.avgViews],
        );
        inserted++;
      }
    }
    return { inserted, bumped };
  };
  const next = lock.then(run, run);
  lock = next.catch(() => {});
  return next;
}
