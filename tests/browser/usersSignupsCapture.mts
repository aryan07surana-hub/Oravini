/**
 * Users + Signups previews. Real server code on PGlite (real schema, fictional rows) behind a sandboxed browser.
 *   npx vite --port 5201 --host 127.0.0.1 &
 *   PLAYWRIGHT_PATH=$(npm root -g)/playwright npx tsx tests/browser/usersSignupsCapture.mts <outDir>
 * /api/admin/users-directory and /api/admin/lead-calendar are the real handlers (pool.query -> PGlite). Everything else is stubbed; external hosts are aborted.
 */
process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/none";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import express from "express";
import * as schema from "../../shared/schema";
import { registerUsersDirectoryRoutes } from "../../server/usersDirectory/usersDirectory";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const OUT = process.argv[2] || "."; const CLIENT = "http://127.0.0.1:5201";
const { registerAdminGrowthRoutes } = await import("../../server/routes/admin-growth"); const { pool } = await import("../../server/storage");
const { PGlite } = await import("@electric-sql/pglite"); const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
const db = new PGlite(); for (const s of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema as any))) await db.exec(s);
const query = async (t: string, v?: any[]) => { const r = await db.query(t, v || []); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
(pool as any).query = (t: string, v?: any[]) => query(t, v);
// name, role, plan, created_at (UTC), survey done, phone, planConfirmed, field, followers
const people: any[] = [
  ["Ava Fictional", "client", "free", "2026-12-11T01:00:00Z", true, null, true, null, null],          // 06:30 IST on Dec 11
  ["Ben Example", "client", "starter", "2026-12-11T05:30:00Z", false, null, false, null, null],       // 11:00 IST
  ["Cleo Sample", "client", "growth", "2026-12-11T10:00:00Z", true, null, true, null, null],          // 15:30 IST
  ["Dev Placeholder", "client", "free", "2026-12-10T19:00:00Z", false, null, false, null, null],      // 00:30 IST on Dec 11 (still Dec 10 in UTC and Dubai): the boundary case
  ["Eli Mock", "client", "pro", "2026-12-09T09:05:00Z", true, "+1 555 0105", true, "Food", "50,000+"],
  ["Fay Demo", "client", "free", "2026-12-07T14:00:00Z", false, null, false, null, null],
  ["Gia Sample", "client", "starter", "2026-12-04T12:30:00Z", true, "+1 555 0107", true, "Travel", "Under 1,000"],
  ["Hugo Test", "client", "free", "2026-12-02T08:00:00Z", false, "+1 555 0108", false, null, null],
  ["Dana Admin", "admin", "elite", "2026-11-01T09:00:00Z", false, "+1 555 0199", true, null, null],
  ["Sam Staff", "admin", "elite", "2026-11-15T09:00:00Z", false, null, true, null, null],
];
for (const [i, p] of people.entries()) {
  const id = `u${i + 1}`;
  await query(`INSERT INTO users(id,email,password,name,role,plan,survey_completed,created_at,phone,plan_confirmed) VALUES ($1,$2,'x',$3,$4,$5,$6,$7,$8,$9)`, [id, `user${i + 1}@example.invalid`, p[0], p[1], p[2], p[4], p[3], p[5], p[6]]);
  if (p[7]) await query(`INSERT INTO onboarding_surveys(user_id,field,follower_count,answers) VALUES ($1,$2,$3,'{}')`, [id, p[7], p[8]]);
}
const requireAdmin = (_q: any, _s: any, n: any) => n();
const app = express(); app.use(express.json()); registerUsersDirectoryRoutes(app, { query, requireAdmin }); registerAdminGrowthRoutes(app, requireAdmin);
const server = app.listen(0); const API = `http://127.0.0.1:${(server.address() as any).port}`;

const browser = await chromium.launch(); const out: any = {};
async function open(path: string, opts: { width?: number; height?: number; fail?: string[] } = {}) {
  const ctx = await browser.newContext({ viewport: { width: opts.width ?? 1280, height: opts.height ?? 1000 }, deviceScaleFactor: 2, timezoneId: "Asia/Calcutta" });
  await ctx.route("**/*", r => { const h = new URL(r.request().url()).hostname; if (h === "127.0.0.1" || h === "localhost") return r.fallback(); return r.abort(); });
  await ctx.route("**/api/**", async r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/auth/me") return r.fulfill({ json: { id: "a1", role: "admin", name: "Fictional Admin", email: "admin@example.test", surveyCompleted: true, planConfirmed: true } });
    if (opts.fail?.includes(u.pathname)) return r.fulfill({ status: 500, json: { message: "Could not load." } });
    if (u.pathname === "/api/admin/users-directory" || u.pathname === "/api/admin/lead-calendar") { const res = await fetch(API + u.pathname + u.search); return r.fulfill({ status: res.status, contentType: "application/json", body: await res.text() }); }
    return r.fulfill({ json: [] });
  });
  await ctx.addInitScript("window.__name = (f) => f;");
  const page = await ctx.newPage(); await page.goto(CLIENT + path);
  await page.getByRole("button", { name: "Decline" }).click({ timeout: 4000 }).catch(() => {});
  return { ctx, page };
}
const settle = (p: any) => p.waitForTimeout(900);

// legacy bookmark lands on the durable path
{ const { ctx, page } = await open("/admin/all-clients"); await page.getByTestId("users-total").waitFor({ timeout: 60000 }); out.legacyUrl = new URL(page.url()).pathname; assert.equal(out.legacyUrl, "/admin/users"); await ctx.close(); }

// Users, desktop, populated
{
  const { ctx, page } = await open("/admin/users", { height: 1300 }); await page.getByTestId("users-total").waitFor({ timeout: 60000 }); await page.getByTestId("user-row-u1").waitFor(); await settle(page);
  out.usersTotal = await page.getByTestId("users-total").innerText(); out.clients = await page.getByTestId("users-clients").innerText(); out.admins = await page.getByTestId("users-admins").innerText();
  assert.equal(out.usersTotal, "10"); assert.equal(out.clients, "8"); assert.equal(out.admins, "2");
  assert.equal(await page.locator('[data-testid^="user-row-"]').count(), 10, "admins and clients both listed");
  const clientIds = people.map((p, i) => [p[1], `u${i + 1}`]).filter(([r]) => r === "client").map(([, id]) => id), staffIds = people.map((p, i) => [p[1], `u${i + 1}`]).filter(([r]) => r !== "client").map(([, id]) => id);
  for (const id of clientIds) { const links = page.locator(`[data-testid="user-row-${id}"] a`); assert.equal(await links.count(), 1, `${id} has one detail link`); assert.equal(await links.first().getAttribute("href"), `/admin/clients/${id}`, "exact legacy detail path"); }
  for (const id of staffIds) { const row = page.locator(`[data-testid="user-row-${id}"]`); await row.waitFor(); assert.equal(await row.locator("a, button, [role=link], [role=button], svg.lucide-chevron-right").count(), 0, `${id} (staff) row is informational: no link, button or chevron`); }
  assert.equal(await page.locator('table a[href^="/admin/clients/"]').count(), clientIds.length, "no detail link anywhere in the table for staff");
  assert.equal(await page.getByTestId("users-staff-note").count(), 1); out.desktopStaffInformational = true;
  await page.screenshot({ path: `${OUT}/n2-1-users-desktop.png` });
  // filters work: role = admin, then search
  await page.getByTestId("filter-role").selectOption("admin"); await settle(page); assert.equal(await page.locator('[data-testid^="user-row-"]').count(), 2);
  await page.getByTestId("filter-role").selectOption("all"); await page.getByTestId("filter-survey").selectOption("not_submitted"); await page.getByTestId("input-users-search").fill("ben"); await settle(page);
  assert.equal(await page.locator('[data-testid^="user-row-"]').count(), 1); await page.getByTestId("input-users-search").fill(""); await page.getByTestId("filter-survey").selectOption("all");
  await ctx.close();
}
// Signups, desktop, selected populated day (Dec 11 in Dubai = 3 signups + one that is Dec 10 in UTC)
{
  const { ctx, page } = await open("/admin/signups", { height: 1300 }); await page.getByTestId("lead-calendar").waitFor({ timeout: 60000 }); await page.getByTestId("cal-day-2026-12-11").waitFor(); await settle(page);
  await page.getByTestId("cal-day-2026-12-11").click(); await settle(page);
  out.zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.match(await page.getByTestId("lead-calendar").innerText(), new RegExp(`Days are in ${out.zone}`));
  const box = page.locator('[data-testid="lead-calendar"] div.overflow-y-auto').first();
  const over = await box.evaluate((e: any) => e.scrollHeight - e.clientHeight); out.selectedDayPanelOverflowPx = over;
  if (over > 1) { await box.evaluate((e: any) => { e.style.maxHeight = "none"; }); out.panelMaxHeightLiftedForCaptureOnly = true; } // capture-only; the shared component is not changed
  await settle(page);
  const sel = (await page.getByTestId("lead-calendar").innerText()).replace(/\s+/g, " ");
  out.signupsSelected = sel.match(/Friday, Dec 11[^.]*?completed onboarding/)?.[0]; assert.match(sel, /4 signups · 2 completed onboarding/);
  const vp = page.viewportSize()!;
  for (const n of ["Ava Fictional", "Ben Example", "Cleo Sample", "Dev Placeholder"]) {
    const bb = await page.getByTestId("lead-calendar").getByText(n, { exact: true }).boundingBox(); assert.ok(bb, `${n} is rendered`); assert.ok(bb!.y >= 0 && bb!.y + bb!.height <= vp.height, `${n} is inside the screenshot`);
  }
  assert.equal(await box.locator('[data-testid^="cal-lead-"]').count(), 4, "four cards = the count shown");
  assert.ok(!sel.includes("Dana Admin"), "admin is not a client signup");
  assert.match(sel, /New signups\s*8/); out.dayBoundary = "Dev Placeholder (19:00 UTC Dec 10 = 00:30 on Dec 11 in " + out.zone + ") is counted on Dec 11";
  await page.screenshot({ path: `${OUT}/n2-2-signups-selected-day.png` });
  await ctx.close();
}
// Users, mobile
{ const { ctx, page } = await open("/admin/users", { width: 390, height: 900 }); await page.getByTestId("user-card-u1").waitFor({ timeout: 60000 }); await settle(page);
  const cids = people.map((p, i) => [p[1], `u${i + 1}`]).filter(([r]) => r === "client").map(([, id]) => id), sids = people.map((p, i) => [p[1], `u${i + 1}`]).filter(([r]) => r !== "client").map(([, id]) => id);
  for (const id of cids) { const a = page.locator(`[data-testid="user-card-${id}"] > a`); assert.equal(await a.count(), 1); assert.equal(await a.getAttribute("href"), `/admin/clients/${id}`, "exact legacy detail path"); }
  for (const id of sids) { const li = page.locator(`[data-testid="user-card-${id}"]`); assert.equal(await li.count(), 1, "staff still listed on mobile"); assert.equal(await li.locator("a, button, [role=link], [role=button]").count(), 0, `${id} card has no link or action`); assert.equal(await page.getByTestId(`user-card-static-${id}`).count(), 1); }
  assert.equal(await page.locator('ul[aria-label="Users"] a[href^="/admin/clients/"]').count(), cids.length); out.mobileStaffInformational = true;
  await page.screenshot({ path: `${OUT}/n2-3-users-mobile.png` });
  // staff cards on mobile: filter to staff so they are in frame (still informational: no link, no chevron)
  await page.locator('select[aria-label="Role"]').selectOption("admin"); await settle(page);
  assert.equal(await page.locator('ul[aria-label="Users"] a').count(), 0, "the staff list on mobile has no links at all");
  await page.screenshot({ path: `${OUT}/n2-6-users-mobile-staff.png` }); await ctx.close(); }
// honest error states
{ const { ctx, page } = await open("/admin/users", { fail: ["/api/admin/users-directory"] }); await page.getByTestId("users-error").waitFor({ timeout: 60000 }); await settle(page);
  out.usersErrorTotal = await page.getByTestId("users-total").innerText(); assert.equal(out.usersErrorTotal, "Unavailable"); assert.equal(await page.getByTestId("users-total").innerText() === "0", false);
  await page.screenshot({ path: `${OUT}/n2-4-users-error.png` }); await ctx.close(); }
{ const { ctx, page } = await open("/admin/signups", { fail: ["/api/admin/lead-calendar"] }); await page.getByRole("alert").waitFor({ timeout: 60000 }); await settle(page);
  const t = (await page.getByTestId("lead-calendar").innerText()); assert.match(t, /Could not load signups/); assert.ok(!/New signups/.test(t), "no zero stats on error");
  await page.screenshot({ path: `${OUT}/n2-5-signups-error.png` }); await ctx.close(); }
console.log(JSON.stringify(out, null, 1));
await browser.close(); server.close(); await db.close(); await pool.end().catch(() => {});
