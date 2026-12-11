/**
 * Deletion review page: the real read-only module on PGlite (real schema + startup-SQL tables, fictional rows) behind a sandboxed browser.
 *   npx vite --port 5197 --host 127.0.0.1 &
 *   PLAYWRIGHT_PATH=$(npm root -g)/playwright npx tsx tests/browser/deletionReviewCapture.mts <outDir>
 * Only /api/admin/deletion-review* reaches the in-process express app; everything else is stubbed; external hosts are aborted.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import express from "express";
import * as schema from "../../shared/schema";
import { registerDeletionReviewRoutes } from "../../server/deletionReview/deletionReview";
import { BILLING_V2_MIGRATION_SQL } from "../../server/billing/schema";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const OUT = process.argv[2] || "."; const CLIENT = "http://127.0.0.1:5197";

const { PGlite } = await import("@electric-sql/pglite"); const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
const db = new PGlite(); for (const s of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema as any))) await db.exec(s);
await db.exec(`CREATE TABLE community_posts (id SERIAL PRIMARY KEY, user_id VARCHAR NOT NULL, channel TEXT NOT NULL, content TEXT NOT NULL, parent_id INTEGER REFERENCES community_posts(id) ON DELETE CASCADE, is_pinned BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMP DEFAULT NOW())`);
await db.exec(BILLING_V2_MIGRATION_SQL);
const x = (t: string, v: any[] = []) => db.query(t, v);
for (const [id, name, plan] of [["u-free", "Ava Fictional", "free"], ["u-paid", "Ben Example", "pro"], ["u-other", "Cleo Sample", "free"]]) await x(`INSERT INTO users(id,email,password,name,role,plan) VALUES ($1,$2,'x',$3,'client',$4)`, [id, `${id}@example.invalid`, name, plan]);
await x(`INSERT INTO notifications(client_id,message) VALUES ('u-free','a'),('u-free','b'),('u-paid','c')`);
await x(`INSERT INTO user_activity_events(user_id,event_type) VALUES ('u-free','page_view'),('u-free','feature_used'),('u-free','page_view'),('u-paid','page_view')`);
await x(`INSERT INTO credit_transactions(user_id,amount,type) VALUES ('u-free',-2,'x'),('u-free',5,'bonus'),('u-paid',-10,'y'),('u-paid',-4,'y'),('u-paid',500,'grant')`);
await x(`INSERT INTO credit_balances(user_id) VALUES ('u-free'),('u-paid')`);
await x(`INSERT INTO referral_codes(user_id,code) VALUES ('u-free','CODE-F1')`);
await x(`INSERT INTO referral_clicks(code) VALUES ('CODE-F1'),('CODE-F1'),('OTHER')`);
await x(`INSERT INTO referral_conversions(referrer_id,referred_user_id,credit_awarded) VALUES ('u-free','u-other',true),('u-other','u-free',true)`);
await x(`INSERT INTO user_feedback(user_id) VALUES ('u-free')`);
await x(`INSERT INTO deletion_surveys(user_id,user_name,user_email,reason,duration,rating,favorite_feature,would_return) VALUES ('u-free','Ava Fictional','u-free@example.invalid','r','d','5','f','yes')`);
await x(`INSERT INTO community_posts(id,user_id,channel,content,parent_id) VALUES (1,'u-free','g','root',NULL),(2,'u-other','g','reply',1),(3,'u-other','g','reply 2',1),(4,'u-free','g','own reply',1)`);
await x(`INSERT INTO billing_checkouts_v2(id,user_id,whop_plan_id,offer_snapshot,snapshot_hash) VALUES ('00000000-0000-0000-0000-0000000000c1','u-paid','plan_x','{}','h')`);
await x(`INSERT INTO billing_payments_v2(whop_payment_id,checkout_id,user_id,amount_cents,currency,offer_snapshot,snapshot_hash,paid_at,status) VALUES ('pay_f1','00000000-0000-0000-0000-0000000000c1','u-paid',1000,'usd','{}','h',now(),'fulfilled')`);
await x(`INSERT INTO billing_entitlements_v2(user_id,whop_payment_id,plan_id,term_months,monthly_allowance,offer_snapshot,starts_at,ends_at,status) VALUES ('u-paid','pay_f1','pro',1,500,'{}',now(),now() + interval '30 days','active')`);
const tables = async () => { const names = (await x(`SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1`)).rows.map((r: any) => r.table_name); const o: any = {}; for (const n of names) o[n] = (await x(`SELECT count(*)::int AS n FROM "${n}"`)).rows[0].n; return JSON.stringify(o); };
const before = await tables();

const app = express(); app.use(express.json()); app.use((req: any, _r, n) => { req.user = { id: "a1", role: "admin" }; n(); });
registerDeletionReviewRoutes(app, { query: async (t, v) => { const r = await db.query(t, v || []); return { rows: r.rows as any[] }; }, requireAdmin: (_q: any, _s: any, n: any) => n() });
const server = app.listen(0); const API = `http://127.0.0.1:${(server.address() as any).port}`;

const browser = await chromium.launch(); let blocked = 0, writes = 0;
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 }, deviceScaleFactor: 2, timezoneId: "UTC" });
await ctx.route("**/*", r => { const h = new URL(r.request().url()).hostname; if (h === "127.0.0.1" || h === "localhost") return r.fallback(); blocked++; return r.abort(); });
await ctx.route("**/api/**", async r => {
  const u = new URL(r.request().url()); if (r.request().method() !== "GET") writes++;
  if (u.pathname === "/api/auth/me") return r.fulfill({ json: { id: "a1", role: "admin", name: "Fictional Admin", email: "admin@example.test", surveyCompleted: true, planConfirmed: true } });
  if (u.pathname.startsWith("/api/admin/deletion-review")) { const res = await fetch(API + u.pathname + u.search); return r.fulfill({ status: res.status, contentType: "application/json", body: await res.text() }); }
  return r.fulfill({ json: [] });
});
await ctx.addInitScript("window.__name = (f) => f;");
const page = await ctx.newPage(); await page.goto(CLIENT + "/admin/deletion-review");
await page.getByRole("button", { name: "Decline" }).click({ timeout: 4000 }).catch(() => {});
await page.getByTestId("proposal-banner").waitFor({ timeout: 60000 });
const settle = () => page.waitForTimeout(1000);
await page.getByTestId("pick-u-free").waitFor(); await settle();
await page.screenshot({ path: `${OUT}/f-0-picker.png` });

await page.getByTestId("pick-u-free").click(); await page.getByTestId("free-gate").waitFor(); await settle();
assert.equal(await page.getByTestId("paid-gate").count(), 0);
await page.screenshot({ path: `${OUT}/f-1-free-account-review.png`, fullPage: true });
const dis = page.getByTestId("btn-confirm-deletion-disabled"); assert.equal(await dis.isDisabled(), true);

await page.getByTestId("pick-u-paid").click(); await page.getByTestId("paid-gate").waitFor(); await settle();
await page.screenshot({ path: `${OUT}/f-2-paid-account-review.png`, fullPage: true });
assert.equal(await page.getByTestId("btn-confirm-deletion-disabled").isDisabled(), true);

const after = await tables(); assert.equal(after, before, "no table changed");
const out = { freeShowsFreeGate: true, paidShowsGate: true, confirmDisabledOnBoth: true, nonGetRequestsFromPage: writes, tablesUnchanged: after === before, externalBlocked: blocked };
assert.equal(writes, 0); console.log(JSON.stringify(out, null, 1));
await browser.close(); server.close(); await db.close();
