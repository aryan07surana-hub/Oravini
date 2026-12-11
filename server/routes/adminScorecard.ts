/**
 * Read-only data for the admin Overview "Weekly scorecard" and "Needs attention" cards.
 * Every section is independent: a failed query makes only that section `{ available: false }`,
 * it is never reported as zero. No writes, no payouts, no MRR.
 *
 * Windows are the last 7 COMPLETE local days (today excluded) vs the 7 before, in the viewer's timezone.
 * users.created_at / crm_tasks.due_at are naive UTC timestamps, so they are read with AT TIME ZONE 'UTC'.
 */
type Query = (text: string, values?: any[]) => Promise<{ rows: any[] }>;

export const TOMBSTONE = "reversal-before-fulfillment:%";
// Original verified charges; refunded/disputed rows stay (later reversals), tombstones never count.
const CHARGE = `p.status IN ('fulfilled','needs_review','refunded','disputed') AND COALESCE(p.review_reason,'') NOT LIKE '${TOMBSTONE}'`;
// $1 = IANA zone, $2 = "now" (timestamptz) so tests are deterministic.
const BOUNDS = `b AS (SELECT
    ($2::timestamptz AT TIME ZONE $1)::date AS today,
    ((($2::timestamptz AT TIME ZONE $1)::date - 7)::timestamp AT TIME ZONE $1) AS cur_lo,
    ((($2::timestamptz AT TIME ZONE $1)::date)::timestamp AT TIME ZONE $1) AS cur_hi,
    ((($2::timestamptz AT TIME ZONE $1)::date - 14)::timestamp AT TIME ZONE $1) AS prev_lo,
    date_trunc('month', $2::timestamptz AT TIME ZONE $1) AS month_local)`;

const n = (v: any) => Number(v || 0);
type Section<T> = { available: true } & T | { available: false; reason: string };

async function section<T>(fn: () => Promise<T>, reason: string): Promise<Section<T>> {
  try { return { available: true, ...(await fn()) } as Section<T>; } catch { return { available: false, reason }; }
}

export async function buildScorecard(query: Query, tz: string, now: Date = new Date()) {
  const at = now.toISOString();
  const has = async (t: string) => (await query(`SELECT to_regclass($1) IS NOT NULL AS ok`, [`public.${t}`])).rows[0]?.ok === true;
  const need = async (t: string) => { if (!(await has(t))) throw new Error(`missing ${t}`); };

  let windows: any = null;
  try {
    const w = (await query(`WITH ${BOUNDS} SELECT to_char(today - 7,'YYYY-MM-DD') AS cs, to_char(today - 1,'YYYY-MM-DD') AS ce,
        to_char(today - 14,'YYYY-MM-DD') AS ps, to_char(today - 8,'YYYY-MM-DD') AS pe, to_char(month_local,'YYYY-MM') AS month FROM b`, [tz, at])).rows[0];
    windows = { current: { start: w.cs, end: w.ce }, previous: { start: w.ps, end: w.pe }, month: w.month };
  } catch { /* windows stay null; each section below reports its own state */ }

  // Client-only signups, who of them finished onboarding (as of now) and who has a verified Whop charge (as of now).
  const signups = await section(async () => {
    await need("users");
    const sql = (paid: string) => `WITH ${BOUNDS} SELECT
        count(*) FILTER (WHERE ts >= b.cur_lo AND ts < b.cur_hi)::int AS cur,
        count(*) FILTER (WHERE ts >= b.prev_lo AND ts < b.cur_lo)::int AS prev,
        count(*) FILTER (WHERE ts >= b.cur_lo AND ts < b.cur_hi AND u.survey_completed)::int AS cur_onb,
        count(*) FILTER (WHERE ts >= b.prev_lo AND ts < b.cur_lo AND u.survey_completed)::int AS prev_onb,
        ${paid.replace(/CUR/g, "ts >= b.cur_lo AND ts < b.cur_hi").replace(/PREV/g, "ts >= b.prev_lo AND ts < b.cur_lo")}
      FROM users u CROSS JOIN b CROSS JOIN LATERAL (SELECT u.created_at AT TIME ZONE 'UTC' AS ts) x(ts)
      WHERE u.role = 'client'`;
    const paidSql = `count(*) FILTER (WHERE CUR AND EXISTS (SELECT 1 FROM billing_payments_v2 p WHERE p.user_id = u.id AND ${CHARGE}))::int AS cur_paid,
        count(*) FILTER (WHERE PREV AND EXISTS (SELECT 1 FROM billing_payments_v2 p WHERE p.user_id = u.id AND ${CHARGE}))::int AS prev_paid`;
    const billing = await has("billing_payments_v2");
    const r = (await query(sql(billing ? paidSql : `0::int AS cur_paid, 0::int AS prev_paid`), [tz, at])).rows[0];
    const pair = (c: any, p: any) => ({ current: n(c), previous: n(p) });
    return {
      signups: pair(r.cur, r.prev),
      onboardingComplete: pair(r.cur_onb, r.prev_onb),
      verifiedCharge: billing ? { available: true as const, ...pair(r.cur_paid, r.prev_paid) } : { available: false as const, reason: "Billing ledger not available." },
    };
  }, "Signup counts are unavailable.");

  const revenue = await section(async () => {
    await need("billing_payments_v2");
    const rows = (await query(`WITH ${BOUNDS} SELECT lower(p.currency) AS currency,
        COALESCE(SUM(p.amount_cents) FILTER (WHERE p.paid_at >= b.cur_lo AND p.paid_at < b.cur_hi),0)::bigint AS cur_cents,
        COUNT(*) FILTER (WHERE p.paid_at >= b.cur_lo AND p.paid_at < b.cur_hi)::int AS cur_n,
        COALESCE(SUM(p.amount_cents) FILTER (WHERE p.paid_at >= b.prev_lo AND p.paid_at < b.cur_lo),0)::bigint AS prev_cents,
        COUNT(*) FILTER (WHERE p.paid_at >= b.prev_lo AND p.paid_at < b.cur_lo)::int AS prev_n
      FROM billing_payments_v2 p CROSS JOIN b WHERE ${CHARGE} AND p.paid_at >= b.prev_lo AND p.paid_at < b.cur_hi
      GROUP BY 1 ORDER BY 1`, [tz, at])).rows;
    return { byCurrency: rows.map(r => ({ currency: r.currency, current: { grossCents: n(r.cur_cents), payments: n(r.cur_n) }, previous: { grossCents: n(r.prev_cents), payments: n(r.prev_n) } })) };
  }, "Whop payment totals are unavailable.");

  const needsReview = await section(async () => {
    await need("billing_payments_v2");
    const rows = (await query(`WITH ${BOUNDS} SELECT p.whop_payment_id AS id, p.amount_cents, lower(p.currency) AS currency, p.paid_at, p.review_reason, u.name, u.email,
        count(*) OVER ()::int AS total
      FROM billing_payments_v2 p CROSS JOIN b LEFT JOIN users u ON u.id = p.user_id
      WHERE p.status = 'needs_review' AND COALESCE(p.review_reason,'') NOT LIKE '${TOMBSTONE}'
        AND p.paid_at >= (b.month_local AT TIME ZONE $1) AND p.paid_at < ((b.month_local + INTERVAL '1 month') AT TIME ZONE $1)
      ORDER BY p.paid_at DESC, p.whop_payment_id LIMIT 5`, [tz, at])).rows;
    const total = rows[0]?.total ?? (await query(`WITH ${BOUNDS} SELECT count(*)::int AS total FROM billing_payments_v2 p CROSS JOIN b WHERE p.status='needs_review' AND COALESCE(p.review_reason,'') NOT LIKE '${TOMBSTONE}'
      AND p.paid_at >= (b.month_local AT TIME ZONE $1) AND p.paid_at < ((b.month_local + INTERVAL '1 month') AT TIME ZONE $1)`, [tz, at])).rows[0].total;
    return { total: n(total), items: rows.map(r => ({ id: r.id, amountCents: n(r.amount_cents), currency: r.currency, paidAt: r.paid_at, reason: r.review_reason, name: r.name, email: r.email })) };
  }, "Payment review status is unavailable.");

  const overdueTasks = await section(async () => {
    await need("crm_tasks"); await need("crm_contacts");
    const rows = (await query(`SELECT t.id, t.title, t.priority, t.due_at, c.id AS contact_id, c.first_name, c.last_name, c.email, count(*) OVER ()::int AS total
      FROM crm_tasks t JOIN crm_contacts c ON c.id = t.contact_id
      WHERE t.status = 'open' AND t.due_at IS NOT NULL AND (t.due_at AT TIME ZONE 'UTC') < $1::timestamptz
        AND c.archived_at IS NULL AND c.do_not_contact = false
      ORDER BY t.due_at ASC, t.id LIMIT 5`, [at])).rows;
    const total = rows[0]?.total ?? 0;
    return { total: n(total), items: rows.map(r => ({ id: r.id, title: r.title, priority: r.priority, dueAt: r.due_at, contactId: r.contact_id, contact: [r.first_name, r.last_name].filter(Boolean).join(" ") || r.email || "Unnamed contact" })) };
  }, "CRM task status is unavailable.");

  return {
    tz, generatedAt: at, windows,
    scorecard: { signups, revenue },
    // No activation event is proven in the data (nothing records a first successful use), so none is reported.
    activation: { available: false, reason: "No proven activation event is recorded, so none is shown." },
    attention: { needsReview, overdueTasks },
  };
}
