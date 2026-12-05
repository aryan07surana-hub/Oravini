/**
 * "Work with us": the application form behind every Work with us button.
 *  POST  /api/work-with-us            public: qualification form -> saved, shown in admin.
 *  GET   /api/admin/work-with-us      admin: list (search, status filter) + counts.
 *  PATCH /api/admin/work-with-us/:id  admin: set status and notes.
 * Own table (work_with_us_applications): one person can apply more than once and also have an audit lead.
 */
import type { Express, Request, Response, NextFunction } from "express";
import { normalizeEmail, normalizePhone, validEmail } from "../auditFlow/content";
import { verifyTurnstile } from "../turnstile";

type Query = (text: string, values?: any[]) => Promise<{ rows: any[]; rowCount: number | null }>;
type Deps = { query: Query; onApplication?: (a: { name: string; email: string; phone: string; source: string; goal?: string; stage?: string; revenue?: string; budget?: string; timeline?: string; links?: string; origin?: string }) => void; now?: () => number };

export const WWU_STAGES = ["Just starting", "Posting, little traction", "Growing steadily", "Already earning from my audience"] as const;
export const WWU_REVENUE = ["Nothing yet", "Under $500/mo", "$500-$2,000/mo", "$2,000-$10,000/mo", "$10,000+/mo"] as const;
export const WWU_BUDGET = ["Not sure yet", "Under $1,000", "$1,000-$3,000", "$3,000-$10,000", "$10,000+"] as const;
export const WWU_TIMELINE = ["As soon as possible", "Within a month", "In 1-3 months", "Just exploring"] as const;
export const WWU_STATUSES = ["new", "contacted", "call_booked", "won", "lost"] as const;
export const WWU_SOURCES = ["direct", "audit_teaser", "audit_report", "onboarding", "select_plan", "dashboard", "pricing", "other"] as const;
export const WWU_LIMIT = 6, WWU_WINDOW_MS = 3600_000;

const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const pick = <T extends readonly string[]>(v: unknown, list: T): T[number] | "" => (list as readonly string[]).includes(String(v)) ? String(v) as T[number] : "";

export type Application = { name: string; email: string; phone: string; goal: string; stage: string; revenue: string; budget: string; timeline: string; tried: string; links: string; source: string };

export function parseApplication(b: any): { ok: true; app: Application } | { ok: false; message: string } {
  const name = clean(b?.name, 100), email = normalizeEmail(b?.email), phone = normalizePhone(b?.phone);
  if (name.length < 2) return { ok: false, message: "Please enter your name" };
  if (!validEmail(email)) return { ok: false, message: "Please enter a valid email" };
  if (!phone) return { ok: false, message: "Please enter a valid phone number with country code" };
  const goal = clean(b?.goal, 600);
  if (goal.length < 10) return { ok: false, message: "Tell us in a sentence or two what you want to achieve" };
  const src = clean(b?.source, 40);
  return { ok: true, app: { name, email, phone, goal, stage: pick(b?.stage, WWU_STAGES), revenue: pick(b?.revenue, WWU_REVENUE), budget: pick(b?.budget, WWU_BUDGET), timeline: pick(b?.timeline, WWU_TIMELINE), tried: clean(b?.tried, 600), links: clean(b?.links, 300), source: (WWU_SOURCES as readonly string[]).includes(src) ? src : "other" } };
}

export async function registerWorkWithUsRoutes(app: Express, deps: Deps) {
  const { query } = deps, now = deps.now || Date.now;
  await query(`CREATE TABLE IF NOT EXISTS work_with_us_applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id varchar, name text NOT NULL, email text NOT NULL, phone text NOT NULL,
    goal text, stage text, revenue text, budget text, timeline text, tried text, links text, source text NOT NULL DEFAULT 'direct',
    status text NOT NULL DEFAULT 'new', notes text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`);
  await query(`CREATE INDEX IF NOT EXISTS idx_wwu_created ON work_with_us_applications (created_at DESC)`);

  const hits = new Map<string, number[]>();
  const limited = (ip: string) => { const t = now(); const a = (hits.get(ip) || []).filter(x => t - x < WWU_WINDOW_MS); a.push(t); hits.set(ip, a); if (hits.size > 5000) hits.clear(); return a.length > WWU_LIMIT; };
  const admin = (req: Request, res: Response, next: NextFunction) => req.isAuthenticated?.() && (req.user as any)?.role === "admin" ? next() : res.status(403).json({ message: "Forbidden" });

  app.post("/api/work-with-us", verifyTurnstile, async (req: Request, res: Response) => {
    try {
      const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
      if (limited(ip)) return res.status(429).json({ message: "Too many applications from this connection. Try again later." });
      const p = parseApplication(req.body);
      if (!p.ok) return res.status(400).json({ message: p.message });
      const a = p.app;
      const uid = req.isAuthenticated?.() ? String((req.user as any)?.id || "") || null : null;
      const r = await query(`INSERT INTO work_with_us_applications(user_id,name,email,phone,goal,stage,revenue,budget,timeline,tried,links,source) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [uid, a.name, a.email, a.phone, a.goal, a.stage, a.revenue, a.budget, a.timeline, a.tried, a.links, a.source]);
      try { deps.onApplication?.({ name: a.name, email: a.email, phone: a.phone, source: "work_with_us", goal: a.goal, stage: a.stage, revenue: a.revenue, budget: a.budget, timeline: a.timeline, links: a.links, origin: a.source }); } catch {}
      return res.json({ ok: true, id: r.rows[0]?.id });
    } catch (e: any) { console.error("[work-with-us] submit failed:", e?.message); return res.status(500).json({ message: "Something went wrong. Please try again." }); }
  });

  app.get("/api/admin/work-with-us", admin, async (req: Request, res: Response) => {
    const q = String(req.query.q || "").trim().toLowerCase().slice(0, 100);
    const status = pick(req.query.status, WWU_STATUSES);
    const r = await query(`SELECT id,user_id,name,email,phone,goal,stage,revenue,budget,timeline,tried,links,source,status,notes,created_at FROM work_with_us_applications
      WHERE ($1='' OR lower(email) LIKE '%'||$1||'%' OR lower(name) LIKE '%'||$1||'%' OR phone LIKE '%'||$1||'%') AND ($2='' OR status=$2) ORDER BY created_at DESC LIMIT 500`, [q, status]);
    const counts = (await query(`SELECT status, count(*)::int AS n FROM work_with_us_applications GROUP BY status`)).rows;
    res.json({ total: r.rows.length, counts: Object.fromEntries(counts.map(c => [c.status, c.n])), applications: r.rows.map(x => ({ id: x.id, userId: x.user_id, name: x.name, email: x.email, phone: x.phone, goal: x.goal, stage: x.stage, revenue: x.revenue, budget: x.budget, timeline: x.timeline, tried: x.tried, links: x.links, source: x.source, status: x.status, notes: x.notes, createdAt: x.created_at })) });
  });

  app.patch("/api/admin/work-with-us/:id", admin, async (req: Request, res: Response) => {
    const status = pick(req.body?.status, WWU_STATUSES);
    if (!status) return res.status(400).json({ message: "Invalid status" });
    const notes = req.body?.notes === undefined ? null : clean(req.body.notes, 2000);
    const r = await query(`UPDATE work_with_us_applications SET status=$2, notes=COALESCE($3, notes), updated_at=now() WHERE id=$1::uuid RETURNING id`, [req.params.id, status, notes]).catch(() => ({ rows: [] as any[] }));
    if (!r.rows[0]) return res.status(404).json({ message: "not_found" });
    res.json({ ok: true });
  });
}
