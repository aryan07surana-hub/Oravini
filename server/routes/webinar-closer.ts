/**
 * Webinar AI closer routes.
 *
 * Owner-facing (requireAuth + funnel ownership):
 *   GET  /api/webinar-funnels/:id/closer — summary; GET .../closer/drafts — list;
 *   POST run / approve / reject / regenerate.
 * Public:
 *   GET  /w/:slug/unsubscribe/:registrationId — one-click opt-out linked from
 *   every closer email; records the unsubscribe and cancels anything unsent.
 *
 * Sending itself happens in the closer job (server/webinarCloser.ts) after a
 * human approves a draft — these routes never send mail directly.
 */
import type { Express, Request, Response } from "express";
import { pool } from "../storage";
import {
  ensureWebinarCloserTables,
  runWebinarCloserTick,
  generateCloserDraftForRow,
  recordWebinarUnsubscribe,
  CLOSER_STEPS,
} from "../webinarCloser";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export function registerWebinarCloserRoutes(app: Express, requireAuth: any) {
  /** Load the funnel and prove the caller owns it (admins allowed). Sends the error response and returns null otherwise. */
  async function ownedFunnel(req: Request, res: Response) {
    const { rows } = await pool.query(
      `SELECT id, user_id, slug, title, host_name, status, scheduled_at, duration_minutes FROM webinar_funnels WHERE id = $1`,
      [req.params.id],
    );
    const f = rows[0];
    if (!f) {
      res.status(404).json({ message: "Webinar not found" });
      return null;
    }
    const u: any = req.user;
    if (f.user_id !== u?.id && u?.role !== "admin") {
      res.status(403).json({ message: "Forbidden" });
      return null;
    }
    return f;
  }

  /** Load a draft, proving it belongs to the funnel in the URL. */
  async function ownedDraft(webinarId: string, draftId: string) {
    const { rows } = await pool.query(
      `SELECT d.*, r.name, r.email FROM webinar_closer_drafts d
        JOIN webinar_funnel_registrations r ON r.id = d.registration_id
       WHERE d.id = $1 AND d.webinar_id = $2`,
      [Number(draftId) || -1, webinarId],
    );
    return rows[0] ?? null;
  }

  app.get("/api/webinar-funnels/:id/closer", requireAuth, async (req: Request, res: Response) => {
    try {
      const f = await ownedFunnel(req, res);
      if (!f) return;
      await ensureWebinarCloserTables();
      const endedAt = new Date(new Date(f.scheduled_at).getTime() + (f.duration_minutes || 60) * 60_000);
      const { rows: counts } = await pool.query(
        `SELECT status, COUNT(*)::int AS n FROM webinar_closer_drafts WHERE webinar_id = $1 GROUP BY status`,
        [f.id],
      );
      const { rows: steps } = await pool.query(
        `SELECT registration_id, step, status FROM webinar_closer_drafts WHERE webinar_id = $1`,
        [f.id],
      );
      const { rows: elig } = await pool.query(
        `SELECT COUNT(*)::int AS eligible,
                COUNT(*) FILTER (WHERE purchased)::int AS purchased,
                COUNT(*) FILTER (WHERE unsubscribed)::int AS unsubscribed
           FROM (
             SELECT r.id,
                    EXISTS (SELECT 1 FROM webinar_purchases p WHERE p.registration_id = r.id AND p.classification = 'verified') AS purchased,
                    EXISTS (SELECT 1 FROM webinar_unsubscribes u WHERE u.webinar_id = r.webinar_id AND u.email_norm = LOWER(TRIM(r.email))) AS unsubscribed,
                    (EXISTS (SELECT 1 FROM webinar_cta_clicks c WHERE c.webinar_id = r.webinar_id AND (c.registration_id = r.id OR LOWER(TRIM(COALESCE(c.email,''))) = LOWER(TRIM(r.email))))
                     OR COALESCE((SELECT SUM(a.watch_seconds) FROM webinar_attendance a WHERE a.webinar_id = r.webinar_id AND (a.registration_id = r.id OR LOWER(TRIM(COALESCE(a.email,''))) = LOWER(TRIM(r.email)))), 0)
                        >= 0.5 * COALESCE($2, 60) * 60) AS interested
               FROM webinar_funnel_registrations r
              WHERE r.webinar_id = $1 AND r.email IS NOT NULL AND TRIM(r.email) <> ''
           ) x
          WHERE interested`,
        [f.id, f.duration_minutes],
      );
      const byStatus: Record<string, number> = {};
      for (const c of counts) byStatus[c.status] = c.n;
      res.json({
        webinar: { id: f.id, title: f.title, slug: f.slug, status: f.status, endedAt },
        steps: CLOSER_STEPS,
        counts: {
          awaitingReview: (byStatus.draft ?? 0) + (byStatus.generating ?? 0) + (byStatus.error ?? 0),
          approved: byStatus.approved ?? 0,
          sent: byStatus.sent ?? 0,
          rejected: byStatus.rejected ?? 0,
          failed: byStatus.failed ?? 0,
          errors: byStatus.error ?? 0,
        },
        eligible: elig[0] ?? { eligible: 0, purchased: 0, unsubscribed: 0 },
        perRegistrantSteps: steps.length,
      });
    } catch (e: any) {
      console.error("[webinar-closer] summary error:", e?.message || e);
      res.status(500).json({ message: "Failed to load closer summary" });
    }
  });

  app.get("/api/webinar-funnels/:id/closer/drafts", requireAuth, async (req: Request, res: Response) => {
    try {
      const f = await ownedFunnel(req, res);
      if (!f) return;
      await ensureWebinarCloserTables();
      const status = typeof req.query.status === "string" ? req.query.status : "";
      const { rows } = await pool.query(
        `SELECT d.id, d.step, d.status, d.subject, d.body, d.sms, d.error, d.model,
                d.watched_pct, d.clicked, d.generated_at, d.reviewed_at, d.sent_at,
                r.name, r.email, r.phone
           FROM webinar_closer_drafts d
           JOIN webinar_funnel_registrations r ON r.id = d.registration_id
          WHERE d.webinar_id = $1 ${status ? "AND d.status = $2" : ""}
          ORDER BY (d.status = 'draft') DESC, (d.status = 'approved') DESC, d.updated_at DESC
          LIMIT 500`,
        status ? [f.id, status] : [f.id],
      );
      res.json(rows);
    } catch (e: any) {
      console.error("[webinar-closer] list error:", e?.message || e);
      res.status(500).json({ message: "Failed to load drafts" });
    }
  });

  app.post("/api/webinar-funnels/:id/closer/run", requireAuth, async (req: Request, res: Response) => {
    try {
      const f = await ownedFunnel(req, res);
      if (!f) return;
      const result = await runWebinarCloserTick(new Date(), f.id);
      res.json({ ok: true, ...result });
    } catch (e: any) {
      console.error("[webinar-closer] run error:", e?.message || e);
      res.status(500).json({ message: "Failed to run the closer" });
    }
  });

  app.post("/api/webinar-funnels/:id/closer/drafts/:draftId/approve", requireAuth, async (req: Request, res: Response) => {
    try {
      const f = await ownedFunnel(req, res);
      if (!f) return;
      const d = await ownedDraft(f.id, req.params.draftId);
      if (!d) return res.status(404).json({ message: "Draft not found" });
      if (!["draft", "failed", "error"].includes(d.status)) {
        return res.status(409).json({ message: `Draft is ${d.status}; only drafts awaiting review can be approved` });
      }
      // Final gate at approval time too: never approve for a buyer or an unsubscribed address.
      const { rows: block } = await pool.query(
        `SELECT EXISTS (SELECT 1 FROM webinar_purchases p WHERE p.registration_id = $1 AND p.classification = 'verified') AS purchased,
                EXISTS (SELECT 1 FROM webinar_unsubscribes u WHERE u.webinar_id = $2 AND u.email_norm = $3) AS unsubscribed`,
        [d.registration_id, f.id, d.email_norm],
      );
      if (block[0]?.purchased || block[0]?.unsubscribed) {
        await pool.query(`UPDATE webinar_closer_drafts SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, [d.id]);
        return res.status(409).json({ message: block[0].purchased ? "This person already bought — draft cancelled" : "This person unsubscribed — draft cancelled" });
      }
      const subject = typeof req.body?.subject === "string" && req.body.subject.trim() ? req.body.subject.trim().slice(0, 140) : d.subject;
      const body = typeof req.body?.body === "string" && req.body.body.trim() ? req.body.body.trim().slice(0, 2000) : d.body;
      const sms = typeof req.body?.sms === "string" ? req.body.sms.trim().slice(0, 300) : d.sms;
      if (!subject || !body) return res.status(400).json({ message: "Subject and body are required" });
      await pool.query(
        `UPDATE webinar_closer_drafts
            SET status = 'approved', subject = $2, body = $3, sms = $4, reviewed_by = $5, reviewed_at = NOW(), updated_at = NOW()
          WHERE id = $1`,
        [d.id, subject, body, sms, (req.user as any).id],
      );
      res.json({ ok: true });
    } catch (e: any) {
      console.error("[webinar-closer] approve error:", e?.message || e);
      res.status(500).json({ message: "Failed to approve draft" });
    }
  });

  app.post("/api/webinar-funnels/:id/closer/drafts/:draftId/reject", requireAuth, async (req: Request, res: Response) => {
    try {
      const f = await ownedFunnel(req, res);
      if (!f) return;
      const d = await ownedDraft(f.id, req.params.draftId);
      if (!d) return res.status(404).json({ message: "Draft not found" });
      if (["sent", "cancelled"].includes(d.status)) {
        return res.status(409).json({ message: `Draft is already ${d.status}` });
      }
      await pool.query(
        `UPDATE webinar_closer_drafts SET status = 'rejected', reviewed_by = $2, reviewed_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [d.id, (req.user as any).id],
      );
      res.json({ ok: true });
    } catch (e: any) {
      console.error("[webinar-closer] reject error:", e?.message || e);
      res.status(500).json({ message: "Failed to reject draft" });
    }
  });

  app.post("/api/webinar-funnels/:id/closer/drafts/:draftId/regenerate", requireAuth, async (req: Request, res: Response) => {
    try {
      const f = await ownedFunnel(req, res);
      if (!f) return;
      const d = await ownedDraft(f.id, req.params.draftId);
      if (!d) return res.status(404).json({ message: "Draft not found" });
      if (!["draft", "error", "failed", "rejected"].includes(d.status)) {
        return res.status(409).json({ message: `Draft is ${d.status}; it cannot be regenerated` });
      }
      await pool.query(`UPDATE webinar_closer_drafts SET status = 'generating', updated_at = NOW() WHERE id = $1`, [d.id]);
      const okDraft = await generateCloserDraftForRow(d.id);
      const fresh = await ownedDraft(f.id, req.params.draftId);
      res.status(okDraft ? 200 : 502).json(fresh);
    } catch (e: any) {
      console.error("[webinar-closer] regenerate error:", e?.message || e);
      res.status(500).json({ message: "Failed to regenerate draft" });
    }
  });

  // Public one-click unsubscribe (linked from every closer email). GET so mail
  // clients can open it directly; registration ids are unguessable uuids.
  app.get("/w/:slug/unsubscribe/:registrationId", async (req: Request, res: Response) => {
    const page = (title: string, body: string) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="font-family:-apple-system,sans-serif;background:#0b0b0d;color:#eee;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;">
<div style="max-width:420px;text-align:center;padding:32px;"><h1 style="color:#d4b461;font-size:22px;">${esc(title)}</h1><p style="color:#aaa;line-height:1.6;">${esc(body)}</p></div></body></html>`;
    try {
      const { rows } = await pool.query(`SELECT id, title FROM webinar_funnels WHERE slug = $1`, [req.params.slug]);
      const f = rows[0];
      if (!f) return res.status(404).send(page("Not found", "This webinar link is no longer available."));
      const done = await recordWebinarUnsubscribe(f.id, req.params.registrationId);
      if (!done) return res.status(404).send(page("Not found", "This unsubscribe link is no longer valid."));
      res.send(page("You're unsubscribed", `No more follow-up emails about "${f.title}" will be sent to ${done.email}.`));
    } catch (e: any) {
      console.error("[webinar-closer] unsubscribe error:", e?.message || e);
      res.status(500).send(page("Something went wrong", "Please try again in a moment."));
    }
  });
}
