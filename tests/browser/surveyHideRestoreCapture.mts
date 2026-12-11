/**
 * B5: durable Restore control + unavailable states. Real server module on PGlite (real schema, fictional rows) behind a sandboxed browser.
 *   npx vite --port 5197 --host 127.0.0.1 &
 *   PLAYWRIGHT_PATH=$(npm root -g)/playwright npx tsx tests/browser/surveyHideRestoreCapture.mts <outDir>
 * The restore step is done by clicking the visible Restore button; this script never reads the database or calls a restore endpoint itself.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import express from "express";
import * as schema from "../../shared/schema";
import { registerSurveyHideRoutes, resetSurveyHideColumnsCache } from "../../server/surveyHide/surveyHide";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const OUT = process.argv[2] || "."; const CLIENT = "http://127.0.0.1:5197";
const { PGlite } = await import("@electric-sql/pglite"); const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");

const people = [["Ava Fictional", "free", "Fitness", "2026-12-02T09:00:00Z"], ["Ben Example", "starter", "Beauty", "2026-12-02T15:00:00Z"], ["Cleo Sample", "growth", "Finance", "2026-12-04T11:00:00Z"],
  ["Dev Placeholder", "free", "Travel", "2026-12-07T08:00:00Z"], ["Eli Mock", "pro", "Food", "2026-12-07T18:00:00Z"], ["Fay Demo", "free", "Fitness", "2026-12-09T12:00:00Z"]];
async function makeEnv(preMigration: boolean) {
  resetSurveyHideColumnsCache();
  const db = new PGlite(); for (const s of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema as any))) await db.exec(s);
  if (preMigration) await db.exec(`ALTER TABLE onboarding_surveys DROP COLUMN hidden_at, DROP COLUMN hide_batch_id`);
  const query = async (t: string, v?: any[]) => { const r = await db.query(t, v || []); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
  for (const [i, [name, plan, field, at]] of people.entries()) {
    await query(`INSERT INTO users(id,email,password,name,role,plan,survey_completed,created_at) VALUES ($1,$2,'x',$3,'client',$4,true,$5)`, [`u${i + 1}`, `user${i + 1}@example.invalid`, name, plan, at]);
    await query(`INSERT INTO onboarding_surveys(user_id,field,follower_count,completed_at,answers) VALUES ($1,$2,'1,000 – 10,000',$3,'{}')`, [`u${i + 1}`, field, at]);
  }
  const loadAll = async () => (await query(`SELECT os.*, u.name AS user_name, u.email AS user_email, u.plan AS user_plan FROM onboarding_surveys os JOIN users u ON u.id = os.user_id ORDER BY os.completed_at DESC`)).rows;
  const app = express(); app.use(express.json()); app.use((req: any, _r, n) => { req.user = { id: "a1", role: "admin" }; n(); });
  registerSurveyHideRoutes(app, { query, requireAdmin: (_q: any, _s: any, n: any) => n(), loadAll });
  const server = app.listen(0); const API = `http://127.0.0.1:${(server.address() as any).port}`;
  return { db, server, API, query };
}
const browser = await chromium.launch();
async function openPage(env: Awaited<ReturnType<typeof makeEnv>>, override?: (path: string) => any) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2, timezoneId: "UTC" });
  await ctx.route("**/*", r => { const h = new URL(r.request().url()).hostname; if (h === "127.0.0.1" || h === "localhost") return r.fallback(); return r.abort(); });
  await ctx.route("**/api/**", async r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/auth/me") return r.fulfill({ json: { id: "a1", role: "admin", name: "Fictional Admin", email: "admin@example.test", surveyCompleted: true, planConfirmed: true } });
    if (u.pathname === "/api/admin/lead-calendar") { const n = (await env.query(`SELECT count(*)::int AS n FROM users`)).rows[0].n; return r.fulfill({ json: { month: "2026-12", tz: "UTC", total: n, days: {} } }); }
    const o = override?.(u.pathname); if (o) return r.fulfill(o);
    if (u.pathname.startsWith("/api/admin/onboarding-surveys")) { const res = await fetch(env.API + u.pathname, { method: r.request().method(), headers: { "content-type": "application/json" }, body: r.request().postData() || undefined }); return r.fulfill({ status: res.status, contentType: "application/json", body: await res.text() }); }
    return r.fulfill({ json: [] });
  });
  await ctx.addInitScript("window.__name = (f) => f;");
  const page = await ctx.newPage(); await page.goto(CLIENT + "/admin/responses");
  await page.getByRole("button", { name: "Decline" }).click({ timeout: 4000 }).catch(() => {});
  await page.locator('[data-testid="hide-note"]').waitFor({ timeout: 60000 });
  return { ctx, page };
}
const settle = (p: any) => p.waitForTimeout(900);
const out: any = {};

// ---- A. migrated table: hide twice, reload, restore ONE batch with the visible button ----
{
  const env = await makeEnv(false); const { ctx, page } = await openPage(env);
  const rows = () => page.locator('[data-testid^="btn-hide-"]').count();
  assert.equal(await rows(), 6);
  await page.locator('[data-testid="btn-hide-u6"]').click(); await page.getByText("Hidden 1 response").waitFor(); await settle(page);          // batch A: 1 response
  await page.getByTestId("btn-clear-all").click(); await page.getByTestId("btn-confirm-clear-all").click();                                       // batch B: 5 responses
  await page.getByText("Hidden 5 responses").waitFor(); await settle(page); assert.equal(await rows(), 0);
  await page.reload(); await page.locator('[data-testid="hide-note"]').waitFor({ timeout: 60000 }); await page.getByTestId("hidden-batches").waitFor(); await settle(page);
  assert.equal(await page.getByTestId("btn-undo-hide").count(), 0, "the Undo toast is gone after the reload");
  assert.equal(await rows(), 0);
  const items = page.locator('[data-testid^="hidden-batch-"]'); assert.equal(await items.count(), 2);
  const panelBefore = (await page.getByTestId("hidden-batches").innerText()).replace(/\s+/g, " ");
  assert.match(panelBefore, /5 responses hidden on/); assert.match(panelBefore, /1 response hidden on/);
  assert.ok(!/Fictional|Example|Sample|Placeholder|Mock|Demo|example\.invalid/.test(panelBefore), "no names or emails in the panel");
  out.panelAfterReload = panelBefore;
  await page.screenshot({ path: `${OUT}/b5-1-restore-panel-after-reload.png` });

  const batchBText = (await items.filter({ hasText: "5 responses hidden" }).innerText()).replace(/\s+/g, " ");
  await items.filter({ hasText: "1 response hidden" }).getByRole("button", { name: /^Restore 1$/ }).click();
  await page.getByText("Restored").first().waitFor(); await settle(page);
  assert.equal(await rows(), 1, "exactly the one response of batch A is back"); assert.equal(await page.locator('[data-testid="btn-hide-u6"]').count(), 1);
  assert.equal(await items.count(), 1);
  const batchBAfter = (await items.first().innerText()).replace(/\s+/g, " ");
  assert.equal(batchBAfter, batchBText, "the other hidden batch is unchanged (same count, same time, still hidden)");
  out.otherBatchBefore = batchBText; out.otherBatchAfter = batchBAfter;
  await page.screenshot({ path: `${OUT}/b5-2-after-restore-one-batch.png` });

  await page.reload(); await page.locator('[data-testid="hide-note"]').waitFor({ timeout: 60000 }); await page.getByTestId("hidden-batches").waitFor(); await settle(page);
  assert.equal(await rows(), 1); assert.equal(await items.count(), 1);
  assert.equal((await items.first().innerText()).replace(/\s+/g, " "), batchBText);
  await page.screenshot({ path: `${OUT}/b5-3-after-restore-and-reload.png` });
  out.restoreDurable = true; await ctx.close(); env.server.close(); await env.db.close();
}

// ---- B. original pre-migration table shape: honest unavailable state, page still works ----
{
  const env = await makeEnv(true); const { ctx, page } = await openPage(env);
  await page.getByTestId("hide-unavailable").waitFor(); await settle(page);
  out.unavailableText = (await page.getByTestId("hide-unavailable").innerText()).replace(/\s+/g, " ");
  assert.match(out.unavailableText, /not available/i);
  assert.equal(await page.locator('[data-testid^="btn-hide-"]').count(), 6, "all 6 responses still listed");
  assert.equal(await page.locator('[data-testid^="btn-hide-"]:disabled').count(), 6, "hide buttons disabled");
  assert.equal(await page.getByTestId("btn-clear-all").isDisabled(), true);
  assert.equal(await page.getByTestId("hidden-batches").count(), 0);
  await page.screenshot({ path: `${OUT}/b5-4-unavailable-premigration.png` });
  await ctx.close(); env.server.close(); await env.db.close();
}

// ---- C. the restore list cannot be read (server error): says so instead of showing nothing ----
{
  const env = await makeEnv(false);
  const { ctx, page } = await openPage(env, p => p === "/api/admin/onboarding-surveys/hidden-batches" ? { status: 500, json: { message: "Could not load hidden responses." } } : undefined);
  await page.getByTestId("hidden-batches-error").waitFor(); await settle(page);
  out.errorText = (await page.getByTestId("hidden-batches-error").innerText()).replace(/\s+/g, " ");
  await page.screenshot({ path: `${OUT}/b5-5-restore-list-unreadable.png` });
  await ctx.close(); env.server.close(); await env.db.close();
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
