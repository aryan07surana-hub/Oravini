/**
 * Webinar AI closer — personalised post-webinar follow-ups with human review.
 *
 * Flow: a registrant who watched 50%+ of a webinar or clicked the offer CTA (and
 * has not bought and has not unsubscribed) gets an AI-drafted follow-up 24h
 * ("nudge_24h") and 48h ("deadline_48h") after the webinar ends. Drafts are never
 * sent automatically: the funnel owner reviews, edits, approves or rejects each
 * one at /tools/webinars/:id/follow-ups, and only approved drafts are emailed
 * (and SMSed when the registrant left a phone number and Twilio env keys are
 * configured). Sends honour a UTC quiet window, a daily cap, and a final
 * purchased/unsubscribed re-check at send time. Unreviewed drafts whose
 * registrant buys or unsubscribes are removed; approved ones are cancelled.
 *
 * Data is the live funnel data: webinar_funnel_registrations, webinar_attendance
 * (watch seconds vs duration), webinar_cta_clicks, webinar_purchases (verified
 * only) and the new webinar_unsubscribes table (public /w/:slug/unsubscribe link
 * in every closer email).
 *
 * Deliberately independent of WEBINAR_OUTBOUND_DISABLED: that switch covers the
 * automatic template sends (confirmations, reminders, segmented follow-ups). The
 * closer only ever sends a message a human approved, so it stays available while
 * automatic delivery is off.
 */
import { pool } from "./storage";
import { aiChatJson, GROQ_DEFAULT_MODEL } from "./aiService";
import { getTransport, fromAddress, appBaseUrl } from "./webinarFunnelEmail";

// ── Decision rules (pure; unit-tested without a DB) ─────────────────────────
export const WATCH_PCT_THRESHOLD = 0.5;
export type CloserStep = "nudge_24h" | "deadline_48h";
export const CLOSER_STEPS: CloserStep[] = ["nudge_24h", "deadline_48h"];
export const STEP_DELAY_HOURS: Record<CloserStep, number> = { nudge_24h: 24, deadline_48h: 48 };
/** A step is skipped (never drafted late) once it is this many hours overdue, so a deploy never drafts for old webinars. */
export const STALE_AFTER_HOURS = 12;
/** Approved drafts are only sent inside this UTC hour window (inclusive start, exclusive end). */
export const SEND_WINDOW_UTC = { from: 6, to: 20 };
/** Max emails the closer sends per UTC day across the platform (env override). */
export const closerDailyCap = () => Number(process.env.WEBINAR_CLOSER_DAILY_CAP || 200);
/** Max AI drafts generated per tick; the next tick picks up the rest. */
const GENERATE_BATCH = 25;
/** Max approved drafts sent per tick. */
const SEND_BATCH = 50;

export type CloserDecideInput = {
  endedAt: Date;
  now: Date;
  clicked: boolean;
  watchedPct?: number; // 0..1
  purchased: boolean;
  optedOut: boolean;
  doneSteps: CloserStep[]; // steps that already have a draft row (any status) or were sent
};
export type CloserDecision =
  | { step: CloserStep }
  | { skip: "not_interested" | "purchased" | "opted_out" | "not_due" | "stale" | "complete" };

export function decideCloserStep(i: CloserDecideInput): CloserDecision {
  if (i.purchased) return { skip: "purchased" }; // buyer check comes first, before every step
  if (i.optedOut) return { skip: "opted_out" };
  if (!i.clicked && !((i.watchedPct ?? 0) >= WATCH_PCT_THRESHOLD)) return { skip: "not_interested" };
  const next = CLOSER_STEPS.find((s) => !i.doneSteps.includes(s));
  if (!next) return { skip: "complete" };
  const hrs = (i.now.getTime() - i.endedAt.getTime()) / 3600_000;
  const due = STEP_DELAY_HOURS[next];
  if (hrs < due) return { skip: "not_due" };
  if (hrs > due + STALE_AFTER_HOURS) return { skip: "stale" };
  return { step: next };
}

// ── Tables ──────────────────────────────────────────────────────────────────
let tablesReady: Promise<void> | null = null;
export function ensureWebinarCloserTables() {
  // Mirrors runMigrations in server/index.ts so the job works even if it runs first.
  tablesReady ??= pool.query(`
    CREATE TABLE IF NOT EXISTS webinar_closer_drafts (
      id SERIAL PRIMARY KEY,
      webinar_id VARCHAR NOT NULL,
      registration_id VARCHAR NOT NULL,
      step VARCHAR(16) NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'generating',
      email_norm TEXT NOT NULL,
      subject TEXT,
      body TEXT,
      sms TEXT,
      model TEXT,
      watched_pct INTEGER,
      clicked BOOLEAN NOT NULL DEFAULT FALSE,
      error TEXT,
      reviewed_by VARCHAR,
      generated_at TIMESTAMP,
      reviewed_at TIMESTAMP,
      sent_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
      CONSTRAINT webinar_closer_drafts_webinar_id_fk FOREIGN KEY (webinar_id) REFERENCES webinar_funnels(id) ON DELETE CASCADE,
      CONSTRAINT webinar_closer_drafts_registration_id_fk FOREIGN KEY (registration_id) REFERENCES webinar_funnel_registrations(id) ON DELETE CASCADE,
      CONSTRAINT uq_webinar_closer_step UNIQUE (webinar_id, registration_id, step)
    );
    CREATE INDEX IF NOT EXISTS idx_webinar_closer_status ON webinar_closer_drafts(status, webinar_id);
    CREATE TABLE IF NOT EXISTS webinar_unsubscribes (
      id SERIAL PRIMARY KEY,
      webinar_id VARCHAR NOT NULL,
      email_norm TEXT NOT NULL,
      registration_id VARCHAR,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      CONSTRAINT webinar_unsubscribes_webinar_id_fk FOREIGN KEY (webinar_id) REFERENCES webinar_funnels(id) ON DELETE CASCADE,
      CONSTRAINT uq_webinar_unsubscribes UNIQUE (webinar_id, email_norm)
    );
  `).then(() => undefined, (e) => { tablesReady = null; throw e; });
  return tablesReady;
}

// ── Copy generation ─────────────────────────────────────────────────────────
export type CloserContext = {
  step: CloserStep;
  firstName: string;
  webinarTitle: string;
  hostName: string;
  watchedPct: number | null; // 0..100, null when they did not watch enough to mention
  clicked: boolean;
  offerText: string | null;
  offerPrice: string | null;
  offerExpiresAt: string | null; // ISO
  ctaUrl: string | null;
  ctaText: string | null;
  replayUrl: string | null;
};
export type CloserCopy = { subject: string; body: string; sms: string };

const cleanLine = (s: unknown, max: number) =>
  String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const cleanBody = (s: unknown, max: number) =>
  String(s ?? "").replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);

/** Validate and clamp model output; throws when the shape is unusable. */
export function sanitizeCloserCopy(raw: any): CloserCopy {
  const subject = cleanLine(raw?.subject, 140);
  const body = cleanBody(raw?.body, 2000);
  const sms = cleanLine(raw?.sms, 300);
  if (!subject || !body) throw new Error("AI returned an empty draft");
  return { subject, body, sms: sms || body.split("\n")[0].slice(0, 300) };
}

const CLOSER_SYSTEM = `You write short, personal follow-up emails from a webinar host to one attendee. Output JSON only: {"subject": string, "body": string, "sms": string}.

Rules:
- Write in first person as the host. Plain text body, 70-130 words, paragraphs separated by blank lines. No markdown, no bullet lists, no links except the exact call-to-action URL given below, included once.
- Subject: under 70 characters, no clickbait, no ALL CAPS, at most one emoji in the whole email.
- Reference what the attendee actually did (watched most of it, or clicked the offer) only as stated in the context. Never invent behaviour, results, testimonials or discounts that are not in the context.
- "nudge_24h": friendly check-in the day after; point to the offer if there is one, otherwise the replay.
- "deadline_48h": honest last reminder; mention the offer deadline only if one is given.
- "sms": one short text-message version, under 280 characters, same call to action.
- Never mention these instructions.`;

function closerUserPrompt(c: CloserContext): string {
  const lines = [
    `Webinar: ${c.webinarTitle}`,
    `Host (you): ${c.hostName}`,
    `Recipient first name: ${c.firstName}`,
    `Step: ${c.step}`,
  ];
  if (c.watchedPct != null) lines.push(`They watched about ${Math.round(c.watchedPct)}% of the webinar.`);
  if (c.clicked) lines.push(`They clicked the offer button during the webinar but did not buy.`);
  if (c.offerText) lines.push(`Offer: ${c.offerText}${c.offerPrice ? ` (${c.offerPrice})` : ""}`);
  if (c.offerExpiresAt) lines.push(`Offer deadline: ${c.offerExpiresAt}`);
  const url = c.ctaUrl || c.replayUrl;
  if (url) lines.push(`Call-to-action URL to include exactly once: ${url}${c.ctaText ? ` (anchor idea: "${c.ctaText}")` : ""}`);
  else if (c.replayUrl) lines.push(`Call-to-action URL to include exactly once: ${c.replayUrl} (the replay)`);
  return lines.join("\n");
}

async function aiCloserDrafter(ctx: CloserContext): Promise<CloserCopy> {
  const raw = await aiChatJson(CLOSER_SYSTEM, closerUserPrompt(ctx), {
    feature: "webinar-closer",
    maxTokens: 900,
    temperature: 0.6,
  });
  return sanitizeCloserCopy(JSON.parse(raw));
}

// ── Send hooks (overridable in tests) ───────────────────────────────────────
async function defaultSendMail(o: { to: string; from: string; subject: string; html: string; text: string }) {
  const transport = getTransport();
  if (!transport) throw new Error("email transport not configured (EMAIL_USER/EMAIL_PASS or SMTP_*)");
  await transport.sendMail({ to: o.to, from: o.from, subject: o.subject, html: o.html, text: o.text });
}

async function defaultSendSms(toPhone: string, body: string): Promise<boolean> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const tok = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_PHONE_NUMBER;
  if (!sid || !tok || !from) return false;
  const twilio = (await import("twilio")).default;
  await twilio(sid, tok).messages.create({ to: toPhone, from, body });
  return true;
}

/** Test seam: swap the drafter/transports/clock. Production defaults are restored by __resetCloserHooks. */
export const closerHooks = {
  drafter: aiCloserDrafter as (ctx: CloserContext) => Promise<CloserCopy>,
  sendMail: defaultSendMail,
  sendSms: defaultSendSms as (toPhone: string, body: string) => Promise<boolean>,
  now: () => new Date(),
};
export function __resetCloserHooks() {
  closerHooks.drafter = aiCloserDrafter;
  closerHooks.sendMail = defaultSendMail;
  closerHooks.sendSms = defaultSendSms;
  closerHooks.now = () => new Date();
}

// ── Email rendering ─────────────────────────────────────────────────────────
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const safeUrl = (u: string | null | undefined) => (u && /^https?:\/\//i.test(u.trim()) ? u.trim() : "");

export function closerUnsubscribeUrl(slug: string, registrationId: string) {
  return `${appBaseUrl()}/w/${encodeURIComponent(slug)}/unsubscribe/${encodeURIComponent(registrationId)}`;
}

export function renderCloserEmail(o: {
  body: string; ctaUrl: string | null; ctaText: string | null; unsubscribeUrl: string; hostName: string;
}): { html: string; text: string } {
  const paras = o.body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const ctaUrl = safeUrl(o.ctaUrl);
  const htmlParas = paras.map((p) => `<p style="margin:0 0 14px;line-height:1.55;">${esc(p).replace(/\n/g, "<br>")}</p>`).join("\n");
  const cta = ctaUrl
    ? `<a href="${esc(ctaUrl)}" style="display:inline-block;background:#d4b461;color:#000;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold;margin:8px 0 16px;">${esc((o.ctaText || "").trim() || "View the offer")}</a>`
    : "";
  const html = `<div style="font-family:-apple-system,sans-serif;max-width:600px;margin:0 auto;padding:32px 20px;color:#1a1a1a;">
${htmlParas}
${cta}
<p style="margin:24px 0 0;color:#888;font-size:12px;">${esc(o.hostName)} · <a href="${esc(o.unsubscribeUrl)}" style="color:#888;">Unsubscribe from follow-ups about this webinar</a></p>
</div>`;
  const text = `${paras.join("\n\n")}${ctaUrl ? `\n\n${(o.ctaText || "").trim() || "View the offer"}: ${ctaUrl}` : ""}\n\n— ${o.hostName}\nUnsubscribe: ${o.unsubscribeUrl}`;
  return { html, text };
}

// ── Shared queries ──────────────────────────────────────────────────────────
type FunnelRow = {
  id: string; user_id: string; slug: string; title: string; host_name: string | null;
  cta_url: string | null; cta_text: string | null; offer_text: string | null; offer_price: string | null;
  offer_expires_at: Date | null; replay_url: string | null; dur_min: number; ended_at: Date;
};

/** Funnels whose closer window is open right now (ended 24h..61h ago). */
async function loadDueFunnels(onlyWebinarId?: string): Promise<FunnelRow[]> {
  const { rows } = await pool.query(
    `SELECT f.id, f.user_id, f.slug, f.title, f.host_name, f.cta_url, f.cta_text,
            f.offer_text, f.offer_price, f.offer_expires_at, f.replay_url,
            COALESCE(f.duration_minutes, 60) AS dur_min,
            f.scheduled_at + (COALESCE(f.duration_minutes, 60) * INTERVAL '1 minute') AS ended_at
       FROM webinar_funnels f
      WHERE f.status IN ('published', 'ended')
        AND f.reminders_enabled = TRUE
        AND f.scheduled_at + (COALESCE(f.duration_minutes, 60) * INTERVAL '1 minute') <= NOW() - INTERVAL '24 hours'
        AND f.scheduled_at + (COALESCE(f.duration_minutes, 60) * INTERVAL '1 minute') > NOW() - INTERVAL '61 hours'
        ${onlyWebinarId ? "AND f.id = $1" : ""}`,
    onlyWebinarId ? [onlyWebinarId] : [],
  );
  return rows;
}

export type CloserCandidate = {
  registration_id: string; name: string; email: string; phone: string | null; email_norm: string;
  watch_seconds: number; clicked: boolean; purchased: boolean; unsubscribed: boolean;
};

/** Registrants of one funnel with their engagement, buyer and opt-out state. */
async function loadCandidates(webinarId: string): Promise<CloserCandidate[]> {
  const { rows } = await pool.query(
    `SELECT r.id AS registration_id, r.name, r.email, r.phone,
            LOWER(TRIM(r.email)) AS email_norm,
            COALESCE((SELECT SUM(a.watch_seconds) FROM webinar_attendance a
                       WHERE a.webinar_id = r.webinar_id
                         AND (a.registration_id = r.id OR LOWER(TRIM(COALESCE(a.email, ''))) = LOWER(TRIM(r.email)))), 0)::int AS watch_seconds,
            EXISTS (SELECT 1 FROM webinar_cta_clicks c
                     WHERE c.webinar_id = r.webinar_id
                       AND (c.registration_id = r.id OR LOWER(TRIM(COALESCE(c.email, ''))) = LOWER(TRIM(r.email)))) AS clicked,
            EXISTS (SELECT 1 FROM webinar_purchases p
                     WHERE p.registration_id = r.id AND p.classification = 'verified') AS purchased,
            EXISTS (SELECT 1 FROM webinar_unsubscribes u
                     WHERE u.webinar_id = r.webinar_id AND u.email_norm = LOWER(TRIM(r.email))) AS unsubscribed
       FROM webinar_funnel_registrations r
      WHERE r.webinar_id = $1 AND r.email IS NOT NULL AND TRIM(r.email) <> ''`,
    [webinarId],
  );
  return rows;
}

/** Remove unreviewed drafts, and cancel approved/failed ones, for registrants who bought or unsubscribed. */
export async function removeIneligibleDrafts(webinarId: string): Promise<{ removed: number; cancelled: number }> {
  const ineligible = `EXISTS (SELECT 1 FROM webinar_purchases p WHERE p.registration_id = r.id AND p.classification = 'verified')
      OR EXISTS (SELECT 1 FROM webinar_unsubscribes u WHERE u.webinar_id = r.webinar_id AND u.email_norm = LOWER(TRIM(r.email)))`;
  const del = await pool.query(
    `DELETE FROM webinar_closer_drafts d USING webinar_funnel_registrations r
      WHERE d.registration_id = r.id AND d.webinar_id = $1 AND d.status IN ('generating', 'draft', 'error') AND (${ineligible})`,
    [webinarId],
  );
  const cancel = await pool.query(
    `UPDATE webinar_closer_drafts d SET status = 'cancelled', updated_at = NOW()
      FROM webinar_funnel_registrations r
      WHERE d.registration_id = r.id AND d.webinar_id = $1 AND d.status IN ('approved', 'failed') AND (${ineligible})`,
    [webinarId],
  );
  return { removed: del.rowCount ?? 0, cancelled: cancel.rowCount ?? 0 };
}

// ── Draft generation ────────────────────────────────────────────────────────
/** Generate the AI copy for one claimed 'generating' row and store it as a reviewable draft. */
export async function generateCloserDraftForRow(draftId: number): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT d.id, d.webinar_id, d.registration_id, d.step, d.watched_pct, d.clicked,
            r.name, f.title, f.host_name, f.cta_url, f.cta_text, f.offer_text, f.offer_price, f.offer_expires_at, f.replay_url, f.slug
       FROM webinar_closer_drafts d
       JOIN webinar_funnel_registrations r ON r.id = d.registration_id
       JOIN webinar_funnels f ON f.id = d.webinar_id
      WHERE d.id = $1`,
    [draftId],
  );
  const row = rows[0];
  if (!row) return false;
  try {
    const ctx: CloserContext = {
      step: row.step,
      firstName: (row.name || "").trim().split(/\s+/)[0] || "there",
      webinarTitle: row.title,
      hostName: (row.host_name || "").trim() || "Your host",
      watchedPct: row.watched_pct != null && row.watched_pct >= WATCH_PCT_THRESHOLD * 100 ? row.watched_pct : null,
      clicked: !!row.clicked,
      offerText: row.offer_text, offerPrice: row.offer_price,
      offerExpiresAt: row.offer_expires_at ? new Date(row.offer_expires_at).toISOString().slice(0, 10) : null,
      ctaUrl: safeUrl(row.cta_url) || null,
      ctaText: row.cta_text,
      replayUrl: safeUrl(row.replay_url) || null,
    };
    const copy = await closerHooks.drafter(ctx);
    await pool.query(
      `UPDATE webinar_closer_drafts
          SET status = 'draft', subject = $2, body = $3, sms = $4, model = $5, error = NULL, generated_at = NOW(), updated_at = NOW()
        WHERE id = $1`,
      [draftId, copy.subject, copy.body, copy.sms, GROQ_DEFAULT_MODEL],
    );
    return true;
  } catch (e: any) {
    await pool.query(
      `UPDATE webinar_closer_drafts SET status = 'error', error = $2, updated_at = NOW() WHERE id = $1`,
      [draftId, String(e?.message || e).slice(0, 500)],
    );
    return false;
  }
}

/**
 * One closer pass: for every funnel in its follow-up window, drop drafts that
 * became ineligible, then claim and draft the next due step for each eligible
 * registrant. Idempotent: the (webinar, registration, step) unique key means a
 * step is drafted at most once no matter how often this runs.
 */
export async function runWebinarCloserTick(now: Date = closerHooks.now(), onlyWebinarId?: string): Promise<{ drafted: number; failed: number; removed: number }> {
  await ensureWebinarCloserTables();
  const funnels = await loadDueFunnels(onlyWebinarId);
  let drafted = 0, failed = 0, removed = 0;
  let budget = GENERATE_BATCH;
  for (const f of funnels) {
    const clean = await removeIneligibleDrafts(f.id);
    removed += clean.removed + clean.cancelled;
    if (budget <= 0) continue;
    const [candidates, existing] = await Promise.all([
      loadCandidates(f.id),
      pool.query(`SELECT registration_id, step, status FROM webinar_closer_drafts WHERE webinar_id = $1`, [f.id]),
    ]);
    const byReg = new Map<string, CloserStep[]>();
    for (const d of existing.rows) {
      // Rejected rows stay "done": the owner chose not to send that step, so it is never redrafted.
      const arr = byReg.get(d.registration_id) ?? [];
      arr.push(d.step);
      byReg.set(d.registration_id, arr);
    }
    for (const c of candidates) {
      if (budget <= 0) break;
      const watchedPct = f.dur_min > 0 ? c.watch_seconds / (f.dur_min * 60) : 0;
      const decision = decideCloserStep({
        endedAt: new Date(f.ended_at), now,
        clicked: !!c.clicked, watchedPct,
        purchased: !!c.purchased, optedOut: !!c.unsubscribed,
        doneSteps: byReg.get(c.registration_id) ?? [],
      });
      if (!("step" in decision)) continue;
      const claimed = await pool.query(
        `INSERT INTO webinar_closer_drafts (webinar_id, registration_id, step, status, email_norm, watched_pct, clicked)
         VALUES ($1, $2, $3, 'generating', $4, $5, $6)
         ON CONFLICT DO NOTHING RETURNING id`,
        [f.id, c.registration_id, decision.step, c.email_norm, Math.round(watchedPct * 100), !!c.clicked],
      );
      const id = claimed.rows[0]?.id;
      if (!id) continue; // another instance claimed it first
      budget--;
      (await generateCloserDraftForRow(id)) ? drafted++ : failed++;
    }
  }
  if (drafted || failed || removed) {
    console.log(`[webinar-closer] tick: ${drafted} drafted, ${failed} failed, ${removed} removed/cancelled`);
  }
  return { drafted, failed, removed };
}

// ── Sending approved drafts ─────────────────────────────────────────────────
/** True when now (UTC) is outside the allowed send window. */
export const inQuietHours = (d: Date) => {
  const h = d.getUTCHours();
  return h < SEND_WINDOW_UTC.from || h >= SEND_WINDOW_UTC.to;
};

export async function sendApprovedCloserDrafts(now: Date = closerHooks.now()): Promise<{ sent: number; failed: number; cancelled: number }> {
  await ensureWebinarCloserTables();
  if (inQuietHours(now)) return { sent: 0, failed: 0, cancelled: 0 };
  const cap = closerDailyCap();
  const { rows: countRows } = await pool.query(
    `SELECT COUNT(*)::int AS n FROM webinar_closer_drafts WHERE status = 'sent' AND sent_at >= date_trunc('day', NOW() AT TIME ZONE 'UTC')`,
  );
  let remaining = Math.max(0, cap - (countRows[0]?.n ?? 0));
  const { rows } = await pool.query(
    `SELECT d.id, d.registration_id, d.step, d.subject, d.body, d.sms,
            r.name, r.email, r.phone,
            f.title, f.host_name, f.slug, f.cta_url, f.cta_text,
            EXISTS (SELECT 1 FROM webinar_purchases p WHERE p.registration_id = d.registration_id AND p.classification = 'verified') AS purchased,
            EXISTS (SELECT 1 FROM webinar_unsubscribes u WHERE u.webinar_id = d.webinar_id AND u.email_norm = d.email_norm) AS unsubscribed
       FROM webinar_closer_drafts d
       JOIN webinar_funnel_registrations r ON r.id = d.registration_id
       JOIN webinar_funnels f ON f.id = d.webinar_id
      WHERE d.status = 'approved'
      ORDER BY d.reviewed_at NULLS LAST, d.id
      LIMIT $1`,
    [SEND_BATCH],
  );
  let sent = 0, failed = 0, cancelled = 0;
  for (const row of rows) {
    if (remaining <= 0) break;
    if (row.purchased || row.unsubscribed) {
      await pool.query(`UPDATE webinar_closer_drafts SET status = 'cancelled', updated_at = NOW() WHERE id = $1 AND status = 'approved'`, [row.id]);
      cancelled++;
      continue;
    }
    // Atomic claim: only one instance flips approved -> sending.
    const claim = await pool.query(
      `UPDATE webinar_closer_drafts SET status = 'sending', updated_at = NOW() WHERE id = $1 AND status = 'approved' RETURNING id`,
      [row.id],
    );
    if (!claim.rows[0]) continue;
    try {
      const hostName = (row.host_name || "").trim() || "Oravini";
      const { html, text } = renderCloserEmail({
        body: row.body, ctaUrl: row.cta_url, ctaText: row.cta_text,
        unsubscribeUrl: closerUnsubscribeUrl(row.slug, row.registration_id), hostName,
      });
      await closerHooks.sendMail({
        to: row.email, from: fromAddress(row.host_name), subject: row.subject, html, text,
      });
      let smsNote = "";
      if (row.phone && row.sms) {
        try {
          const did = await closerHooks.sendSms(row.phone, `${row.sms}\n\nReply STOP to opt out.`);
          smsNote = did ? " (SMS also sent)" : "";
        } catch (e: any) {
          smsNote = ` (SMS failed: ${String(e?.message || e).slice(0, 120)})`;
        }
      }
      await pool.query(
        `UPDATE webinar_closer_drafts SET status = 'sent', sent_at = NOW(), error = $2, updated_at = NOW() WHERE id = $1`,
        [row.id, smsNote || null],
      );
      sent++;
      remaining--;
    } catch (e: any) {
      await pool.query(
        `UPDATE webinar_closer_drafts SET status = 'failed', error = $2, updated_at = NOW() WHERE id = $1`,
        [row.id, String(e?.message || e).slice(0, 500)],
      );
      failed++;
    }
  }
  if (sent || failed || cancelled) {
    console.log(`[webinar-closer] send: ${sent} sent, ${failed} failed, ${cancelled} cancelled`);
  }
  return { sent, failed, cancelled };
}

// ── Unsubscribe ─────────────────────────────────────────────────────────────
export async function recordWebinarUnsubscribe(webinarId: string, registrationId: string): Promise<{ email: string } | null> {
  await ensureWebinarCloserTables();
  const { rows } = await pool.query(
    `SELECT id, email FROM webinar_funnel_registrations WHERE id = $1 AND webinar_id = $2`,
    [registrationId, webinarId],
  );
  const reg = rows[0];
  if (!reg) return null;
  const emailNorm = String(reg.email).trim().toLowerCase();
  await pool.query(
    `INSERT INTO webinar_unsubscribes (webinar_id, email_norm, registration_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [webinarId, emailNorm, registrationId],
  );
  // Anything not yet sent is cancelled immediately; nothing more is ever drafted.
  await pool.query(
    `UPDATE webinar_closer_drafts SET status = 'cancelled', updated_at = NOW()
      WHERE webinar_id = $1 AND registration_id = $2 AND status IN ('generating', 'draft', 'error', 'approved', 'failed')`,
    [webinarId, registrationId],
  );
  return { email: reg.email };
}

// ── Job ─────────────────────────────────────────────────────────────────────
let started = false;
let running = false;
export function startWebinarCloserJob() {
  if (started) return;
  started = true;
  const tick = async () => {
    if (running) return; // a slow batch never overlaps the next tick in-process
    running = true;
    try {
      await runWebinarCloserTick();
      await sendApprovedCloserDrafts();
    } catch (e: any) {
      console.error("[webinar-closer] job error:", e?.message || e);
    } finally {
      running = false;
    }
  };
  setTimeout(tick, 45_000);
  setInterval(tick, 60_000);
}
