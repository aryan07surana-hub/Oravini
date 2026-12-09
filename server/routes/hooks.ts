import type { Express, Request, Response, NextFunction } from "express";
import { pool, storage } from "../storage";
import { HOOK_PLATFORMS, type Query } from "../hooksLibrary";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLS = `id, hook, hook_type AS "hookType", platform, niche, viral_score AS "viralScore", avg_views AS "avgViews", avg_engagement AS "avgEngagement", usage_count AS "usageCount", source`;

export interface HooksDeps { query?: Query; getUserNiche?: (userId: string) => Promise<string | null> }

/**
 * GET  /api/hooks?niche=&platform=  ranked hooks (viralScore desc, usageCount desc, max 50).
 *      `niche` filters (case-insensitive contains); the user's own niche (coach profile) is listed first.
 * POST /api/hooks/:id/use           bumps usageCount (called when a hook is copied).
 */
export function registerHooksRoutes(
  app: Express,
  requireAuth: (req: Request, res: Response, next: NextFunction) => any,
  deps: HooksDeps = {},
) {
  const query: Query = deps.query ?? ((t, p) => pool.query(t, p));
  const getUserNiche = deps.getUserNiche ?? (async (id: string) => (await storage.getCoachProfile(id))?.niche ?? null);

  app.get("/api/hooks", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = (req.user as any)?.id;
      const platform = typeof req.query.platform === "string" && req.query.platform ? req.query.platform : null;
      if (platform && !(HOOK_PLATFORMS as readonly string[]).includes(platform)) return res.status(400).json({ error: "Unknown platform" });
      const nicheFilter = typeof req.query.niche === "string" && req.query.niche.trim() ? req.query.niche.trim() : null;
      const own = await getUserNiche(userId).catch(() => null);
      const r = await query(
        `SELECT ${COLS} FROM hook_library
         WHERE ($1::text IS NULL OR platform::text = $1)
           AND ($2::text IS NULL OR niche ILIKE '%' || $2 || '%')
         ORDER BY (CASE WHEN $3::text IS NOT NULL AND lower(niche) = lower($3) THEN 0 ELSE 1 END),
                  viral_score DESC, usage_count DESC, created_at DESC
         LIMIT 50`,
        [platform, nicheFilter, own],
      );
      res.json({ hooks: r.rows, niche: own });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Could not load hooks" });
    }
  });

  app.post("/api/hooks/:id/use", requireAuth, async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id);
      if (!UUID.test(id)) return res.status(400).json({ error: "Invalid hook id" });
      const r = await query(`UPDATE hook_library SET usage_count = usage_count + 1 WHERE id = $1 RETURNING id, usage_count AS "usageCount"`, [id]);
      if (!r.rows[0]) return res.status(404).json({ error: "Hook not found" });
      res.json({ success: true, ...r.rows[0] });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Could not record use" });
    }
  });
}
