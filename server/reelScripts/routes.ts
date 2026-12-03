/**
 * Analyser -> reel scripts -> weekly plan API. Inert unless REEL_SCRIPTS_ENABLED=true (no routes, no tables).
 * Costs: scripts 3 credits, weekly plan 5 credits, charged up front and refunded if the AI call fails.
 */
import type { Express, Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { attachScripts, buildDigest, parsePlan, parseScripts, planPrompts, scriptPrompts } from "./content";

type Query = (text: string, values?: any[]) => Promise<{ rows: any[]; rowCount: number | null }>;
export const SCRIPT_COST = 3, PLAN_COST = 5, DAILY_LIMIT = 20;
type Deps = {
  query: Query;
  ai: (system: string, user: string, maxTokens: number) => Promise<string>;
  charge: (u: { id: string; role?: string; plan?: string }, amount: number, type: string, desc: string) => Promise<{ ok: boolean; message?: string }>;
  refund: (u: { id: string; role?: string; plan?: string }, amount: number, type: string, desc: string) => Promise<void>;
  env?: NodeJS.ProcessEnv; now?: () => Date;
};
export const reelScriptsEnabled = (env: NodeJS.ProcessEnv = process.env) => env.REEL_SCRIPTS_ENABLED === "true";

export async function registerReelScriptRoutes(app: Express, deps: Deps) {
  if (!reelScriptsEnabled(deps.env || process.env)) return;
  const { query } = deps, now = deps.now || (() => new Date());
  await query(`
    CREATE TABLE IF NOT EXISTS reel_scripts (id TEXT PRIMARY KEY, user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_label TEXT NOT NULL DEFAULT '', script JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS reel_weekly_plans (id TEXT PRIMARY KEY, user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    CREATE INDEX IF NOT EXISTS reel_scripts_user ON reel_scripts(user_id, created_at DESC);`);
  const auth = (req: Request, res: Response, next: NextFunction) => req.isAuthenticated?.() ? next() : res.status(401).json({ error: "login_required" });
  const me = (req: Request) => req.user as any;

  /** Daily cap per user across both endpoints so a bug or abuse can't run up AI cost. */
  const overLimit = async (id: string) => {
    const start = new Date(Date.UTC(now().getUTCFullYear(), now().getUTCMonth(), now().getUTCDate()));
    const n = Number((await query(`SELECT (SELECT COUNT(*) FROM reel_scripts WHERE user_id=$1 AND created_at>=$2) + (SELECT COUNT(*) FROM reel_weekly_plans WHERE user_id=$1 AND created_at>=$2) AS n`, [id, start])).rows[0].n);
    return n >= DAILY_LIMIT;
  };
  /** Charge, run the AI step, refund on any failure. */
  const paid = async <T>(req: Request, res: Response, cost: number, type: string, desc: string, work: () => Promise<T>): Promise<T | null> => {
    const u = me(req);
    if (await overLimit(u.id)) { res.status(429).json({ error: "daily_limit" }); return null; }
    const c = await deps.charge(u, cost, type, desc);
    if (!c.ok) { res.status(402).json({ error: "insufficient_credits", message: c.message }); return null; }
    try { return await work(); }
    catch (e: any) { await deps.refund(u, cost, type, `${desc} (refund: failed)`).catch(() => {}); res.status(502).json({ error: "ai_failed", message: String(e?.message || e).slice(0, 200) }); return null; }
  };

  app.post("/api/reel-scripts/generate", auth, async (req, res) => {
    const digest = buildDigest(req.body?.analysis);
    if (!digest && !String(req.body?.niche || "").trim()) return res.status(400).json({ error: "analysis_or_niche_required" });
    const count = Math.min(5, Math.max(1, Math.floor(Number(req.body?.count) || 3)));
    const out = await paid(req, res, SCRIPT_COST, "reel_scripts", "Reel scripts from analysis", async () => {
      const p = scriptPrompts(digest || `Niche only: ${String(req.body.niche).slice(0, 120)}`, { niche: req.body?.niche, count, voice: req.body?.voice });
      const scripts = parseScripts(await deps.ai(p.system, p.user, 3500), count);
      const saved = [];
      for (const s of scripts) { const id = randomUUID(); await query(`INSERT INTO reel_scripts(id,user_id,source_label,script) VALUES($1,$2,$3,$4::jsonb)`, [id, me(req).id, String(req.body?.sourceLabel || "").slice(0, 200), JSON.stringify(s)]); saved.push({ id, ...s }); }
      return saved;
    });
    if (out) res.status(201).json({ scripts: out });
  });

  app.get("/api/reel-scripts", auth, async (req, res) => {
    const r = await query(`SELECT id, source_label, script, created_at FROM reel_scripts WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`, [me(req).id]);
    res.json({ scripts: r.rows.map(x => ({ id: x.id, sourceLabel: x.source_label, createdAt: x.created_at, ...x.script })) });
  });
  app.delete("/api/reel-scripts/:id", auth, async (req, res) => {
    const r = await query(`DELETE FROM reel_scripts WHERE id=$1 AND user_id=$2 RETURNING id`, [req.params.id, me(req).id]);
    r.rows.length ? res.json({ ok: true }) : res.status(404).json({ error: "not_found" });
  });

  app.post("/api/reel-scripts/weekly-plan", auth, async (req, res) => {
    const niche = String(req.body?.niche || "").trim();
    if (!niche) return res.status(400).json({ error: "niche_required" });
    const days = Math.min(7, Math.max(3, Math.floor(Number(req.body?.days) || 5)));
    const ids: string[] = Array.isArray(req.body?.scriptIds) ? req.body.scriptIds.map(String).slice(0, 7) : [];
    // Only the caller's own scripts can be attached, in the order requested.
    const own = ids.length ? (await query(`SELECT id, script FROM reel_scripts WHERE user_id=$1 AND id = ANY($2::text[])`, [me(req).id, ids])).rows : [];
    const ordered = ids.map(i => own.find(r => r.id === i)).filter(Boolean).map((r: any) => ({ id: r.id, hook: r.script.hook }));
    const out = await paid(req, res, PLAN_COST, "reel_weekly_plan", "Weekly plan from analysis", async () => {
      const p = planPrompts(buildDigest(req.body?.analysis), { niche, days, goal: req.body?.goal, platforms: req.body?.platforms });
      const plan = attachScripts(parsePlan(await deps.ai(p.system, p.user, 3000), days), ordered);
      const id = randomUUID();
      await query(`INSERT INTO reel_weekly_plans(id,user_id,plan) VALUES($1,$2,$3::jsonb)`, [id, me(req).id, JSON.stringify(plan)]);
      return { id, plan };
    });
    if (out) res.status(201).json(out);
  });
}
