/**
 * Webinar analytics <-> CRM bridge.
 *
 *   GET  /api/webinar-leads              per-person watch time, CTA clicks, CRM stage and buyer status
 *   POST /api/webinar-leads/sync         push the same numbers into the CRM now
 *   POST /api/webinar-leads/:contactId/mark-bought   mark a contact as a buyer
 *   GET  /api/webinar-contacts           Webinars workspace CRM tab, now backed by the main CRM
 *
 * Segments: bought | hot (watched a lot or clicked the offer, has not bought) | warm | watched | no_show
 * Sync writes: contact score, tags (hot-lead / webinar-buyer), custom_fields.webinarEngagement,
 * and moves the open deal of the webinar that was actually bought to the Won stage.
 * "Bought" is per webinar registration: a verified purchase tied to that registration id
 * (webinar_purchases, classification 'verified'), a manual mark, or that webinar's own deal
 * already Won. A contact's global Customer status never makes other webinar rows Bought.
 */
import type { Express, Request, Response } from "express";
import { pool } from "./storage";
import { emitCrmEvent } from "./routes/crm-events";
import { getOrCreateCrmContactId } from "./crmLeadCapture";
import { syncWebinarPurchases, ensureWebinarPurchasesTable, autoClassifierEnabled } from "./webinarPurchaseSync";

type Row = {
  registrationId: string; webinarId: string; webinarTitle: string; ownerId: string;
  name: string; email: string; phone: string | null; registeredAt: string;
  durationSec: number; watchSeconds: number; watchPct: number; lastSeen: string | null;
  ctaClicks: number; sessions: number; contactId: string | null; contactStatus: string | null;
  stage: string | null; dealStatus: string | null; bought: boolean; segment: string; score: number;
};

const norm = (e: any) => (typeof e === "string" ? e.trim().toLowerCase() : "");

function scope(req: Request) {
  const u = (req as any).user || {};
  return { userId: u.id as string, isAdmin: u.role === "admin" };
}

/** Registration ids with a verified (exact-id or manual) purchase. Unclassified payments never appear here. */
async function verifiedRegistrationIds(regIds: string[]): Promise<Set<string>> {
  if (!regIds.length) return new Set();
  try {
    await ensureWebinarPurchasesTable();
    const { rows } = await pool.query(
      `SELECT DISTINCT registration_id FROM webinar_purchases
        WHERE classification = 'verified' AND registration_id = ANY($1::varchar[]) AND ($2 OR payment_id LIKE 'manual:%')`,
      [regIds, autoClassifierEnabled()]);
    return new Set(rows.map((r: any) => String(r.registration_id)));
  } catch (e: any) {
    console.error("[webinar-lead-intel] purchase lookup failed", e?.message || e);
    return new Set();
  }
}

export async function loadWebinarLeads(userId: string, isAdmin: boolean): Promise<Row[]> {
  const ownerCond = isAdmin ? "" : "WHERE f.user_id = $1";
  const params = isAdmin ? [] : [userId];
  const { rows } = await pool.query(
    `SELECT r.id AS rid, r.webinar_id, r.name, r.email, r.phone, r.created_at, f.title, f.user_id AS owner_id,
            COALESCE(f.duration_minutes, 60) * 60 AS dur,
            COALESCE((SELECT SUM(a.watch_seconds) FROM webinar_attendance a WHERE a.registration_id = r.id), 0)::int AS ws,
            (SELECT MAX(a.last_seen) FROM webinar_attendance a WHERE a.registration_id = r.id) AS last_seen,
            (SELECT COUNT(*) FROM webinar_cta_clicks c WHERE c.registration_id = r.id)::int AS cta,
            COALESCE((SELECT SUM(a.attend_count) FROM webinar_attendance a WHERE a.registration_id = r.id), 0)::int AS sessions
       FROM webinar_funnel_registrations r JOIN webinar_funnels f ON f.id = r.webinar_id
       ${ownerCond} ORDER BY r.created_at DESC LIMIT 2000`, params);
  if (!rows.length) return [];
  const owners = Array.from(new Set(rows.map((r: any) => r.owner_id)));
  const { rows: contacts } = await pool.query(
    `SELECT id, owner_id, lower(email) AS email, status FROM crm_contacts
      WHERE owner_id = ANY($1::varchar[]) AND deleted_at IS NULL AND email IS NOT NULL`, [owners]);
  const { rows: opps } = await pool.query(
    `SELECT o.contact_id, o.status, s.name AS stage, s.is_won, o.custom_fields->>'webinarId' AS wid
       FROM crm_opportunities o JOIN crm_pipeline_stages s ON s.id = o.stage_id
      WHERE o.contact_id = ANY($1::varchar[])`, [contacts.map((c: any) => c.id)]);
  const boughtRegs = await verifiedRegistrationIds(rows.map((r: any) => r.rid));
  const cByKey = new Map<string, any>(contacts.map((c: any) => [`${c.owner_id}:${c.email}`, c]));
  return rows.map((r: any): Row => {
    const c = cByKey.get(`${r.owner_id}:${norm(r.email)}`);
    const mine = c ? opps.filter((o: any) => o.contact_id === c.id) : [];
    const webinarOpp = mine.find((o: any) => o.wid === r.webinar_id);
    const bought = boughtRegs.has(r.rid) || (!!c && !!webinarOpp && (webinarOpp.status === "won" || webinarOpp.is_won));
    const pct = r.dur ? Math.min(1, r.ws / r.dur) : 0;
    let segment = "no_show";
    if (bought) segment = "bought";
    else if (r.ws >= 15) {
      if (pct >= 0.5 || (r.cta > 0 && r.ws >= 300)) segment = "hot";
      else if (pct >= 0.25 || r.cta > 0) segment = "warm";
      else segment = "watched";
    }
    const score = Math.min(100, Math.round(pct * 60) + (r.cta > 0 ? 25 : 0) + (r.ws >= 15 ? 15 : 0));
    return {
      registrationId: r.rid, webinarId: r.webinar_id, webinarTitle: r.title, ownerId: r.owner_id,
      name: r.name, email: r.email, phone: r.phone, registeredAt: r.created_at,
      durationSec: r.dur, watchSeconds: r.ws, watchPct: Math.round(pct * 100), lastSeen: r.last_seen,
      ctaClicks: r.cta, sessions: Math.max(Number(r.sessions) || 0, (Number(r.ws) || 0) > 0 ? 1 : 0), contactId: c?.id ?? null, contactStatus: c?.status ?? null,
      stage: webinarOpp?.stage ?? null, dealStatus: webinarOpp?.status ?? null, bought, segment, score,
    };
  });
}

async function logOnce(contactId: string, ownerId: string, event: string, webinarId: string, title: string, body: string) {
  const { rows } = await pool.query(
    `SELECT 1 FROM crm_activities WHERE contact_id = $1 AND metadata->>'event' = $2 AND metadata->>'webinarId' = $3 LIMIT 1`,
    [contactId, event, webinarId]);
  if (rows.length) return;
  const ins = await pool.query(
    `INSERT INTO crm_activities (contact_id, user_id, type, title, body, metadata) VALUES ($1, $2, 'system', $3, $4, $5::jsonb) RETURNING id`,
    [contactId, ownerId, title, body, JSON.stringify({ event, webinarId })]);
  emitCrmEvent({ kind: "activity.created", id: ins.rows[0].id, contactId });
}

/** Push watch time, hot / buyer state into the CRM. Returns how many contacts changed. */
export async function syncWebinarLeadsToCrm(userId: string, isAdmin: boolean): Promise<number> {
  // Pick up verified purchases first so the rows below carry fresh buyer status.
  await syncWebinarPurchases(userId, isAdmin).catch((e: any) => { console.error("[webinar-lead-intel] purchase sync failed", e?.message || e); return 0; });
  const leads = await loadWebinarLeads(userId, isAdmin);
  const byContact = new Map<string, Row[]>();
  for (const l of leads) if (l.contactId) byContact.set(l.contactId, [...(byContact.get(l.contactId) || []), l]);
  let changed = 0;
  for (const [contactId, list] of byContact) {
    try {
      const ownerId = list[0].ownerId;
      const boughtRows = list.filter(l => l.bought);
      const bought = boughtRows.length > 0;
      const open = list.filter(l => !l.bought);
      // A purchase for one webinar must not hide a prospect on another.
      const hot = open.some(l => l.segment === "hot");
      const totalWatch = list.reduce((s, l) => s + l.watchSeconds, 0);
      const best = Math.max(...list.map(l => l.watchPct));
      const clicks = list.reduce((s, l) => s + l.ctaClicks, 0);
      const score = open.length ? Math.max(...open.map(l => l.score)) : 100;
      const seg = !open.length ? "bought" : hot ? "hot" : list.some(l => l.segment === "warm") ? "warm" : totalWatch >= 15 ? "watched" : "no_show";
      const attendedRows = list.filter(l => l.watchSeconds > 0 || l.sessions > 0);
      const totalSessions = list.reduce((s, l) => s + (l.sessions || 0), 0);
      const eng = { totalWatchSeconds: totalWatch, bestWatchPct: best, ctaClicks: clicks, webinarsRegistered: list.length, webinarsBought: boughtRows.length, webinarsAttended: attendedRows.length, totalSessions, segment: seg };
      const { rows } = await pool.query(`SELECT tags, custom_fields, score, status FROM crm_contacts WHERE id = $1`, [contactId]);
      const cur = rows[0];
      if (!cur) continue;
      const tags: string[] = Array.isArray(cur.tags) ? cur.tags.filter((t: string) => t !== "hot-lead" && t !== "webinar-buyer") : [];
      if (hot) tags.push("hot-lead");
      if (bought) tags.push("webinar-buyer");
      const same = JSON.stringify(cur.custom_fields?.webinarEngagement || {}) === JSON.stringify(eng)
        && cur.score === score && JSON.stringify([...(cur.tags || [])].sort()) === JSON.stringify([...tags].sort())
        && (!bought || cur.status === "customer");
      if (!same) {
        await pool.query(
          `UPDATE crm_contacts SET score = $2, tags = $3::jsonb, custom_fields = COALESCE(custom_fields, '{}'::jsonb) || $4::jsonb,
                  status = CASE WHEN $5 THEN 'customer'::crm_contact_status ELSE status END,
                  lifecycle_stage = CASE WHEN $5 THEN 'customer' ELSE lifecycle_stage END, updated_at = now()
            WHERE id = $1`,
          [contactId, score, JSON.stringify(tags), JSON.stringify({ webinarEngagement: eng }), bought]);
        for (const t of ["hot-lead", "webinar-buyer"]) await pool.query(`INSERT INTO crm_tags (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`, [t]);
        emitCrmEvent({ kind: "contact.updated", id: contactId });
        changed++;
      }
      if (hot) {
        const l = open.find(x => x.segment === "hot")!;
        await logOnce(contactId, ownerId, "webinar_hot_lead", l.webinarId, "Hot lead from webinar",
          `Watched ${l.watchPct}% of "${l.webinarTitle}"${l.ctaClicks ? " and clicked the offer" : ""}, no purchase yet.`);
      }
      for (const br of boughtRows) {
        // Only the deal for the webinar that was bought.
        const { rows: deals } = await pool.query(
          `SELECT o.id, o.pipeline_id FROM crm_opportunities o JOIN crm_pipeline_stages s ON s.id = o.stage_id
            WHERE o.contact_id = $1 AND o.status = 'open' AND s.is_won = false AND s.is_lost = false AND o.custom_fields->>'webinarId' = $2`, [contactId, br.webinarId]);
        for (const o of deals) {
          const won = await pool.query(`SELECT id FROM crm_pipeline_stages WHERE pipeline_id = $1 AND is_won = true ORDER BY position LIMIT 1`, [o.pipeline_id]);
          if (!won.rows[0]) continue;
          await pool.query(`UPDATE crm_opportunities SET stage_id = $1, status = 'won', closed_at = now(), updated_at = now() WHERE id = $2`, [won.rows[0].id, o.id]);
          emitCrmEvent({ kind: "opportunity.updated", id: o.id, pipelineId: o.pipeline_id, stageId: won.rows[0].id });
          await logOnce(contactId, ownerId, "webinar_purchased", br.webinarId, "Purchased after webinar", `Bought "${br.webinarTitle}", so its webinar deal was moved to Won.`);
        }
      }
    } catch (err: any) {
      console.error("[webinar-lead-intel] sync failed for contact", contactId, err?.message || err);
    }
  }
  return changed;
}

export function registerWebinarLeadIntelRoutes(app: Express, requireAuth: any) {
  app.get("/api/webinar-leads", requireAuth, async (req: Request, res: Response) => {
    try {
      const { userId, isAdmin } = scope(req);
      await syncWebinarLeadsToCrm(userId, isAdmin).catch(() => 0);
      const leads = await loadWebinarLeads(userId, isAdmin);
      const count = (s: string) => leads.filter(l => l.segment === s).length;
      const order = { hot: 0, warm: 1, watched: 2, bought: 3, no_show: 4 } as Record<string, number>;
      leads.sort((a, b) => order[a.segment] - order[b.segment] || b.watchSeconds - a.watchSeconds);
      res.setHeader("Cache-Control", "no-store");
      res.json({
        summary: { total: leads.length, hot: count("hot"), warm: count("warm"), watched: count("watched"), bought: count("bought"), noShow: count("no_show") },
        leads,
      });
    } catch (e: any) {
      console.error("[webinar-lead-intel] list failed:", e?.message || e);
      res.status(500).json({ message: "Failed to load webinar leads" });
    }
  });

  app.post("/api/webinar-leads/sync", requireAuth, async (req: Request, res: Response) => {
    try {
      const { userId, isAdmin } = scope(req);
      res.json({ ok: true, changed: await syncWebinarLeadsToCrm(userId, isAdmin) });
    } catch (e: any) { res.status(500).json({ message: e?.message || "Sync failed" }); }
  });

  app.post("/api/webinar-leads/:contactId/mark-bought", requireAuth, async (req: Request, res: Response) => {
    try {
      const { userId, isAdmin } = scope(req);
      const id = String(req.params.contactId);
      const onlyReg = typeof req.body?.registrationId === "string" ? req.body.registrationId : null;
      const { rowCount } = await pool.query(
        `UPDATE crm_contacts SET status = 'customer', lifecycle_stage = 'customer', updated_at = now()
          WHERE id = $1 AND deleted_at IS NULL AND ($2 OR owner_id = $3)`, [id, isAdmin, userId]);
      if (!rowCount) return res.status(404).json({ message: "Contact not found" });
      emitCrmEvent({ kind: "contact.updated", id });
      // An explicit human mark is recorded per registration (all of this contact's webinar rows unless one is named).
      const mine = (await loadWebinarLeads(userId, isAdmin)).filter(l => l.contactId === id && (!onlyReg || l.registrationId === onlyReg));
      for (const l of mine) {
        await pool.query(
          `INSERT INTO webinar_purchases (payment_id, owner_id, provider, email, registration_id, contact_id, webinar_id, classification)
           VALUES ($1,$2,'manual',$3,$4,$5,$6,'verified') ON CONFLICT (payment_id) DO NOTHING`,
          [`manual:${l.registrationId}`, l.ownerId, l.email, l.registrationId, id, l.webinarId]);
      }
      await syncWebinarLeadsToCrm(userId, isAdmin);
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e?.message || "Failed" }); }
  });

  // Webinars workspace CRM tab: read from the main CRM so it matches it .
  app.get("/api/webinar-contacts", requireAuth, async (req: Request, res: Response) => {
    try {
      const { userId, isAdmin } = scope(req);
      const leads = await loadWebinarLeads(userId, isAdmin);
      const by = new Map<string, Row[]>();
      for (const l of leads) if (l.contactId) by.set(l.contactId, [...(by.get(l.contactId) || []), l]);
      const { rows } = await pool.query(
        `SELECT id, first_name, last_name, email, phone, company, source, status, notes, created_at FROM crm_contacts
          WHERE deleted_at IS NULL AND archived_at IS NULL AND ($1 OR owner_id = $2) ORDER BY created_at DESC LIMIT 1000`, [isAdmin, userId]);
      const out: any[] = rows.map((c: any) => {
        const l = by.get(c.id) || [];
        const watch = l.reduce((s, x) => s + x.watchSeconds, 0);
        const bought = l.length ? l.some(x => x.bought) : c.status === "customer";
        const stage = bought ? "converted" : watch >= 15 ? "attended" : l.length ? "registered" : "lead";
        const seg = bought ? "bought" : l.length ? (["hot", "warm", "watched"].find(s => l.some(x => x.segment === s)) || "no_show") : null;
        return {
          id: c.id, name: [c.first_name, c.last_name].filter(Boolean).join(" ") || c.email, email: c.email, phone: c.phone,
          company: c.company, source: c.source, segment: seg || "general", stage, notes: c.notes, createdAt: c.created_at,
          watchSeconds: watch, ctaClicks: l.reduce((s, x) => s + x.ctaClicks, 0), crm: true,
        };
      });
      res.setHeader("Cache-Control", "no-store");
      res.json(out);
    } catch (e: any) {
      console.error("[webinar-lead-intel] contacts failed:", e?.message || e);
      res.status(500).json({ message: e?.message || "Failed" });
    }
  });

  // Add / edit / delete from that tab now act on the main CRM (legacy ids fall through to the old handlers).
  app.post("/api/webinar-contacts", requireAuth, async (req: Request, res: Response) => {
    try {
      const { userId } = scope(req);
      const b = req.body || {};
      const out = await getOrCreateCrmContactId({ userId, email: b.email, name: b.name, phone: b.phone, source: "manual", tags: [] });
      if (!out) return res.status(400).json({ message: "A valid email is required" });
      if (b.company) await pool.query(`UPDATE crm_contacts SET company = COALESCE(company, $2) WHERE id = $1`, [out.contactId, String(b.company)]);
      res.status(201).json({ id: out.contactId });
    } catch (e: any) { res.status(500).json({ message: e?.message || "Failed" }); }
  });

  app.patch("/api/webinar-contacts/:id", requireAuth, async (req: Request, res: Response, next: any) => {
    try {
      const { userId, isAdmin } = scope(req);
      const id = String(req.params.id);
      const found = await pool.query(`SELECT 1 FROM crm_contacts WHERE id = $1 AND deleted_at IS NULL AND ($2 OR owner_id = $3)`, [id, isAdmin, userId]);
      if (!found.rows.length) return next();
      if (req.body?.stage === "converted") {
        await pool.query(`UPDATE crm_contacts SET status = 'customer', lifecycle_stage = 'customer', updated_at = now() WHERE id = $1`, [id]);
        emitCrmEvent({ kind: "contact.updated", id });
      }
      res.json({ id });
    } catch (e: any) { res.status(500).json({ message: e?.message || "Failed" }); }
  });

  app.delete("/api/webinar-contacts/:id", requireAuth, async (req: Request, res: Response, next: any) => {
    try {
      const { userId, isAdmin } = scope(req);
      const id = String(req.params.id);
      const r = await pool.query(`UPDATE crm_contacts SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL AND ($2 OR owner_id = $3)`, [id, isAdmin, userId]);
      if (!r.rowCount) return next();
      emitCrmEvent({ kind: "contact.deleted", id });
      res.json({ message: "Deleted" });
    } catch (e: any) { res.status(500).json({ message: e?.message || "Failed" }); }
  });

  // Keep the CRM fresh without anyone opening the page.
  const timer = setInterval(() => { syncWebinarLeadsToCrm("", true).catch(() => {}); }, 10 * 60 * 1000);
  (timer as any).unref?.();
}
