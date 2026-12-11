/** Run: npx tsx --test tests/deletionReview.test.ts. PGlite with the real shared/schema + the startup-SQL tables; fictional rows; no network. */
import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import * as schema from "../shared/schema";
import { registerDeletionReviewRoutes } from "../server/deletionReview/deletionReview";
import { BILLING_V2_MIGRATION_SQL } from "../server/billing/schema";

async function setup(opts: { billing?: boolean } = { billing: true }) {
  const { PGlite } = await import("@electric-sql/pglite");
  const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
  const db = new PGlite();
  for (const s of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema as any))) await db.exec(s);
  await db.exec(`CREATE TABLE community_posts (id SERIAL PRIMARY KEY, user_id VARCHAR NOT NULL, channel TEXT NOT NULL, content TEXT NOT NULL, parent_id INTEGER REFERENCES community_posts(id) ON DELETE CASCADE, is_pinned BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMP DEFAULT NOW())`);
  if (opts.billing !== false) await db.exec(BILLING_V2_MIGRATION_SQL);
  const log: string[] = [];
  const query = async (t: string, v?: any[]) => { log.push(t); const r = await db.query(t, v || []); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
  const raw = async (t: string, v?: any[]) => (await db.query(t, v || [])).rows as any[];
  const requireAdmin = (req: any, res: any, next: any) => (req.user?.role === "admin" ? next() : res.status(403).json({ message: "Forbidden" }));
  const app = express(); app.use(express.json());
  app.use((req: any, _r, n) => { const u = req.get("x-user"); req.user = u ? { id: u, role: req.get("x-role") || "client" } : undefined; n(); });
  registerDeletionReviewRoutes(app, { query, requireAdmin });
  const server = app.listen(0); const port = (server.address() as any).port;
  const admin = { "x-user": "a1", "x-role": "admin" };
  const call = async (path: string, h: any = admin, method = "GET") => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: h }); return { status: r.status, json: await r.json().catch(() => ({})) as any }; };
  return { raw, call, log, close: () => { server.close(); return db.close(); } };
}

const ins = (t: any, sql: string, v: any[] = []) => t.raw(sql, v);
async function seed(t: any) {
  for (const [id, plan] of [["free1", "free"], ["paid1", "pro"], ["other1", "free"]] as const) await ins(t, `INSERT INTO users(id,email,password,name,role,plan) VALUES ($1,$2,'x',$3,'client',$4)`, [id, `${id}@example.invalid`, `Fictional ${id}`, plan]);
  // free1: personal records, activity, credits, referrals, feedback, exit survey, community
  await ins(t, `INSERT INTO notifications(client_id,message) VALUES ('free1','a'),('free1','b'),('other1','c')`);
  await ins(t, `INSERT INTO user_activity_events(user_id,event_type) VALUES ('free1','page_view'),('free1','feature_used'),('free1','page_view'),('other1','page_view')`);
  await ins(t, `INSERT INTO credit_transactions(user_id,amount,type) VALUES ('free1',-2,'x'),('free1',5,'bonus'),('other1',1,'y')`);
  await ins(t, `INSERT INTO credit_balances(user_id) VALUES ('free1')`);
  await ins(t, `INSERT INTO referral_codes(user_id,code) VALUES ('free1','CODE-F1')`);
  await ins(t, `INSERT INTO referral_clicks(code) VALUES ('CODE-F1'),('CODE-F1'),('OTHER')`);
  await ins(t, `INSERT INTO referral_conversions(referrer_id,referred_user_id,credit_awarded) VALUES ('free1','other1',true),('other1','free1',true),('other1','free1',false)`);
  await ins(t, `INSERT INTO user_feedback(user_id) VALUES ('free1')`);
  await ins(t, `INSERT INTO deletion_surveys(user_id,user_name,user_email,reason,duration,rating,favorite_feature,would_return) VALUES ('free1','Fictional free1','free1@example.invalid','r','d','5','f','yes')`);
  await ins(t, `INSERT INTO community_posts(id,user_id,channel,content,parent_id) VALUES (1,'free1','g','root',NULL),(2,'other1','g','reply to free1',1),(3,'other1','g','another reply',1),(4,'free1','g','own reply',1),(5,'other1','g','other root',NULL)`);
  // paid1: plan pro, active entitlement and a payment
}
async function allCounts(t: any) {
  const tabs = (await t.raw(`SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1`)).map((r: any) => r.table_name);
  const out: Record<string, number> = {}; for (const n of tabs) out[n] = (await t.raw(`SELECT count(*)::int AS n FROM "${n}"`))[0].n; return out;
}
const count = (review: any, area: string, label: string) => review.areas.find((a: any) => a.key === area).counts.find((c: any) => c.label.startsWith(label)).count;

test("per-area counts are correct for a seeded free account (other accounts' rows are not counted)", async () => {
  const t = await setup(); await seed(t);
  const r = (await t.call("/api/admin/deletion-review/free1")).json;
  assert.equal(r.status, "proposal"); assert.equal(r.deletionEnabled, false);
  assert.equal(r.account.plan, "free"); assert.equal(r.gate.paid, false);
  assert.equal(count(r, "personal_records", "Notifications"), 2);
  assert.equal(count(r, "analytics_events", "Activity events"), 3);
  assert.equal(count(r, "credits_ledger", "Ledger entries"), 2);
  assert.equal(count(r, "credits_ledger", "Balance rows"), 1);
  assert.equal(count(r, "credits_ledger", "Credits other members earned"), 1, "only conversions where this account was the referred user and a credit was awarded");
  assert.equal(count(r, "community", "Their posts"), 1); assert.equal(count(r, "community", "Their replies"), 1);
  assert.equal(count(r, "community", "Other members' replies"), 2);
  assert.equal(count(r, "exit_survey", "Exit survey"), 1);
  assert.equal(count(r, "referrals", "Clicks"), 2, "clicks are matched through this account's own code only");
  assert.equal(count(r, "referrals", "Conversions as the referrer"), 1); assert.equal(count(r, "referrals", "Conversions as the referred"), 2);
  assert.equal(count(r, "feedback", "Feedback"), 1);
  assert.equal(count(r, "billing", "Payments"), 0);
  assert.equal(r.areas.find((a: any) => a.key === "profile_login").total, 1);
  const total = r.areas.find((a: any) => a.key === "personal_records").total; assert.equal(total, 2);
  await t.close();
});

test("retention choices are labelled as proposals and unresolved areas say decision_needed", async () => {
  const t = await setup(); await seed(t);
  const r = (await t.call("/api/admin/deletion-review/free1")).json; const act = (k: string) => r.areas.find((a: any) => a.key === k).proposal.action;
  assert.equal(act("profile_login"), "remove"); assert.equal(act("personal_records"), "remove"); assert.equal(act("billing"), "retain");
  assert.equal(act("exit_survey"), "retain_if_anonymized"); assert.equal(act("community"), "keep_replies_tombstone_post");
  for (const k of ["analytics_events", "credits_ledger", "referrals", "feedback"]) assert.equal(act(k), "decision_needed");
  assert.equal(r.status, "proposal");
  await t.close();
});

test("a paid account is marked gated, with reasons", async () => {
  const t = await setup(); await seed(t);
  await ins(t, `INSERT INTO billing_checkouts_v2(id,user_id,whop_plan_id,offer_snapshot,snapshot_hash) VALUES ('00000000-0000-0000-0000-0000000000c1','paid1','plan_x','{}','h')`);
  await ins(t, `INSERT INTO billing_payments_v2(whop_payment_id,checkout_id,user_id,amount_cents,currency,offer_snapshot,snapshot_hash,paid_at,status) VALUES ('pay_f1','00000000-0000-0000-0000-0000000000c1','paid1',1000,'usd','{}','h',now(),'fulfilled')`);
  await ins(t, `INSERT INTO billing_entitlements_v2(user_id,whop_payment_id,plan_id,term_months,monthly_allowance,offer_snapshot,starts_at,ends_at,status) VALUES ('paid1','pay_f1','pro',1,500,'{}',now(),now() + interval '30 days','active')`);
  const r = (await t.call("/api/admin/deletion-review/paid1")).json;
  assert.equal(r.gate.paid, true); assert.ok(r.gate.reasons.some((x: string) => /Plan is pro/.test(x))); assert.ok(r.gate.reasons.some((x: string) => /payment record/.test(x))); assert.ok(r.gate.reasons.some((x: string) => /active paid entitlement/.test(x)));
  assert.equal(count(r, "billing", "Payments"), 1); assert.equal(count(r, "billing", "Entitlements"), 1); assert.equal(r.deletionEnabled, false);
  await t.close();
});

test("zero writes: every statement is a SELECT and no table's row count changes", async () => {
  const t = await setup(); await seed(t);
  const before = await allCounts(t);
  await t.call("/api/admin/deletion-review/free1"); await t.call("/api/admin/deletion-review/paid1"); await t.call("/api/admin/deletion-review/accounts?q=fict"); await t.call("/api/admin/deletion-review/nope");
  assert.deepEqual(await allCounts(t), before);
  assert.ok(t.log.length > 10); assert.ok(t.log.every(s => /^\s*select\b/i.test(s)), "only SELECT statements were sent: " + t.log.filter(s => !/^\s*select\b/i.test(s)).join(" | "));
  await t.close();
});

test("there is no delete / write route on the review path", async () => {
  const t = await setup(); await seed(t);
  for (const m of ["DELETE", "POST", "PUT", "PATCH"]) for (const p of ["/api/admin/deletion-review/free1", "/api/admin/deletion-review/free1/confirm", "/api/admin/deletion-review"]) assert.equal((await t.call(p, { "x-user": "a1", "x-role": "admin" }, m)).status, 404, `${m} ${p}`);
  assert.equal((await allCounts(t)).users, 3);
  await t.close();
});

test("requireAdmin is enforced on both endpoints", async () => {
  const t = await setup(); await seed(t);
  for (const h of [{}, { "x-user": "free1" }]) { assert.equal((await t.call("/api/admin/deletion-review/free1", h)).status, 403); assert.equal((await t.call("/api/admin/deletion-review/accounts", h)).status, 403); }
  assert.equal((await t.call("/api/admin/deletion-review/nope")).status, 404);
  assert.equal((await t.call("/api/admin/deletion-review/bad%20id!")).status, 400);
  await t.close();
});

test("tables created at startup may be absent: reported as not available, never as zero", async () => {
  const t = await setup({ billing: false }); await seed(t);
  const r = (await t.call("/api/admin/deletion-review/free1")).json;
  assert.equal(count(r, "billing", "Payments"), null); assert.equal(r.areas.find((a: any) => a.key === "billing").unavailable, true);
  assert.equal(r.gate.paid, false);
  await t.close();
});

test("account picker returns id, name, email, plan only, and never admins", async () => {
  const t = await setup(); await seed(t);
  await ins(t, `INSERT INTO users(id,email,password,name,role) VALUES ('adm','adm@example.invalid','secret','Fictional Admin','admin')`);
  const rows = (await t.call("/api/admin/deletion-review/accounts?q=fictional")).json;
  assert.deepEqual(rows.map((r: any) => r.id).sort(), ["free1", "other1", "paid1"]);
  assert.deepEqual(Object.keys(rows[0]).sort(), ["email", "id", "name", "plan"]);
  await t.close();
});
