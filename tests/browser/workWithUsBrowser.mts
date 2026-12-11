/**
 * Browser -> real handler -> disposable PGlite -> admin GET -> admin page, all inside the sandbox.
 * Run (needs the Vite client on :5199 and the preinstalled Chromium):
 *   npx vite --port 5199 --host 127.0.0.1 &   then   npx tsx tests/browser/workWithUsBrowser.mts
 * Outbound mail / CRM / team alert are stubbed (onApplication only records). Every non-local request is aborted.
 * All people and values below are fictional.
 */
import assert from "node:assert/strict";
import express from "express";
import { createRequire } from "node:module";
// Playwright is preinstalled globally in this sandbox, not a project dependency.
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
import { registerWorkWithUsRoutes } from "../../server/workWithUs/workWithUs";

const CLIENT = "http://127.0.0.1:5199";
const { PGlite } = await import("@electric-sql/pglite");
const pg = new PGlite();
const query = async (t: string, v?: any[]) => { if (!v && !/^\s*SELECT/i.test(t)) { await pg.exec(t); return { rows: [] as any[], rowCount: 0 }; } const r = await pg.query(t, v || []); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
const effects: any[] = []; // stands in for CRM sync + team alert email: recorded, never sent
const app = express(); app.use(express.json());
app.use((req: any, _r, next) => { const u = req.get("x-user"); req.user = u ? { id: u, role: req.get("x-role") || "client" } : undefined; req.isAuthenticated = () => !!u; next(); });
await registerWorkWithUsRoutes(app, { query, onApplication: a => effects.push(a) });
const srv = app.listen(0, "127.0.0.1"); await new Promise(r => srv.once("listening", r)); const HARNESS = `http://127.0.0.1:${(srv.address() as any).port}`;

const browser = await chromium.launch();
let asAdmin = false, blocked = 0;
const posted: any[] = [];
async function newPage(viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.hostname === "127.0.0.1" || u.hostname === "localhost") return r.fallback(); blocked++; return r.abort(); });
  await ctx.route("**/api/**", async r => {
    const req = r.request(), u = new URL(req.url());
    if (u.pathname === "/api/auth/me") return asAdmin ? r.fulfill({ json: { id: "admin-1", role: "admin", name: "Fictional Admin", email: "admin@example.test", surveyCompleted: true, planConfirmed: true } }) : r.fulfill({ status: 401, json: { message: "no" } });
    if (u.pathname.startsWith("/api/work-with-us") || u.pathname.startsWith("/api/admin/work-with-us")) {
      if (req.method() === "POST") posted.push(req.postDataJSON());
      const headers = { ...req.headers(), ...(u.pathname.startsWith("/api/admin") ? { "x-user": "admin-1", "x-role": "admin" } : {}) };
      return r.fulfill({ response: await r.fetch({ url: HARNESS + u.pathname + u.search, headers }) });
    }
    return r.fulfill({ status: 200, json: [] });
  });
  return { ctx, page: await ctx.newPage() };
}

// 1. Two real entry points, every visible field.
const entries = [
  { path: "/work-with-us?src=pricing", tag: "brandverse", source: "pricing" },
  { path: "/work-with-us/apply?src=audit_report", tag: "apply", source: "audit_report" },
];
const results: any[] = [];
for (const [i, e] of entries.entries()) {
  const v = {
    name: `Fictional ${e.tag} Person`, email: `${e.tag}.person@example.test`, phone: `+1415555010${i}`,
    goal: `Goal for ${e.tag}: reach 10K followers.\nSecond line: launch a paid offer.`, stage: "Posting, little traction", revenue: "$500-$2,000/mo",
    budget: "$3,000-$10,000", timeline: "Within a month", tried: `Tried ads.\nTried cold DMs (${e.tag}).`, links: `@${e.tag}_fictional`,
  };
  const { ctx, page } = await newPage();
  await page.goto(CLIENT + e.path); await page.locator('[data-testid="wwu-name"]').first().waitFor({ timeout: 60000 });
  const f = (id: string) => page.locator(`[data-testid="${id}"]`).first();
  await f("wwu-name").fill(v.name); await f("wwu-email").fill(v.email); await f("wwu-phone").fill(v.phone);
  await f("wwu-next").click();
  await f("wwu-goal").fill(v.goal); await f("wwu-stage").getByRole("button", { name: v.stage, exact: true }).click();
  await f("wwu-next").click();
  await f("wwu-revenue").getByRole("button", { name: v.revenue, exact: true }).click(); await f("wwu-budget").getByRole("button", { name: v.budget, exact: true }).click();
  await f("wwu-next").click();
  await f("wwu-timeline").getByRole("button", { name: v.timeline, exact: true }).click(); await f("wwu-tried").fill(v.tried); await f("wwu-links").fill(v.links);
  const before = posted.length; await f("wwu-submit").click();
  await page.locator('[data-testid="wwu-done"]').first().waitFor({ timeout: 30000 });
  assert.equal(posted.length, before + 1, "exactly one POST");
  const payload = posted[posted.length - 1];
  // payload the browser actually sent
  assert.deepEqual(payload, { ...v, source: e.source }, `${e.tag}: browser payload`);
  results.push({ e, v, payload }); await ctx.close();
}

// 2. Stored rows (disposable Postgres) equal what was typed; the handler normalised only what it is meant to.
const rows = (await query(`SELECT * FROM work_with_us_applications ORDER BY created_at`)).rows;
assert.equal(rows.length, 2);
for (const { e, v } of results) {
  const r = rows.find(x => x.email === v.email); assert.ok(r, `${e.tag}: stored`);
  for (const k of ["name", "stage", "revenue", "budget", "timeline", "tried", "links", "goal"]) assert.equal(r[k], (v as any)[k], `${e.tag}: stored ${k}`);
  assert.equal(r.phone, v.phone); assert.equal(r.source, e.source); assert.equal(r.status, "new"); assert.ok(r.created_at);
}
assert.equal(effects.length, 2, "notification/CRM hook was only a stub"); assert.ok(effects.every(x => !x.goal.includes("\n")), "notification payload stays single-line");

// 3. Seed a legacy row with missing optional answers and 30 more rows so totals and paging are separate.
await query(`INSERT INTO work_with_us_applications(name,email,phone,goal,source,created_at) VALUES ('Legacy Fictional','legacy@example.test','+14155550199','An older application with only the required answers','direct','2025-01-05T10:00:00Z')`);
await query(`INSERT INTO work_with_us_applications(name,email,phone,goal,source,status,created_at) SELECT 'Bulk '||g,'bulk'||g||'@example.test','+1415555'||lpad(g::text,4,'0'),'Bulk goal number '||g,'direct',CASE WHEN g%5=0 THEN 'won' ELSE 'new' END,'2026-03-01T10:00:00Z' FROM generate_series(1,30) g`);

// 4. Admin GET vs storage.
const adm = { "x-user": "a", "x-role": "admin" };
const get = async (q: string) => (await (await fetch(`${HARNESS}/api/admin/work-with-us${q}`, { headers: adm })).json()) as any;
const all = await get("?pageSize=100");
assert.equal(all.total, 33); assert.equal(all.matched, 33);
for (const { v, e } of results) { const a = all.applications.find((x: any) => x.email === v.email); for (const k of ["name", "phone", "goal", "stage", "revenue", "budget", "timeline", "tried", "links"]) assert.equal(a[k], (v as any)[k], `admin GET ${k}`); assert.equal(a.source, e.source); }
const legacy = all.applications.find((x: any) => x.email === "legacy@example.test");
for (const k of ["stage", "revenue", "budget", "timeline", "tried", "links"]) assert.ok(!legacy[k], `legacy ${k} is empty`);
const won = await get("?status=won&pageSize=2"); assert.equal(won.total, 33); assert.equal(won.matched, 6); assert.equal(won.pages, 3);

// 5. Visible admin page: totals, matched, "Not captured", and every detail value.
asAdmin = true;
const { ctx, page } = await newPage();
await page.goto(CLIENT + "/admin/work-with-us"); await page.locator('[data-testid="wwu-totals"]').waitFor({ timeout: 60000 });
const totals = await page.locator('[data-testid="wwu-totals"]').innerText();
assert.match(totals, /33\s+applications in total/);
await page.getByPlaceholder("Search name, email or phone").fill("bulk1");
await page.locator('[data-testid="wwu-totals"]').filter({ hasText: "match your filters" }).waitFor();
const filteredTotals = await page.locator('[data-testid="wwu-totals"]').innerText();
assert.match(filteredTotals, /33\s+applications in total/); assert.match(filteredTotals, /11\s+match your filters/);
await page.getByPlaceholder("Search name, email or phone").fill("");
await page.locator('[data-testid="wwu-totals"]').filter({ hasText: "match" }).waitFor({ state: "detached" });
await page.getByPlaceholder("Search name, email or phone").fill("example.test");
const detailOf = async (email: string) => { await page.getByPlaceholder("Search name, email or phone").fill(email); await page.locator(`[data-testid="wwu-open-${email}"]`).click(); return page.locator(`[data-testid="wwu-detail-${email}"]`); };
const dlText = async (d: any) => Object.fromEntries(await d.locator("> div").evaluateAll((els: Element[]) => els.map(el => [el.querySelector("dt")!.textContent, (el as HTMLElement).querySelector("dd")!.textContent])));
for (const { v, e } of results) {
  const t = await dlText(await detailOf(v.email));
  assert.equal(t["Goal (next 90 days)"], v.goal); assert.equal(t["Where they are"], v.stage); assert.equal(t["Earns from audience today"], v.revenue);
  assert.equal(t["Budget"], v.budget); assert.equal(t["Timeline"], v.timeline); assert.equal(t["Tried so far"], v.tried); assert.equal(t["Links"], v.links);
  assert.ok(t["Submitted"]); assert.equal(t["Came from"], e.source === "pricing" ? "Pricing" : "Full audit report");
}
const lt = await dlText(await detailOf("legacy@example.test"));
for (const k of ["Where they are", "Earns from audience today", "Budget", "Timeline", "Tried so far", "Links"]) assert.equal(lt[k], "Not captured", `legacy ${k}`);
assert.equal(lt["Goal (next 90 days)"], "An older application with only the required answers");
await ctx.close(); await browser.close(); srv.close(); await pg.close();
assert.ok(blocked >= 0);
console.log(JSON.stringify({ ok: true, entries: entries.map(e => e.path), storedRows: rows.length, totals: { total: all.total, matched: won.matched }, stubbedEffects: effects.length, externalRequestsBlocked: blocked }, null, 2));
