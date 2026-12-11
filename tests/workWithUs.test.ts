/** Run: npm test. PGlite, no network. */
import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { parseApplication, registerWorkWithUsRoutes, WWU_LIMIT } from "../server/workWithUs/workWithUs";

const app1 = (o: any = {}) => ({ name: "Ann Lee", email: "Ann@Test.com", phone: "+1 (415) 555-0100", goal: "Reach 10K followers and launch an offer", stage: "Growing steadily", revenue: "Nothing yet", budget: "$1,000-$3,000", timeline: "As soon as possible", tried: "Ads", links: "@ann", source: "audit_report", ...o });

async function setup() {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  const query = async (t: string, v?: any[]) => { if (!v && !/^\s*SELECT/i.test(t)) { await db.exec(t); return { rows: [] as any[], rowCount: 0 }; } const r = await db.query(t, v || []); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
  const synced: any[] = [];
  const app = express(); app.use(express.json());
  app.use((req: any, _r, next) => { const u = req.get("x-user"); req.user = u ? { id: u, role: req.get("x-role") || "client" } : undefined; req.isAuthenticated = () => !!u; next(); });
  await registerWorkWithUsRoutes(app, { query, onApplication: a => synced.push(a) });
  const server = app.listen(0); const port = (server.address() as any).port;
  const call = async (m: string, path: string, body?: any, h: any = {}) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: m, headers: { "content-type": "application/json", ...h }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => ({})) as any }; };
  return { call, query, synced, close: () => { server.close(); return db.close(); } };
}

test("validation: name, email, phone and goal are required; choices are whitelisted", () => {
  assert.equal((parseApplication(app1({ name: "A" })) as any).ok, false);
  assert.equal((parseApplication(app1({ email: "nope" })) as any).ok, false);
  assert.equal((parseApplication(app1({ phone: "12" })) as any).ok, false);
  assert.equal((parseApplication(app1({ goal: "grow" })) as any).ok, false);
  const p: any = parseApplication(app1({ budget: "a billion", source: "evil" })); assert.equal(p.ok, true);
  assert.equal(p.app.email, "ann@test.com"); assert.equal(p.app.phone, "+14155550100"); assert.equal(p.app.budget, ""); assert.equal(p.app.source, "other");
});

test("apply -> saved with source and status new -> visible in admin, searchable by phone, filterable", async () => {
  const t = await setup();
  const r = await t.call("POST", "/api/work-with-us", app1()); assert.equal(r.status, 200); assert.ok(r.json.id);
  assert.equal(t.synced.length, 1); assert.equal(t.synced[0].source, "work_with_us"); assert.equal(t.synced[0].origin, "audit_report"); assert.match(t.synced[0].goal, /10K followers/);
  assert.equal((await t.call("POST", "/api/work-with-us", app1({ phone: "1" }))).status, 400);
  const row = (await t.query(`SELECT * FROM work_with_us_applications`)).rows[0]; assert.equal(row.status, "new"); assert.equal(row.source, "audit_report"); assert.equal(row.user_id, null);
  assert.equal((await t.call("GET", "/api/admin/work-with-us")).status, 403);
  assert.equal((await t.call("GET", "/api/admin/work-with-us", undefined, { "x-user": "u1" })).status, 403);
  const admin = { "x-user": "a1", "x-role": "admin" };
  const list = await t.call("GET", "/api/admin/work-with-us", undefined, admin); assert.equal(list.json.total, 1); assert.equal(list.json.applications[0].phone, "+14155550100"); assert.equal(list.json.counts.new, 1);
  assert.equal((await t.call("GET", "/api/admin/work-with-us?q=5550100", undefined, admin)).json.matched, 1);
  assert.equal((await t.call("GET", "/api/admin/work-with-us?q=nobody", undefined, admin)).json.matched, 0);
  const id = list.json.applications[0].id;
  assert.equal((await t.call("PATCH", `/api/admin/work-with-us/${id}`, { status: "bogus" }, admin)).status, 400);
  assert.equal((await t.call("PATCH", `/api/admin/work-with-us/${id}`, { status: "call_booked", notes: "Spoke Monday" }, admin)).status, 200);
  assert.equal((await t.call("PATCH", `/api/admin/work-with-us/not-a-uuid`, { status: "won" }, admin)).status, 404);
  const after = await t.call("GET", "/api/admin/work-with-us?status=call_booked", undefined, admin); assert.equal(after.json.matched, 1); assert.equal(after.json.applications[0].notes, "Spoke Monday");
  assert.equal((await t.call("GET", "/api/admin/work-with-us?status=new", undefined, admin)).json.matched, 0);
  await t.close();
});

test("a logged-in applicant is linked to their account; repeat applications are kept", async () => {
  const t = await setup();
  await t.call("POST", "/api/work-with-us", app1(), { "x-user": "u7" }); await t.call("POST", "/api/work-with-us", app1());
  const rows = (await t.query(`SELECT user_id FROM work_with_us_applications ORDER BY created_at`)).rows; assert.equal(rows.length, 2); assert.ok(rows.some(r => r.user_id === "u7"));
  await t.close();
});

test("rate limit per connection", async () => {
  const t = await setup(); let last = 0;
  for (let i = 0; i < WWU_LIMIT + 1; i++) last = (await t.call("POST", "/api/work-with-us", app1())).status;
  assert.equal(last, 429); await t.close();
});

test("every answer survives submit -> table -> admin read, and absent optional answers come back empty", async () => {
  const t = await setup(); const admin = { "x-user": "a1", "x-role": "admin" };
  const long = "Line one\nLine two\n\n\n\nLine three " + "x".repeat(1200);
  const full = app1({ goal: long, tried: "Ads\nCold DMs", links: "https://example.com/me", stage: "Posting, little traction", revenue: "$500-$2,000/mo", budget: "$3,000-$10,000", timeline: "Within a month", source: "pricing" });
  assert.equal((await t.call("POST", "/api/work-with-us", full)).status, 200);
  assert.equal((await t.call("POST", "/api/work-with-us", { name: "Bo Min", email: "bo@test.com", phone: "+442071838750", goal: "Grow my channel steadily" })).status, 200);
  const rows = (await t.call("GET", "/api/admin/work-with-us", undefined, admin)).json.applications as any[];
  const a = rows.find(r => r.email === "ann@test.com"), b = rows.find(r => r.email === "bo@test.com");
  assert.equal(a.name, "Ann Lee"); assert.equal(a.phone, "+14155550100"); assert.equal(a.stage, "Posting, little traction"); assert.equal(a.revenue, "$500-$2,000/mo");
  assert.equal(a.budget, "$3,000-$10,000"); assert.equal(a.timeline, "Within a month"); assert.equal(a.tried, "Ads\nCold DMs"); assert.equal(a.links, "https://example.com/me");
  assert.equal(a.source, "pricing"); assert.ok(a.createdAt);
  assert.ok(a.goal.startsWith("Line one\nLine two\n\nLine three ")); assert.ok(a.goal.length > 1200, "answer longer than the old 600 limit is kept");
  for (const k of ["stage", "revenue", "budget", "timeline", "tried", "links"]) assert.ok(!b[k], `${k} absent -> empty so the UI shows Not captured`);
  assert.equal(b.source, "other"); // unchanged: a missing source maps to "other"
  await t.close();
});

test("notification/CRM payload is unchanged: single-line goal capped at 600", async () => {
  const t = await setup();
  await t.call("POST", "/api/work-with-us", app1({ goal: "Line one\nLine two " + "y".repeat(900) }));
  assert.equal(t.synced[0].goal.includes("\n"), false); assert.equal(t.synced[0].goal.length, 600); assert.ok(t.synced[0].goal.startsWith("Line one Line two "));
  await t.close();
});

test("total ignores filters, matched follows them, and paging reaches every application even with identical timestamps", async () => {
  const t = await setup(); const admin = { "x-user": "a1", "x-role": "admin" };
  await t.query(`INSERT INTO work_with_us_applications(name,email,phone,goal,source,status,created_at)
    SELECT 'Person '||g, 'p'||g||'@test.com', '+1415555'||lpad(g::text,4,'0'), 'Goal number '||g, 'direct', CASE WHEN g%4=0 THEN 'won' ELSE 'new' END, '2026-03-01T10:00:00Z' FROM generate_series(1,60) g`);
  const seen = new Set<string>(); let pages = 0;
  for (let p = 1; ; p++) {
    const r = (await t.call("GET", `/api/admin/work-with-us?page=${p}&pageSize=25`, undefined, admin)).json;
    assert.equal(r.total, 60); assert.equal(r.matched, 60); pages = r.pages; r.applications.forEach((x: any) => seen.add(x.id));
    if (p >= r.pages) break;
  }
  assert.equal(pages, 3); assert.equal(seen.size, 60, "every application reachable exactly once");
  const f = (await t.call("GET", `/api/admin/work-with-us?status=won&pageSize=10`, undefined, admin)).json;
  assert.equal(f.total, 60); assert.equal(f.matched, 15); assert.equal(f.applications.length, 10); assert.equal(f.pages, 2);
  const s = (await t.call("GET", `/api/admin/work-with-us?q=nobody`, undefined, admin)).json; assert.equal(s.total, 60); assert.equal(s.matched, 0); assert.equal(s.applications.length, 0);
  const over = (await t.call("GET", `/api/admin/work-with-us?page=99&pageSize=25`, undefined, admin)).json; assert.equal(over.page, 3); assert.equal(over.applications.length, 10);
  assert.equal((await t.call("GET", "/api/admin/work-with-us?page=1")).status, 403);
  await t.close();
});
