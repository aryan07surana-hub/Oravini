/**
 * Audit funnel v2.
 *  POST /api/audit/submit      public: answers + contact (name, email, phone) -> lead saved, TEASER returned.
 *  GET  /api/audit/my-report   logged in: FULL report, only for the lead whose email equals the account email.
 *  GET  /api/admin/audit-leads, GET /api/admin/audit-leads/:id   admin only.
 * The full report is never sent to anonymous callers.
 */
import type { Express, Request, Response, NextFunction } from "express";
import { registerAuditImageRoute, warmImages } from "./imageProxy";
import { analyseReels, parseReelAI, reelPromptBlock, toReels } from "./reels";
import { normalizeEmail, parseReport, parseSubmission, normalizeProfile, reportPrompts, teaserOf, templateReport, type Report } from "./content";

type Query = (text: string, values?: any[]) => Promise<{ rows: any[]; rowCount: number | null }>;
type Deps = { query: Query; ai: (system: string, user: string, maxTokens: number) => Promise<string>; fetchReels?: (handle: string) => Promise<any[]>; onLead?: (l: { email: string; name: string; phone: string; score: number; niche: string }) => void; now?: () => number };
export const SUBMIT_LIMIT = 8, WINDOW_MS = 3600_000;
/** Hard time budgets so an audit lands in about 20 seconds even when a provider is slow. */
export const REELS_WAIT_MS = 9000, AI_BUDGET_MS = 20000;
const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> => new Promise(res => { const t = setTimeout(() => res(null), ms); p.then(v => { clearTimeout(t); res(v); }, () => { clearTimeout(t); res(null); }); });

export async function registerAuditRoutes(app: Express, deps: Deps) {
  const { query } = deps, now = deps.now || Date.now;
  registerAuditImageRoute(app);
  const hits = new Map<string, number[]>();
  const limited = (ip: string) => { const t = now(); const a = (hits.get(ip) || []).filter(x => t - x < WINDOW_MS); a.push(t); hits.set(ip, a); if (hits.size > 5000) hits.clear(); return a.length > SUBMIT_LIMIT; };
  const authed = (req: Request, res: Response, next: NextFunction) => req.isAuthenticated?.() ? next() : res.status(401).json({ message: "login_required" });
  const admin = (req: Request, res: Response, next: NextFunction) => req.isAuthenticated?.() && (req.user as any)?.role === "admin" ? next() : res.status(403).json({ message: "Forbidden" });

  app.post("/api/audit/submit", async (req: Request, res: Response) => {
    try {
      const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
      if (limited(ip)) return res.status(429).json({ message: "Too many audits from this connection. Try again later." });
      const p = parseSubmission(req.body);
      if (!p.ok) return res.status(400).json({ message: p.message });
      const { answers, contact } = p;
      const m = answers.instagramUrl.replace(/\/$/, "").match(/(?:instagram\.com\/)?@?([A-Za-z0-9_.]+)/);
      const ig = normalizeProfile(req.body?.igProfileData, m?.[1] || "");
      // Reels: usually already cached because scan-ig started the scrape while the visitor filled in the form.
      const handle = ig?.username || m?.[1] || "";
      const reels = handle && deps.fetchReels && ig && !ig.isPrivate ? toReels((await within(deps.fetchReels(handle), REELS_WAIT_MS)) || []) : [];
      warmImages([ig?.profilePic, ...reels.map(r => r.thumb)]);
      const stats = analyseReels(reels, ig?.followers || 0);
      let report: Report;
      try {
        const pr = reportPrompts(answers, ig, stats ? reelPromptBlock(reels, stats) : undefined);
        const raw = await within(deps.ai(pr.system, pr.user, 7000), AI_BUDGET_MS);
        if (!raw) throw new Error("AI took too long");
        report = parseReport(raw);
        if (stats) { let j: any = null; try { j = JSON.parse(raw)?.reelInsights; } catch {} report.reelAnalysis = { stats, reels, ai: parseReelAI(j, reels) }; }
      } catch (e) {
        console.warn("[audit] AI report failed, using template:", (e as any)?.message);
        report = templateReport(answers, ig);
        if (stats) report.reelAnalysis = { stats, reels, ai: null };
      }
      const audit = { version: 2, igProfile: ig, answers, report, generatedAt: new Date(now()).toISOString() };
      const existing = (await query(`SELECT id FROM landing_leads WHERE owner_id IS NULL AND lower(email)=$1 LIMIT 1`, [contact.email])).rows[0];
      if (existing) await query(`UPDATE landing_leads SET name=$2, phone=$3, source='audit', platform='Instagram', niche=$4, target_audience=$5, instagram_url=$6, quiz_answers=$7::jsonb, audit_data=$8::jsonb WHERE id=$1`,
        [existing.id, contact.name, contact.phone, answers.niche, answers.targetAudience, answers.instagramUrl, JSON.stringify(answers), JSON.stringify(audit)]);
      else await query(`INSERT INTO landing_leads(name,email,phone,source,platform,niche,target_audience,instagram_url,quiz_answers,audit_data) VALUES($1,$2,$3,'audit','Instagram',$4,$5,$6,$7::jsonb,$8::jsonb)`,
        [contact.name, contact.email, contact.phone, answers.niche, answers.targetAudience, answers.instagramUrl, JSON.stringify(answers), JSON.stringify(audit)]);
      try { deps.onLead?.({ ...contact, score: report.overallScore, niche: answers.niche }); } catch {}
      return res.json({ teaser: teaserOf(report, ig) });
    } catch (e: any) { console.error("[audit] submit failed:", e?.message); return res.status(500).json({ message: "Something went wrong. Please try again." }); }
  });

  app.get("/api/audit/my-report", authed, async (req: Request, res: Response) => {
    const email = normalizeEmail((req.user as any)?.email);
    const row = (await query(`SELECT audit_data, created_at FROM landing_leads WHERE owner_id IS NULL AND lower(email)=$1 AND audit_data IS NOT NULL ORDER BY created_at DESC LIMIT 1`, [email])).rows[0];
    if (!row?.audit_data?.report) return res.status(404).json({ message: "no_audit" });
    const a = row.audit_data;
    // v1 audits (old flow) only hold the short report: say so instead of showing empty sections.
    if (a.version !== 2) return res.json({ version: 1, teaserOnly: true, report: a.report });
    return res.json({ version: 2, report: a.report, profile: a.igProfile, answers: a.answers, generatedAt: a.generatedAt });
  });

  app.get("/api/admin/audit-leads", admin, async (req: Request, res: Response) => {
    const q = String(req.query.q || "").trim().toLowerCase().slice(0, 100);
    const r = await query(`
      SELECT l.id, l.name, l.email, l.phone, l.niche, l.instagram_url, l.created_at,
             (l.audit_data->'report'->>'overallScore') AS score, (l.audit_data->>'version') AS version, (l.audit_data->'report'->>'generatedBy') AS generated_by,
             u.id AS user_id, u.created_at AS signed_up_at
      FROM landing_leads l LEFT JOIN users u ON lower(u.email)=lower(l.email)
      WHERE l.owner_id IS NULL AND l.source='audit' AND ($1='' OR lower(l.email) LIKE '%'||$1||'%' OR lower(l.name) LIKE '%'||$1||'%' OR l.phone LIKE '%'||$1||'%')
      ORDER BY l.created_at DESC LIMIT 500`, [q]);
    const leads = r.rows.map(x => ({ id: x.id, name: x.name, email: x.email, phone: x.phone, niche: x.niche, instagramUrl: x.instagram_url, createdAt: x.created_at, score: x.score ? Number(x.score) : null, version: x.version ? Number(x.version) : 1, generatedBy: x.generated_by, status: x.user_id ? "signed_up" : "lead", signedUpAt: x.signed_up_at }));
    res.json({ total: leads.length, signedUp: leads.filter(l => l.status === "signed_up").length, leads });
  });
  app.get("/api/admin/audit-leads/:id", admin, async (req: Request, res: Response) => {
    const row = (await query(`SELECT l.*, u.id AS user_id FROM landing_leads l LEFT JOIN users u ON lower(u.email)=lower(l.email) WHERE l.id=$1 AND l.owner_id IS NULL AND l.source='audit'`, [req.params.id])).rows[0];
    if (!row) return res.status(404).json({ message: "not_found" });
    res.json({ id: row.id, name: row.name, email: row.email, phone: row.phone, createdAt: row.created_at, status: row.user_id ? "signed_up" : "lead", audit: row.audit_data });
  });
}
