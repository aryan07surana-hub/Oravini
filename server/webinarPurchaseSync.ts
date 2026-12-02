/**
 * Automatic "bought" detection for webinar registrants.
 *
 * Reads recent successful payments from the payment processors the owner connected
 * (Stripe charges, Whop payments) plus Oravini's own Whop checkouts. A payment counts as a
 * purchase for ONE webinar only when it carries that registration's exact id (Oravini's own
 * Whop checkout, or processor metadata oravini_registration_id) and the registration belongs
 * to the owner and was created before the payment. An email match alone proves nothing about
 * which webinar or offer was bought, so such payments stay unclassified: they are not stored
 * and change nothing. Verified purchases are stored per registration in webinar_purchases;
 * webinarLeadIntel reads them per webinar row. Read-only against the processors, idempotent.
 *
 * Set WEBINAR_AUTO_PURCHASE_CLASSIFIER=off to disable automatic classification entirely
 * (payment connections and the watch-time view keep working).
 */
import { pool } from "./storage";
import { decryptCredential } from "./paymentsVault";
import { emitCrmEvent } from "./routes/crm-events";
import { getOrCreateCrmContactId } from "./crmLeadCapture";

const STRIPE_API = "https://api.stripe.com/v1";
const WHOP_API = "https://api.whop.com/api/v1";
const DAYS_BACK = 90;
const THROTTLE_MS = 2 * 60 * 1000;

type Paid = { id: string; provider: string; email: string; paidAt: Date; amountCents: number; currency: string; registrationId?: string; checkoutWebinarId?: string | null };
type Reg = { id: string; webinar_id: string; name: string; phone: string | null; created_at: any; email: string };

export const autoClassifierEnabled = () => String(process.env.WEBINAR_AUTO_PURCHASE_CLASSIFIER || "on").trim().toLowerCase() !== "off";

let ready: Promise<void> | null = null;
export function ensureWebinarPurchasesTable() {
  if (!ready) {
    ready = pool.query(
      `CREATE TABLE IF NOT EXISTS webinar_purchases (
         payment_id TEXT PRIMARY KEY, owner_id VARCHAR NOT NULL, provider VARCHAR(16) NOT NULL, email TEXT NOT NULL,
         amount_cents BIGINT, currency VARCHAR(8), paid_at TIMESTAMP, registration_id VARCHAR, contact_id VARCHAR,
         created_at TIMESTAMP NOT NULL DEFAULT NOW())`,
    ).then(() => pool.query(
      `ALTER TABLE webinar_purchases ADD COLUMN IF NOT EXISTS webinar_id VARCHAR;
       ALTER TABLE webinar_purchases ADD COLUMN IF NOT EXISTS classification VARCHAR(16);`,
    )).then(() => undefined).catch((e) => { ready = null; throw e; });
  }
  return ready;
}

const regIdFrom = (m: any): string | undefined => (typeof m?.oravini_registration_id === "string" && m.oravini_registration_id.trim() ? m.oravini_registration_id.trim().slice(0, 64) : undefined);
const clean = (e: any) => (typeof e === "string" ? e.trim().toLowerCase() : "");

async function getJson(url: string, key: string): Promise<any> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  return res.json();
}

async function fetchStripePaid(key: string): Promise<Paid[]> {
  const out: Paid[] = [];
  const since = Math.floor((Date.now() - DAYS_BACK * 86400000) / 1000);
  let after: string | null = null;
  for (let page = 0; page < 5; page++) {
    const p = new URLSearchParams({ limit: "100", "created[gte]": String(since) });
    if (after) p.set("starting_after", after);
    const body = await getJson(`${STRIPE_API}/charges?${p}`, key);
    const data: any[] = Array.isArray(body?.data) ? body.data : [];
    for (const c of data) {
      if (c?.status !== "succeeded" || c.captured === false || c.refunded) continue;
      const email = clean(c.billing_details?.email || c.receipt_email);
      if (!email) continue;
      out.push({ id: `stripe:${c.id}`, provider: "stripe", registrationId: regIdFrom(c.metadata), email, paidAt: new Date((c.created || 0) * 1000), amountCents: c.amount || 0, currency: String(c.currency || "usd") });
    }
    if (!body?.has_more || !data.length) break;
    after = data[data.length - 1].id;
  }
  return out;
}

async function fetchWhopPaid(key: string, companyId: string): Promise<Paid[]> {
  const out: Paid[] = [];
  let after: string | null = null;
  for (let page = 0; page < 3; page++) {
    const p = new URLSearchParams({ account_id: companyId, first: "100" });
    if (after) p.set("after", after);
    const body = await getJson(`${WHOP_API}/payments?${p}`, key);
    const data: any[] = Array.isArray(body?.data) ? body.data : [];
    for (const x of data) {
      const st = String(x.substatus || x.status || "").toLowerCase();
      if (!["paid", "succeeded"].includes(st)) continue;
      if (x.refunded_at || Number(x.refunded_amount || 0) > 0) continue;
      const email = clean(x.user?.email || x.member?.user?.email || x.member?.email || x.email || x.customer_email);
      if (!email) continue;
      const total = typeof x.total === "number" ? x.total : typeof x.usd_total === "number" ? x.usd_total : 0;
      out.push({ id: `whop:${x.id}`, provider: "whop", registrationId: regIdFrom(x.metadata), email, paidAt: new Date(x.paid_at || x.created_at || 0), amountCents: Math.round(total * 100), currency: String(x.currency || "usd") });
    }
    const next = body?.page_info?.end_cursor;
    if (!body?.page_info?.has_next_page || !next) break;
    after = next;
  }
  return out;
}

async function paidForOwner(ownerId: string): Promise<Paid[]> {
  const all: Paid[] = [];
  const { rows } = await pool.query(`SELECT provider, secret_ciphertext, account_ref FROM payment_connections WHERE user_id = $1`, [ownerId]).catch(() => ({ rows: [] as any[] }));
  for (const r of rows) {
    try {
      const key = decryptCredential(r.secret_ciphertext, ownerId, r.provider);
      if (r.provider === "stripe") all.push(...await fetchStripePaid(key));
      else if (r.provider === "whop" && r.account_ref) all.push(...await fetchWhopPaid(key, r.account_ref));
    } catch (e: any) { console.warn("[webinar-purchases] processor read failed", ownerId, r.provider, e?.message || e); }
  }
  // Oravini's own Whop checkouts that carry the registration id directly.
  try {
    const { rows: own } = await pool.query(
      `SELECT p.whop_payment_id, p.amount_cents, p.currency, p.created_at, p.registration_id, lower(r.email) AS email, c.webinar_funnel_id
         FROM whop_platform_payments p JOIN webinar_funnel_registrations r ON r.id = p.registration_id
         LEFT JOIN whop_platform_checkouts c ON c.id = p.checkout_id
        WHERE p.user_id = $1 AND p.status = 'paid' AND p.registration_id IS NOT NULL`, [ownerId]);
    for (const o of own) all.push({ id: `whopplat:${o.whop_payment_id}`, provider: "whop", email: o.email, paidAt: new Date(o.created_at), amountCents: Number(o.amount_cents), currency: String(o.currency), registrationId: o.registration_id, checkoutWebinarId: o.webinar_funnel_id || null });
  } catch { /* table may not exist yet */ }
  return all;
}

const lastRun = new Map<string, number>();
/** Test hook: clear the per-owner throttle. */
export function resetWebinarPurchaseThrottle() { lastRun.clear(); }

/**
 * Exact-id match only. Returns the registration this payment is verified to belong to, or null
 * (unclassified). No email fallback, no "first eligible registration".
 */
export function matchRegistration(p: Paid, regs: Reg[]): Reg | null {
  if (!p.registrationId) return null;
  const reg = regs.find(r => r.id === p.registrationId);
  if (!reg) return null;
  if (p.checkoutWebinarId && p.checkoutWebinarId !== reg.webinar_id) return null; // checkout is for a different webinar
  const paidAt = p.paidAt.getTime();
  if (!Number.isFinite(paidAt) || new Date(reg.created_at).getTime() > paidAt + 60000) return null;
  return reg;
}

export async function applyPayments(ownerId: string, paid: Paid[], regs: Reg[]): Promise<{ verified: number; unclassified: number }> {
  let verified = 0, unclassified = 0;
  for (const p of paid) {
    try {
      const reg = matchRegistration(p, regs);
      if (!reg) { unclassified++; continue; }
      const c = await getOrCreateCrmContactId({ userId: ownerId, email: reg.email, name: reg.name, phone: reg.phone, source: "webinar", tags: [] });
      if (!c) { unclassified++; continue; }
      const ins = await pool.query(
        `INSERT INTO webinar_purchases (payment_id, owner_id, provider, email, amount_cents, currency, paid_at, registration_id, contact_id, webinar_id, classification)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'verified') ON CONFLICT (payment_id) DO NOTHING`,
        [p.id, ownerId, p.provider, p.email, p.amountCents, p.currency, p.paidAt, reg.id, c.contactId, reg.webinar_id]);
      if (ins?.rowCount === 0) continue; // replay
      await pool.query(
        `UPDATE crm_contacts SET status = 'customer'::crm_contact_status, lifecycle_stage = 'customer', updated_at = now() WHERE id = $1 AND deleted_at IS NULL`, [c.contactId]);
      emitCrmEvent({ kind: "contact.updated", id: c.contactId });
      verified++;
    } catch (e: any) { console.error("[webinar-purchases] apply failed", p.id, e?.message || e); }
  }
  return { verified, unclassified };
}

async function syncOwner(ownerId: string): Promise<number> {
  const paid = await paidForOwner(ownerId);
  if (!paid.length) return 0;
  const { rows: done } = await pool.query(`SELECT payment_id FROM webinar_purchases WHERE payment_id = ANY($1::text[])`, [paid.map(p => p.id)]);
  const seen = new Set(done.map((d: any) => d.payment_id));
  const fresh = paid.filter(p => !seen.has(p.id));
  if (!fresh.length) return 0;
  const { rows: regs } = await pool.query(
    `SELECT r.id, r.webinar_id, r.name, r.phone, r.created_at, lower(r.email) AS email
       FROM webinar_funnel_registrations r JOIN webinar_funnels f ON f.id = r.webinar_id
      WHERE f.user_id = $1 AND r.email IS NOT NULL`, [ownerId]);
  const r = await applyPayments(ownerId, fresh, regs);
  if (r.unclassified) console.info("[webinar-purchases] unclassified payments left untouched", ownerId, r.unclassified);
  return r.verified;
}

/** Mark registrants who paid as customers. Admin / empty userId means every owner with a payment source. */
export async function syncWebinarPurchases(userId: string, isAdmin: boolean): Promise<number> {
  if (!autoClassifierEnabled()) return 0;
  await ensureWebinarPurchasesTable();
  let owners: string[];
  if (isAdmin) {
    const { rows } = await pool.query(`SELECT DISTINCT user_id FROM payment_connections`).catch(() => ({ rows: [] as any[] }));
    owners = rows.map((r: any) => String(r.user_id));
    if (userId && !owners.includes(userId)) owners.push(userId);
  } else owners = [userId];
  let changed = 0;
  for (const o of owners) {
    if (!o || Date.now() - (lastRun.get(o) || 0) < THROTTLE_MS) continue;
    lastRun.set(o, Date.now());
    try { changed += await syncOwner(o); } catch (e: any) { console.error("[webinar-purchases] owner sync failed", o, e?.message || e); }
  }
  return changed;
}
