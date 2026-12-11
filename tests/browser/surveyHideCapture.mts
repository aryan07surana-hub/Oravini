/**
 * B4: Survey Responses hide, page scope, Clear All confirmation, signup stat card, durability after reload.
 * Real server module on PGlite (real schema, fictional rows) behind a sandboxed browser.
 *   npx vite --port 5196 --host 127.0.0.1 &
 *   PLAYWRIGHT_PATH=$(npm root -g)/playwright npx tsx tests/browser/surveyHideCapture.mts <outDir>
 * /api/admin/onboarding-surveys* goes to the in-process express app. /api/admin/lead-calendar is an HONEST stub built from the
 * same users table with the real response contract (the old harness answered it with [], which rendered "undefined").
 * Everything else is stubbed; external hosts are aborted.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import express from "express";
import * as schema from "../../shared/schema";
import { registerSurveyHideRoutes } from "../../server/surveyHide/surveyHide";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const OUT = process.argv[2] || "."; const CLIENT = "http://127.0.0.1:5196";

const { PGlite } = await import("@electric-sql/pglite"); const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
const db = new PGlite(); for (const s of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema as any))) await db.exec(s);
const query = async (t: string, v?: any[]) => { const r = await db.query(t, v || []); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
const people = [["Ava Fictional", "free", "Fitness", "1,000 – 10,000", "2026-12-02T09:00:00Z"], ["Ben Example", "starter", "Beauty", "10,000 – 50,000", "2026-12-02T15:00:00Z"], ["Cleo Sample", "growth", "Finance", "1,000 – 10,000", "2026-12-04T11:00:00Z"],
  ["Dev Placeholder", "free", "Travel", "Under 1,000", "2026-12-07T08:00:00Z"], ["Eli Mock", "pro", "Food", "10,000 – 50,000", "2026-12-07T18:00:00Z"], ["Fay Demo", "free", "Fitness", "1,000 – 10,000", "2026-12-09T12:00:00Z"]];
for (const [i, [name, plan, field, fol, at]] of people.entries()) {
  await query(`INSERT INTO users(id,email,password,name,role,plan,survey_completed,created_at) VALUES ($1,$2,'x',$3,'client',$4,true,$5)`, [`u${i + 1}`, `user${i + 1}@example.invalid`, name, plan, at]);
  await query(`INSERT INTO onboarding_surveys(user_id,field,follower_count,completed_at,answers) VALUES ($1,$2,$3,$4,'{}')`, [`u${i + 1}`, field, fol, at]);
}
// same SQL as storage.getAllOnboardingSurveys (the shared list the Lead Heat Map reads)
const loadAll = async () => (await query(`SELECT os.*, u.name AS user_name, u.email AS user_email, u.plan AS user_plan FROM onboarding_surveys os JOIN users u ON u.id = os.user_id ORDER BY os.completed_at DESC`)).rows;
const app = express(); app.use(express.json()); app.use((req: any, _r, n) => { req.user = { id: "a1", role: "admin" }; n(); });
registerSurveyHideRoutes(app, { query, requireAdmin: (_q: any, _s: any, n: any) => n(), loadAll });
const server = app.listen(0); const API = `http://127.0.0.1:${(server.address() as any).port}`;

const calendarStub = async (month: string) => {
  const us = (await query(`SELECT id, created_at, survey_completed FROM users WHERE to_char(created_at,'YYYY-MM') = $1`, [month])).rows;
  const days: Record<string, any> = {};
  for (const u of us) { const k = new Date(u.created_at).toISOString().slice(0, 10); const d = (days[k] ||= { signups: 0, surveys: 0, hot: 0, leads: [] }); d.signups++; if (u.survey_completed) d.surveys++; }
  return { month, tz: "UTC", total: us.length, days };
};

const browser = await chromium.launch(); let blocked = 0; const hidePosts: string[] = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2, timezoneId: "UTC" });
await ctx.route("**/*", r => { const h = new URL(r.request().url()).hostname; if (h === "127.0.0.1" || h === "localhost") return r.fallback(); blocked++; return r.abort(); });
await ctx.route("**/api/**", async r => {
  const u = new URL(r.request().url());
  if (u.pathname === "/api/auth/me") return r.fulfill({ json: { id: "a1", role: "admin", name: "Fictional Admin", email: "admin@example.test", surveyCompleted: true, planConfirmed: true } });
  if (u.pathname === "/api/admin/lead-calendar") return r.fulfill({ json: await calendarStub(u.searchParams.get("month") || "2026-12") });
  if (u.pathname.startsWith("/api/admin/onboarding-surveys")) {
    if (r.request().method() === "POST" && u.pathname.endsWith("/hide")) hidePosts.push(r.request().postData() || "");
    const res = await fetch(API + u.pathname, { method: r.request().method(), headers: { "content-type": "application/json" }, body: r.request().postData() || undefined });
    return r.fulfill({ status: res.status, contentType: "application/json", body: await res.text() });
  }
  return r.fulfill({ json: [] });
});
await ctx.addInitScript("window.__name = (f) => f;");
const page = await ctx.newPage(); await page.goto(CLIENT + "/admin/responses");
await page.getByRole("button", { name: "Decline" }).click({ timeout: 4000 }).catch(() => {});
await page.locator('[data-testid="hide-note"]').waitFor({ timeout: 60000 });
const rows = () => page.locator('[data-testid^="btn-hide-"]').count();
const settle = async () => { await page.waitForTimeout(900); };
const tile = () => page.getByText("New signups", { exact: true }).first().locator("xpath=../..");
const statText = async () => (await tile().innerText()).replace(/\s+/g, " ");
const statShot = async (name: string) => { await tile().scrollIntoViewIfNeeded(); await settle(); await page.screenshot({ path: `${OUT}/${name}` }); };
const out: any = { initialRows: await rows() }; assert.equal(out.initialRows, 6);

// item 3: stat card, populated
await page.getByText("New signups", { exact: true }).first().waitFor();
out.statPopulated = await statText(); assert.ok(!/undefined/.test(out.statPopulated), out.statPopulated); assert.match(out.statPopulated, /New signups\s*6/);
await statShot("b4-3a-signup-stats-populated.png");
await page.evaluate(() => window.scrollTo(0, 0)); await settle();

// item 2: Clear All needs confirmation
await page.getByTestId("btn-clear-all").click(); await page.getByTestId("clear-all-confirm").waitFor();
out.confirmText = (await page.getByTestId("clear-all-confirm").innerText()).replace(/\s+/g, " ");
assert.match(out.confirmText, /Hide all 6 responses/); assert.match(out.confirmText, /Nothing is deleted/); assert.match(out.confirmText, /Undo/);
await settle(); out.postsAfterFirstClick = hidePosts.length; assert.equal(hidePosts.length, 0); assert.equal(await rows(), 6);
await page.screenshot({ path: `${OUT}/b4-2a-clear-all-confirm.png` });
await page.getByTestId("btn-cancel-clear-all").click(); await settle();
out.postsAfterCancel = hidePosts.length; assert.equal(hidePosts.length, 0); assert.equal(await rows(), 6);
assert.equal(await page.getByTestId("clear-all-confirm").count(), 0);

// single-row hide stays one click
await page.locator('[data-testid="btn-hide-u6"]').click(); await page.getByText("Hidden 1 response").waitFor(); await settle();
out.postsAfterSingle = hidePosts.length; assert.equal(hidePosts.length, 1); assert.equal(await rows(), 5);
await page.getByTestId("btn-undo-hide").click(); await page.getByText("Restored").waitFor(); await settle(); assert.equal(await rows(), 6);

// confirmed Clear All
await page.getByTestId("btn-clear-all").click(); await page.getByTestId("btn-confirm-clear-all").click();
await page.getByText(/^Hidden \d+ responses?$/).waitFor(); await settle();
out.postsAfterConfirm = hidePosts.length; assert.equal(hidePosts.length, 2); assert.equal(await rows(), 0);
await page.screenshot({ path: `${OUT}/b4-2b-after-confirm-undo-toast.png` });

// item 3: stat card, all hidden (signups are independent of hiding)
out.statAllHidden = await statText(); assert.ok(!/undefined/.test(out.statAllHidden)); assert.match(out.statAllHidden, /New signups\s*6/);
await statShot("b4-3b-signup-stats-all-hidden.png");

// item 1: page scope, shared list still has everything
const shared = await (await fetch(API + "/api/admin/onboarding-surveys")).json(); const scoped = await (await fetch(API + "/api/admin/onboarding-surveys/responses")).json();
out.sharedRows = shared.length; out.responsesPageRows = scoped.length; assert.equal(shared.length, 6); assert.equal(scoped.length, 0);

// item 4: full page reload, hidden state persists
await page.reload(); await page.locator('[data-testid="hide-note"]').waitFor({ timeout: 60000 }); await page.getByText("New signups", { exact: true }).first().waitFor(); await settle();
out.rowsAfterReload = await rows(); assert.equal(out.rowsAfterReload, 0);
out.statAfterReload = await statText(); assert.match(out.statAfterReload, /New signups\s*6/);
await page.evaluate(() => window.scrollTo(0, 0)); await settle();
await page.screenshot({ path: `${OUT}/b4-4a-after-reload-all-hidden.png` });
// the toast is gone after a reload: restore through the stored batch id (the API path), then reload again
const batches = (await query(`SELECT DISTINCT hide_batch_id FROM onboarding_surveys WHERE hidden_at IS NOT NULL`)).rows.map(r => r.hide_batch_id); out.batches = batches.length; assert.equal(batches.length, 1);
const un = await fetch(API + "/api/admin/onboarding-surveys/unhide", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ batchId: batches[0] }) }); assert.equal(un.status, 200);
await page.reload(); await page.locator('[data-testid="hide-note"]').waitFor({ timeout: 60000 }); await settle();
out.rowsAfterRestoreReload = await rows(); assert.equal(out.rowsAfterRestoreReload, 6);
await page.evaluate(() => window.scrollTo(0, 0)); await settle();
await page.screenshot({ path: `${OUT}/b4-4b-after-restore-and-reload.png` });

out.stored = (await query(`SELECT count(*)::int AS n FROM onboarding_surveys`)).rows[0].n; assert.equal(out.stored, 6);
out.onboardingStillComplete = (await query(`SELECT count(*)::int AS n FROM users WHERE survey_completed = true`)).rows[0].n; assert.equal(out.onboardingStillComplete, 6);
out.externalBlocked = blocked;
console.log(JSON.stringify(out, null, 1));
await browser.close(); server.close(); await db.close();
