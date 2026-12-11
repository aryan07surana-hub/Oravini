import type { Express, Request, Response } from "express";

/**
 * READ-ONLY account-deletion review. For one account it counts, per data area, what a deletion WOULD touch and shows the
 * retention choice currently PROPOSED for that area. It never deletes, updates or inserts anything, and there is no
 * delete route here: the only statements this module can send are SELECTs (enforced by `select()` below and by a test).
 *
 * Every retention choice is a proposal for review, not a settled policy; areas the proposal does not cover are
 * marked decision_needed. Paid accounts are reported as gated.
 */
type Query = (text: string, values?: any[]) => Promise<{ rows: any[] }>;
type Deps = { query: Query; requireAdmin: any };

export type Action = "remove" | "retain" | "retain_if_anonymized" | "keep_replies_tombstone_post" | "decision_needed";
export type Count = { label: string; count: number | null }; // null = table not present in this database (unavailable, not zero)
export type Area = { key: string; label: string; counts: Count[]; total: number; unavailable: boolean; proposal: { action: Action; text: string }; note?: string };

const UUIDISH = /^[A-Za-z0-9_-]{1,64}$/;

// The single choke point: anything that is not a SELECT is refused before it reaches the database.
const guard = (query: Query): Query => async (text, values) => {
  if (!/^\s*select\b/i.test(text)) throw new Error("deletion review is read-only: only SELECT is allowed");
  return query(text, values);
};

/** Tables created by startup SQL (not in the drizzle schema) may be absent in a given database. */
async function tableExists(q: Query, name: string): Promise<boolean> {
  return (await q(`SELECT to_regclass($1) IS NOT NULL AS ok`, [`public.${name}`])).rows[0]?.ok === true;
}
async function countOf(q: Query, table: string, where: string, values: any[], label: string): Promise<Count> {
  if (!(await tableExists(q, table))) return { label, count: null };
  return { label, count: (await q(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`, values)).rows[0].n };
}
const sum = (counts: Count[]) => counts.reduce((n, c) => n + (c.count ?? 0), 0);
const area = (key: string, label: string, counts: Count[], proposal: Area["proposal"], note?: string): Area =>
  ({ key, label, counts, total: sum(counts), unavailable: counts.some(c => c.count === null), proposal, note });

export async function buildDeletionReview(rawQuery: Query, userId: string) {
  const q = guard(rawQuery);
  const u = (await q(`SELECT id, name, email, plan, created_at FROM users WHERE id = $1`, [userId])).rows[0];
  if (!u) return null;
  const id = [userId];

  const personalTables: [string, string, string][] = [
    ["content_posts", "client_id", "Content posts"], ["income_goals", "client_id", "Income goals"], ["call_bookings", "client_id", "Call bookings"],
    ["dm_leads", "client_id", "DM leads"], ["dm_quick_replies", "client_id", "DM quick replies"], ["instagram_profile_reports", "client_id", "Instagram reports"],
    ["niche_analyses", "client_id", "Niche analyses"], ["competitor_analyses", "client_id", "Competitor analyses"], ["notifications", "client_id", "Notifications"],
    ["tasks", "client_id", "Tasks"], ["call_feedback", "client_id", "Call feedback"], ["progress", "client_id", "Progress"],
  ];
  const personal: Count[] = [];
  for (const [t, c, label] of personalTables) personal.push(await countOf(q, t, `${c} = $1`, id, label));
  personal.push(await countOf(q, "documents", "client_id = $1 OR uploaded_by = $1", id, "Documents"));
  personal.push(await countOf(q, "messages", "sender_id = $1 OR receiver_id = $1", id, "Messages"));

  const codeRow = (await q(`SELECT code FROM referral_codes WHERE user_id = $1`, id)).rows[0];
  const clicks: Count = codeRow ? await countOf(q, "referral_clicks", "code = $1", [codeRow.code], "Clicks on their referral link") : { label: "Clicks on their referral link", count: 0 };

  const billingTables: [string, string][] = [["billing_accounts_v2", "Billing accounts"], ["billing_checkouts_v2", "Checkouts"], ["billing_payments_v2", "Payments"], ["billing_entitlements_v2", "Entitlements"], ["billing_period_grants_v2", "Period grants"], ["oravini_free_grants_v2", "Free grants"]];
  const billing: Count[] = [];
  for (const [t, label] of billingTables) billing.push(await countOf(q, t, "user_id = $1", id, label));

  const ownPosts = await countOf(q, "community_posts", "user_id = $1 AND parent_id IS NULL", id, "Their posts");
  const ownReplies = await countOf(q, "community_posts", "user_id = $1 AND parent_id IS NOT NULL", id, "Their replies");
  const othersReplies: Count = (await tableExists(q, "community_posts"))
    ? { label: "Other members' replies under their posts", count: (await q(`SELECT count(*)::int AS n FROM community_posts r JOIN community_posts p ON p.id = r.parent_id WHERE p.user_id = $1 AND r.user_id <> $1`, id)).rows[0].n }
    : { label: "Other members' replies under their posts", count: null };

  const areas: Area[] = [
    area("profile_login", "Profile and login", [{ label: "Account row (login, name, email, plan)", count: 1 }], { action: "remove", text: "Proposal: remove the login and profile." }),
    area("personal_records", "Personal app records", personal, { action: "remove", text: "Proposal: remove the person's own app records (what the current delete does today)." }),
    area("analytics_events", "Analytics events", [await countOf(q, "user_activity_events", "user_id = $1", id, "Activity events")], { action: "decision_needed", text: "Not covered by the proposal. Choices: remove, or keep anonymised so historic totals do not shrink." }),
    area("credits_ledger", "Credits", [await countOf(q, "credit_transactions", "user_id = $1", id, "Ledger entries"), await countOf(q, "credit_balances", "user_id = $1", id, "Balance rows"),
      await countOf(q, "referral_conversions", "referred_user_id = $1 AND credit_awarded = true", id, "Credits other members earned from this account (referrals)")],
      { action: "decision_needed", text: "Proposal keeps credits that OTHER members earned. This account's own ledger needs finance sign-off (credits are tied to payments)." }),
    area("community", "Community content", [ownPosts, ownReplies, othersReplies], { action: "keep_replies_tombstone_post", text: "Proposal: keep other members' replies. Their replies hang under this account's posts and are deleted together with a post, so a post that has replies would be kept as \"deleted user\" instead of removed." }),
    area("exit_survey", "Exit survey", [await countOf(q, "deletion_surveys", "user_id = $1", id, "Exit survey answers (store name and email)")], { action: "retain_if_anonymized", text: "Proposal: keep only if name and email are stripped first." }),
    area("referrals", "Referrals", [clicks, await countOf(q, "referral_conversions", "referrer_id = $1", id, "Conversions as the referrer"), await countOf(q, "referral_conversions", "referred_user_id = $1", id, "Conversions as the referred user")], { action: "decision_needed", text: "Not covered by the proposal. Deleting the account also removes the other party's conversion record unless it is kept with a placeholder user." }),
    area("feedback", "Feedback", [await countOf(q, "user_feedback", "user_id = $1", id, "Feedback submissions")], { action: "decision_needed", text: "Not covered by the proposal. Choices: remove, or keep the scores anonymised." }),
    area("billing", "Billing and refunds", billing, { action: "retain", text: "Proposal: retain billing and refund records." },
      "Billing tables reference the account without cascade, so a delete cannot proceed until a retention design exists (see the deletion map)."),
  ];

  const reasons: string[] = [];
  if (u.plan && u.plan !== "free") reasons.push(`Plan is ${u.plan}.`);
  const ent = (await tableExists(q, "billing_entitlements_v2")) ? (await q(`SELECT count(*)::int AS n FROM billing_entitlements_v2 WHERE user_id = $1 AND status = 'active'`, id)).rows[0].n : 0;
  if (ent > 0) reasons.push("Has an active paid entitlement.");
  const pays = (await tableExists(q, "billing_payments_v2")) ? (await q(`SELECT count(*)::int AS n FROM billing_payments_v2 WHERE user_id = $1`, id)).rows[0].n : 0;
  if (pays > 0) reasons.push(`Has ${pays} payment record${pays === 1 ? "" : "s"}.`);

  return {
    status: "proposal" as const,
    deletionEnabled: false as const,
    account: { id: u.id, name: u.name, email: u.email, plan: u.plan, createdAt: u.created_at },
    gate: { paid: reasons.length > 0, reasons },
    areas,
    generatedAt: new Date().toISOString(),
  };
}

export function registerDeletionReviewRoutes(app: Express, deps: Deps) {
  const q = guard(deps.query);
  // Account picker: id, name, email, plan only.
  app.get("/api/admin/deletion-review/accounts", deps.requireAdmin, async (req: Request, res: Response) => {
    try {
      const term = String(req.query.q || "").trim().toLowerCase().slice(0, 100);
      const r = await q(`SELECT id, name, email, plan FROM users WHERE role <> 'admin' AND ($1 = '' OR lower(email) LIKE '%' || $1 || '%' OR lower(name) LIKE '%' || $1 || '%') ORDER BY created_at DESC NULLS LAST LIMIT 20`, [term]);
      res.json(r.rows);
    } catch (e: any) { console.error("[deletion-review] accounts failed:", e?.message); res.status(500).json({ message: "Could not load accounts." }); }
  });
  app.get("/api/admin/deletion-review/:userId", deps.requireAdmin, async (req: Request, res: Response) => {
    const userId = String(req.params.userId || "");
    if (!UUIDISH.test(userId)) return res.status(400).json({ message: "Invalid account id." });
    try {
      const review = await buildDeletionReview(deps.query, userId);
      if (!review) return res.status(404).json({ message: "Account not found." });
      res.json(review);
    } catch (e: any) { console.error("[deletion-review] failed:", e?.message); res.status(500).json({ message: "Could not build the deletion review." }); }
  });
}
