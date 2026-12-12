/**
 * Users directory + Signups data path. Run: npx tsx --test tests/usersDirectory.test.ts
 * PGlite with the real shared/schema tables, fictional rows, no network, no live DB.
 */
process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/none"; // never contacted: pool.query is replaced below
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import express from "express";
import * as schema from "../shared/schema";
import { registerUsersDirectoryRoutes } from "../server/usersDirectory/usersDirectory";
import { userDetailHref } from "../client/src/lib/userDirectory";

async function makeDb() {
  const { PGlite } = await import("@electric-sql/pglite"); const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
  const db = new PGlite(); for (const s of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema as any))) await db.exec(s);
  const query = async (t: string, v?: any[]) => { const r = await db.query(t, v || []); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
  // 2 clients (one with a survey, one without), 1 client who finished the survey but whose row was hidden by an admin, 1 admin, no survey.
  const add = (id: string, name: string, role: string, plan: string, at: string, done = false, phone: string | null = null) =>
    query(`INSERT INTO users(id,email,password,name,role,plan,survey_completed,created_at,phone,google_id) VALUES ($1,$2,'SECRET-HASH',$3,$4,$5,$6,$7,$8,$9)`, [id, `${id}@example.invalid`, name, role, plan, done, at, phone, `g-${id}`]);
  await add("c1", "Ava Fictional", "client", "free", "2026-12-09T22:30:00Z", true, "+1 555 0101");
  await add("c2", "Ben Example", "client", "starter", "2026-12-10T08:00:00Z", false);
  await add("c3", "Cleo Sample", "client", "pro", "2026-12-10T21:15:00Z", true);
  await add("a1", "Dana Admin", "admin", "elite", "2026-11-01T09:00:00Z", false, "+1 555 0199");
  await query(`INSERT INTO onboarding_surveys(user_id,field,follower_count,answers,instagram_link) VALUES ('c1','Fitness','1,000 – 10,000','{"eliteInterest":"yes"}','https://example.invalid/ava')`);
  await query(`INSERT INTO onboarding_surveys(user_id,field,follower_count,hidden_at,hide_batch_id) VALUES ('c3','Food','Under 1,000',now(),'11111111-1111-1111-1111-111111111111')`);
  return { db, query };
}
const requireAdmin = (req: any, res: any, next: any) => (req.user?.role === "admin" ? next() : res.status(403).json({ message: "Forbidden" }));
function serve(register: (app: express.Express) => void) {
  const app = express(); app.use(express.json());
  app.use((req: any, _r, n) => { const u = req.get("x-user"); req.user = u ? { id: u, role: req.get("x-role") || "client" } : undefined; n(); });
  register(app); const server = app.listen(0); const port = (server.address() as any).port;
  const call = async (path: string, h: any = { "x-user": "a1", "x-role": "admin" }) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { headers: h }); return { status: r.status, json: await r.json().catch(() => ({})) as any }; };
  return { server, call };
}
const DIR = "/api/admin/users-directory";

test("users directory is admin-only: clients and signed-out callers get 403 and no rows", async () => {
  const { db, query } = await makeDb(); const s = serve(a => registerUsersDirectoryRoutes(a, { query, requireAdmin }));
  for (const h of [{ "x-user": "c1", "x-role": "client" }, {}]) { const r = await s.call(DIR, h); assert.equal(r.status, 403); assert.equal(r.json.rows, undefined); }
  assert.equal((await s.call(DIR)).status, 200);
  s.server.close(); await db.close();
});

test("directory lists ALL accounts: non-client roles and accounts without surveys are included, totals are labelled by role", async () => {
  const { db, query } = await makeDb(); const s = serve(a => registerUsersDirectoryRoutes(a, { query, requireAdmin }));
  const r = (await s.call(DIR)).json;
  assert.equal(r.total, 4); assert.deepEqual(r.byRole, { client: 3, admin: 1 }); assert.equal(r.surveyAvailable, true);
  assert.deepEqual(r.rows.map((x: any) => x.id), ["c3", "c2", "c1", "a1"], "newest signup first");
  const by = Object.fromEntries(r.rows.map((x: any) => [x.id, x]));
  assert.equal(by.a1.role, "admin"); assert.equal(by.a1.surveyStatus, "not_submitted", "an admin with no survey is simply not submitted");
  assert.equal(by.c2.surveyStatus, "not_submitted"); assert.equal(by.c2.field, null);
  assert.equal(by.c1.surveyStatus, "submitted"); assert.equal(by.c1.field, "Fitness"); assert.equal(by.c1.followerCount, "1,000 – 10,000");
  assert.equal(by.c3.surveyStatus, "submitted", "a response an admin hid on Survey Responses is still a submitted survey");
  assert.equal(by.c1.phone, "+1 555 0101"); assert.equal(by.c1.planConfirmed, false); assert.ok(by.c1.createdAt.startsWith("2026-12-09"));
  s.server.close(); await db.close();
});

test("directory exposes only the explicit operational fields: no password hash, provider ids, avatar, answers or social links", async () => {
  const { db, query } = await makeDb(); const s = serve(a => registerUsersDirectoryRoutes(a, { query, requireAdmin }));
  const r = (await s.call(DIR)).json;
  const allowed = ["id", "name", "email", "phone", "phoneVerified", "role", "plan", "planConfirmed", "surveyCompleted", "surveyStatus", "field", "followerCount", "createdAt"].sort();
  for (const row of r.rows) assert.deepEqual(Object.keys(row).sort(), allowed);
  assert.deepEqual(Object.keys(r).sort(), ["byRole", "rows", "surveyAvailable", "total"]);
  const text = JSON.stringify(r); for (const bad of ["SECRET-HASH", "g-c1", "eliteInterest", "example.invalid/ava", "password", "google", "answers", "hide_batch"]) assert.ok(!text.includes(bad), `must not contain ${bad}`);
  s.server.close(); await db.close();
});

test("honest states: survey lookup failure reads 'unavailable' (not 'not submitted'); users failure is a 500 with no internals; empty is a real zero", async () => {
  const { db, query } = await makeDb();
  const failSurvey: typeof query = async (t, v) => { if (/FROM onboarding_surveys/.test(t)) throw new Error("boom: relation secret_detail"); return query(t, v); };
  let s = serve(a => registerUsersDirectoryRoutes(a, { query: failSurvey, requireAdmin }));
  let r = (await s.call(DIR)).json; assert.equal(r.surveyAvailable, false); assert.equal(r.total, 4);
  assert.ok(r.rows.every((x: any) => x.surveyStatus === "unavailable"), "never reported as 'not submitted'"); assert.ok(r.rows.every((x: any) => x.field === null));
  s.server.close();
  const failUsers: typeof query = async (t, v) => { if (/FROM users/.test(t)) throw new Error("boom: password column detail"); return query(t, v); };
  s = serve(a => registerUsersDirectoryRoutes(a, { query: failUsers, requireAdmin }));
  const bad = await s.call(DIR); assert.equal(bad.status, 500); assert.deepEqual(bad.json, { message: "Could not load users." }); assert.equal(bad.json.total, undefined, "no false zero total");
  s.server.close(); await db.close();
  const empty = await makeDb(); await empty.db.exec(`DELETE FROM onboarding_surveys; DELETE FROM users;`);
  s = serve(a => registerUsersDirectoryRoutes(a, { query: empty.query, requireAdmin }));
  r = (await s.call(DIR)).json; assert.equal(r.total, 0); assert.deepEqual(r.rows, []); assert.deepEqual(r.byRole, {});
  s.server.close(); await empty.db.close();
});

test("Signups data path (existing lead-calendar handler, unchanged): client-only, signup-day cohort, and the day depends on the reporting timezone", async () => {
  const { registerAdminGrowthRoutes } = await import("../server/routes/admin-growth"); const { pool } = await import("../server/storage");
  const { db, query } = await makeDb(); (pool as any).query = async (t: string, v?: any[]) => query(t, v);
  const s = serve(a => registerAdminGrowthRoutes(a, requireAdmin));
  const cal = async (tz: string, h?: any) => s.call(`/api/admin/lead-calendar?month=2026-12&tz=${encodeURIComponent(tz)}`, h);
  const utc = (await cal("UTC")).json, dxb = (await cal("Asia/Dubai")).json;
  assert.equal(utc.total, 3, "3 client signups in the month; the admin account is excluded (Users shows all 4)");
  assert.deepEqual(Object.keys(utc.days).sort(), ["2026-12-09", "2026-12-10"]);
  assert.deepEqual([utc.days["2026-12-09"].signups, utc.days["2026-12-10"].signups], [1, 2]);
  // 22:30Z on Dec 9 and 21:15Z on Dec 10 are already the next local day in Dubai (UTC+4): the boundary moves.
  assert.deepEqual(Object.fromEntries(Object.entries(dxb.days).map(([k, v]: any) => [k, v.signups])), { "2026-12-10": 2, "2026-12-11": 1 });
  assert.equal(dxb.total, 3, "the total does not change with the zone, only the day each person lands on");
  assert.deepEqual(dxb.days["2026-12-10"].leads.map((l: any) => l.id).sort(), ["c1", "c2"], "who joined on a selected day");
  // onboarding follows the signup day (c3 finished the survey but signed up on the 10th): counted there, not on a completion date
  assert.equal(utc.days["2026-12-10"].surveys, 1); assert.equal(utc.days["2026-12-09"].surveys, 1);
  assert.equal((await cal("UTC", { "x-user": "c1", "x-role": "client" })).status, 403);
  // errors are errors, never a month of zeros
  (pool as any).query = async () => { throw new Error("db down"); };
  const err = await cal("UTC"); assert.equal(err.status, 500); assert.equal(err.json.total, undefined); assert.equal(err.json.days, undefined);
  s.server.close(); await db.close(); await pool.end().catch(() => {});
});

test("old All Clients bookmark: App.tsx redirects /admin/all-clients to /admin/users, and the nav no longer shows All Clients", () => {
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  assert.match(app, /<Route path="\/admin\/all-clients">\{\(\) => <Redirect to="\/admin\/users" \/>\}<\/Route>/);
  assert.match(app, /<Route path="\/admin\/users">\{\(\) => <Guard component=\{AdminUsers\} adminOnly \/>\}<\/Route>/);
  assert.match(app, /<Route path="\/admin\/signups">\{\(\) => <Guard component=\{AdminSignups\} adminOnly \/>\}<\/Route>/);
  const nav = readFileSync(new URL("../client/src/components/layout/AdminLayout.tsx", import.meta.url), "utf8");
  assert.ok(!/All Clients/.test(nav)); assert.match(nav, /href: "\/admin\/users", label: "Users"/); assert.match(nav, /href: "\/admin\/signups", label: "Signups"/);
  assert.match(nav.match(/href: "\/admin\/clients", label: "Elite Members"[^}]*}/)![0], /Elite Members/, "Elite Members is untouched");
  const routes = readFileSync(new URL("../server/routes.ts", import.meta.url), "utf8");
  assert.match(routes, /registerUsersDirectoryRoutes\(app, \{[^}]*requireAdmin \}\)/, "the data route is registered with requireAdmin");
});

test("N2: only client rows get the legacy detail path; staff and any other role are informational (no href at all)", () => {
  assert.equal(userDetailHref({ id: "c1", role: "client" }), "/admin/clients/c1", "exact existing detail path");
  for (const role of ["admin", "staff", "", "Client", "CLIENT"]) assert.equal(userDetailHref({ id: "a1", role }), null, `role ${JSON.stringify(role)} gets no link`);
  const page = readFileSync(new URL("../client/src/pages/admin/AdminUsers.tsx", import.meta.url), "utf8");
  assert.equal((page.match(/userDetailHref\(/g) || []).length, 3, "desktop (twice) and mobile use the one helper");
  assert.ok(!page.includes("/admin/clients/"), "no hard-coded detail path in the page: it cannot drift from the helper");
  // mobile: a non-client card is a <div>, a client card is the link
  assert.match(page, /href\s*\n?\s*\? <Link href=\{href\}[^>]*>\{body\}<\/Link>\s*\n?\s*: <div [^>]*data-testid=\{`user-card-static-\$\{r\.id\}`\}>\{body\}<\/div>/);
});

test("N2: the legacy detail route, its guard and its API are unchanged by the Users split", () => {
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  assert.ok(app.includes('<Route path="/admin/clients/:id">{(p) => <Guard component={AdminClientDetail} adminOnly id={p.id} />}</Route>'));
  assert.ok(app.includes('import AdminClientDetail from "@/pages/admin/ClientDetail";'));
  const routes = readFileSync(new URL("../server/routes.ts", import.meta.url), "utf8");
  assert.match(routes, /app\.get\("\/api\/clients\/:id", requireAdmin,/);
  assert.match(routes, /app\.patch\("\/api\/clients\/:id", requireAdmin,/);
  assert.match(routes, /app\.delete\("\/api\/clients\/:id", requireAdmin,/);
  // the directory is still the only new data route, and it is admin-gated
  assert.equal((routes.match(/registerUsersDirectoryRoutes\(/g) || []).length, 1);
});

test("N2: half-hour zone boundary (Asia/Calcutta UTC+5:30): the same signup is a different local day than in UTC or Dubai", async () => {
  const { registerAdminGrowthRoutes } = await import("../server/routes/admin-growth"); const { pool } = await import("../server/storage");
  const { db, query } = await makeDb();
  await query(`INSERT INTO users(id,email,password,name,role,plan,created_at) VALUES ('c5','c5@example.invalid','x','Eli Boundary','client','free','2026-12-10T18:45:00Z')`);
  (pool as any).query = async (t: string, v?: any[]) => query(t, v);
  const s = serve(a => registerAdminGrowthRoutes(a, requireAdmin));
  const day = async (tz: string) => { const r = (await s.call(`/api/admin/lead-calendar?month=2026-12&tz=${encodeURIComponent(tz)}`)).json; return Object.keys(r.days).find(k => r.days[k].leads.some((l: any) => l.id === "c5")); };
  assert.equal(await day("UTC"), "2026-12-10"); assert.equal(await day("Asia/Dubai"), "2026-12-10", "22:45 local, still the 10th");
  assert.equal(await day("Asia/Calcutta"), "2026-12-11", "00:15 local on the 11th");
  s.server.close(); await db.close(); await pool.end().catch(() => {});
});
