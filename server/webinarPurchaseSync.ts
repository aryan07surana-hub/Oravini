/**
 * Automatic "bought" detection for webinar registrants.
 *
 * Reads recent successful payments from the payment processors the owner connected
 * (Stripe charges, Whop payments) plus Oravini's own Whop checkouts, matches the payer
 * email to a webinar registrant who registered before paying, and then marks that person
 * as a buyer in the main CRM (contact status Customer). webinarLeadIntel's sync then adds
 * the webinar-buyer tag and moves the webinar deal to Won. Read-only against the
 * processors, idempotent, never creates or changes a payment.
 */
import { pool } from "./storage";
import { decryptCredential } from "./paymentsVault";
import { emitCrmEvent } from "./routes/crm-events";
import { getOrCreateCrmContactId } from "./crmLeadCapture";

const STRIPE_API = "https://api.stripe.com/v1";
const WHOP_API = "https://api.whop.com/api/v1";
const DAYS_BACK = 90;
const THROTTLE_MS = 2 * 60 * 1000;

type Paid = { id: string; provider: string; email: string; paidAt: Date; amountCents: number; currency: string; registrationId?: string };

let ready: Promise<void> | null = null;
function ensureTable() {
  if (!ready) {
    ready = pool.query(
      `CREATE TABLE IF NOT EXISTS webinar_purchases (
         payment_id TEXT PRIMARY KEY, owner_id VARCHAR NOT NULL, provider VARCHAR(16) NOT NULL, email TEXT NOT NULL,
         amount_cents BIGINT, currency VARCHAR(8), paid_at TIMESTAMP, registration_id VARCHAR, contact_id VARCHAR,
         created_at TIMESTAMP NOT NULL DEFAULT NOW())`,
    ).then(() => undefined).catch((e) => { ready = null; throw e; });
  }
  return ready;
}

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
      out.push({ id: `stripe:${c.id}`, provider: "stripe", email, paidAt: new Date((c.created || 0) * 1000), amountCents: c.amount || 0, currency: String(c.currency || "usd") });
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
      out.push({ id: `whop:${x.id}`, provider: "whop", email, paidAt: new Date(x.paid_at || x.created_at || 0), amountCents: Math.round(total * 100), currency: String(x.currency || "usd") });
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
      `SELECT p.whop_payment_id, p.amount_cents, p.currency, p.created_at, p.registration_id, lower(r.email) AS email
         FROM whop_platform_payments p JOIN webinar_funnel_registrations r ON r.id = p.registration_id
        WHERE p.user_id = $1 AND p.status = 'paid' AND p.registration_id IS NOT NULL`, [ownerId]);
    for (const o of own) all.push({ id: `whopplat:${o.whop_payment_id}`, provider: "whop", email: o.email, paidAt: new Date(o.created_at), amountCents: Number(o.amount_cents), currency: String(o.currency), registrationId: o.registration_id });
  } catch { /* table may not exist yet */ }
  return all;
}

const lastRun = new Map<string, number>();

async function syncOwner(ownerId: string): Promise<number> {
  const paid = await paidForOwner(ownerId);
  if (!paid.length) return 0;
  const { rows: done } = await pool.query(`SELECT payment_id FROM webinar_purchases WHERE payment_id = ANY($1::text[])`, [paid.map(p => p.id)]);
  const seen = new Set(done.map((d: any) => d.payment_id));
  const fresh = paid.filter(p => !seen.has(p.id));
  if (!fresh.length) return 0;
  const { rows: regs } = await pool.query(
    `SELECT r.id, r.name, r.phone, r.created_at, lower(r.email) AS email
       FROM webinar_funnel_registrations r JOIN webinar_funnels f ON f.id = r.webinar_id
      WHERE f.user_id = $1 AND r.email IS NOT NULL`, [ownerId]);
  let changed = 0;
  for (const p of fresh) {
    try {
      const reg = regs.find((r: any) => (p.registrationId ? r.id === p.registrationId : r.email === p.email) && new Date(r.created_at) <= new Date(p.paidAt.getTime() + 60000));
      if (!reg) continue;
      const c = await getOrCreateCrmContactId({ userId: ownerId, email: reg.email, name: reg.name, phone: reg.phone, source: "webinar", tags: [] });
      if (!c) continue;
      await pool.query(
        `UPDATE crm_contacts SET status = 'customer'::crm_contact_status, lifecycle_stage = 'customer', updated_at = now() WHERE id = $1 AND deleted_at IS NULL`, [c.contactId]);
      emitCrmEvent({ kind: "contact.updated", id: c.contactId });
      await pool.query(
        `INSERT INTO webinar_purchases (payment_id, owner_id, provider, email, amount_cents, currency, paid_at, registration_id, contact_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (payment_id) DO NOTHING`,
        [p.id, ownerId, p.provider, p.email, p.amountCents, p.currency, p.paidAt, reg.id, c.contactId]);
      changed++;
    } catch (e: any) { console.error("[webinar-purchases] apply failed", p.id, e?.message || e); }
  }
  return changed;
}

/** Mark registrants who paid as customers. Admin / empty userId means every owner with a payment source. */
export async function syncWebinarPurchases(userId: string, isAdmin: boolean): Promise<number> {
  await ensureTable();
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
