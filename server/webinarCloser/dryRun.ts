/**
 * Closer tick, DRY-RUN ONLY. It claims (registrant, step) rows and stores the draft that WOULD be sent.
 * It has no transport and no send path. A real sender must be added deliberately, and must stay blocked
 * while WEBINAR_OUTBOUND_DISABLED is true. Nothing here is scheduled unless WEBINAR_CLOSER_DRY_RUN=true.
 */
import { WEBINAR_OUTBOUND_DISABLED } from "../webinarOutboundDisabled";
import { decideStep, draftMessage, type CloserStep } from "./decide";

type Query = (text: string, values?: any[]) => Promise<{ rows: any[]; rowCount: number | null }>;
export const closerDryRunEnabled = (env: NodeJS.ProcessEnv = process.env) => env.WEBINAR_CLOSER_DRY_RUN === "true";
export const DAILY_DRAFT_CAP = 200;

const readyBy = new WeakMap<Query, Promise<void>>();
export function ensureCloserSchema(query: Query) {
  const hit = readyBy.get(query); if (hit) return hit;
  const ready = query(`
    CREATE TABLE IF NOT EXISTS webinar_closer_log (
      id SERIAL PRIMARY KEY, webinar_id VARCHAR NOT NULL REFERENCES webinar_funnels(id) ON DELETE CASCADE,
      registration_id VARCHAR NOT NULL, email_norm TEXT NOT NULL, step TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'dry_run', draft_subject TEXT, draft_text TEXT,
      claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_webinar_closer_step UNIQUE (webinar_id, registration_id, step));`)
    .then(() => undefined, (e) => { readyBy.delete(query); throw e; });
  readyBy.set(query, ready);
  return ready;
}

/** Registrants of recently ended funnels who watched 50%+ or clicked the CTA (decideStep filters). Purchased flag comes from webinar_purchases. */
const CANDIDATES = `
  SELECT f.id AS webinar_id, f.title, f.host_name, f.cta_url,
         f.scheduled_at + (COALESCE(f.duration_minutes,60) * INTERVAL '1 minute') AS ended_at,
         r.id AS registration_id, r.name, LOWER(TRIM(r.email)) AS email_norm,
         EXISTS (SELECT 1 FROM webinar_purchases p WHERE p.email IS NOT NULL AND LOWER(TRIM(p.email)) = LOWER(TRIM(r.email))
                  AND (p.webinar_id = f.id OR p.webinar_id IS NULL OR p.registration_id = r.id)) AS purchased,
         EXISTS (SELECT 1 FROM webinar_cta_clicks c WHERE c.webinar_id = f.id
                  AND (c.registration_id = r.id OR LOWER(TRIM(c.email)) = LOWER(TRIM(r.email)))) AS clicked,
         COALESCE((SELECT SUM(a.watch_seconds) FROM webinar_attendance a WHERE a.registration_id = r.id), 0)::int AS watch_seconds,
         COALESCE(f.duration_minutes,60) * 60 AS dur_seconds,
         ARRAY(SELECT l.step FROM webinar_closer_log l WHERE l.webinar_id = f.id AND l.registration_id = r.id) AS done_steps
    FROM webinar_funnels f JOIN webinar_funnel_registrations r ON r.webinar_id = f.id
   WHERE f.status IN ('published','ended') AND f.reminders_enabled = TRUE
     AND f.scheduled_at + (COALESCE(f.duration_minutes,60) * INTERVAL '1 minute') > $1::timestamptz - INTERVAL '4 days'
     AND f.scheduled_at + (COALESCE(f.duration_minutes,60) * INTERVAL '1 minute') < $1::timestamptz
     AND r.email IS NOT NULL AND TRIM(r.email) <> ''
   LIMIT 500`;

export async function runCloserDryRun(
  query: Query, now = new Date(), isOptedOut: (emailNorm: string) => Promise<boolean> = async () => false,
  ensurePurchases: () => Promise<unknown> = async () => (await import("../webinarPurchaseSync")).ensureWebinarPurchasesTable(),
) {
  await ensureCloserSchema(query);
  await ensurePurchases(); // webinar_purchases is created lazily by the purchase sync; the buyer check needs it
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  let drafted = Number((await query(`SELECT COUNT(*) n FROM webinar_closer_log WHERE claimed_at >= $1`, [today])).rows[0].n);
  const stats = { drafted: 0, skipped: {} as Record<string, number>, sent: 0, outboundDisabled: WEBINAR_OUTBOUND_DISABLED };
  for (const r of (await query(CANDIDATES, [now])).rows) {
    const d = decideStep({
      endedAt: new Date(r.ended_at), now, clicked: r.clicked, watchedPct: r.dur_seconds ? Math.min(1, r.watch_seconds / r.dur_seconds) : 0, purchased: r.purchased,
      optedOut: await isOptedOut(r.email_norm), doneSteps: r.done_steps as CloserStep[], dailyCapReached: drafted >= DAILY_DRAFT_CAP,
    });
    if ("skip" in d) { stats.skipped[d.skip] = (stats.skipped[d.skip] || 0) + 1; continue; }
    const draft = draftMessage(d.step, { name: r.name, webinarTitle: r.title, hostName: r.host_name, ctaUrl: r.cta_url, reason: r.clicked ? "clicked" : "watched" });
    const claim = await query(
      `INSERT INTO webinar_closer_log(webinar_id,registration_id,email_norm,step,mode,draft_subject,draft_text)
       VALUES($1,$2,$3,$4,'dry_run',$5,$6) ON CONFLICT DO NOTHING RETURNING id`,
      [r.webinar_id, r.registration_id, r.email_norm, d.step, draft.subject, draft.text]);
    if (claim.rows.length) { stats.drafted++; drafted++; }
  }
  return stats; // `sent` is always 0: this module cannot send.
}

export function startCloserDryRunJob(query: Query, env: NodeJS.ProcessEnv = process.env) {
  if (!closerDryRunEnabled(env)) return;
  let running = false;
  const tick = async () => {
    if (running) return; running = true;
    try { const s = await runCloserDryRun(query); if (s.drafted) console.log("[webinar-closer] dry-run drafted", s.drafted); }
    catch (e: any) { console.error("[webinar-closer] dry-run error:", e.message); }
    finally { running = false; }
  };
  setTimeout(tick, 60_000); setInterval(tick, 10 * 60_000);
}
