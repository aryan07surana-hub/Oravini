/** Run: npx tsx --test tests/surveyHide.test.ts. PGlite loaded with the real shared/schema tables, fictional rows, no network and no live DB. */
import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import * as schema from "../shared/schema";
import { registerSurveyHideRoutes, ONBOARDING_SURVEY_UPSERT_SQL } from "../server/surveyHide/surveyHide";
import { groupByDay, countInRange } from "../client/src/lib/surveyCalendar";

async function setup() {
  const { PGlite } = await import("@electric-sql/pglite");
  const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
  const db = new PGlite();
  for (const s of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema as any))) await db.exec(s);
  const query = async (t: string, v?: any[]) => { const r = await db.query(t, v || []); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
  for (const [id, done] of [["u1", true], ["u2", true], ["u3", true]] as const) {
    await query(`INSERT INTO users(id,email,password,name,role,survey_completed) VALUES ($1,$2,'x',$3,'client',$4)`, [id, `${id}@example.invalid`, `Fictional ${id}`, done]);
    await query(`INSERT INTO onboarding_surveys(user_id,field,follower_count,completed_at) VALUES ($1,'Fitness','1,000 – 10,000',$2)`, [id, `2026-12-0${id.slice(1)}T10:00:00Z`]);
  }
  // Same statement as storage.getAllOnboardingSurveys(), which the shared route (Lead Heat Map etc.) calls unchanged.
  const loadAll = async () => (await query(`SELECT os.*, u.name as user_name, u.email as user_email, u.phone as user_phone, u.plan as user_plan, u.created_at as user_created_at
       FROM onboarding_surveys os
       LEFT JOIN users u ON u.id = os.user_id
       ORDER BY os.completed_at DESC`)).rows;
  const requireAdmin = (req: any, res: any, next: any) => (req.user?.role === "admin" ? next() : res.status(403).json({ message: "Forbidden" }));
  const mount = () => {
    const app = express(); app.use(express.json());
    app.use((req: any, _r, next) => { const u = req.get("x-user"); req.user = u ? { id: u, role: req.get("x-role") || "client" } : undefined; next(); });
    registerSurveyHideRoutes(app, { query, requireAdmin, loadAll });
    const server = app.listen(0); const port = (server.address() as any).port;
    const call = async (m: string, path: string, body?: any, h: any = { "x-user": "a1", "x-role": "admin" }) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: m, headers: { "content-type": "application/json", ...h }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => ({})) as any }; };
    return { server, call };
  };
  let cur = mount(); const servers = [cur.server];
  const call = (...a: Parameters<typeof cur.call>) => cur.call(...a);
  const visible = async () => (await call("GET", "/api/admin/onboarding-surveys/responses")).json.map((r: any) => r.user_id).sort();
  const heatMapIds = async () => (await call("GET", "/api/admin/onboarding-surveys")).json.map((r: any) => r.user_id).sort();
  // A brand-new app instance on the same database: nothing held in memory survives, only what is stored.
  const restart = () => { cur.server.close(); cur = mount(); servers.push(cur.server); };
  const raw = async () => (await query(`SELECT user_id, hidden_at, hide_batch_id FROM onboarding_surveys ORDER BY user_id`)).rows;
  return { call, query, visible, heatMapIds, restart, raw, close: () => { servers.forEach(x => x.close()); return db.close(); } };
}
const H = "/api/admin/onboarding-surveys/hide", U = "/api/admin/onboarding-surveys/unhide";

test("hide one: leaves the list, the row is still stored, onboarding state is untouched, undo restores it", async () => {
  const t = await setup();
  assert.deepEqual(await t.visible(), ["u1", "u2", "u3"]);
  const h = await t.call("POST", H, { userIds: ["u2"] });
  assert.equal(h.status, 200); assert.equal(h.json.hiddenCount, 1); assert.ok(h.json.batchId);
  assert.deepEqual(await t.visible(), ["u1", "u3"]);
  const stored = await t.raw(); assert.equal(stored.length, 3, "all rows still present"); assert.ok(stored.find(r => r.user_id === "u2").hidden_at);
  assert.equal((await t.query(`SELECT count(*)::int AS n FROM onboarding_surveys WHERE user_id='u2' AND field='Fitness'`)).rows[0].n, 1, "answers kept");
  assert.equal((await t.query(`SELECT count(*)::int AS n FROM users WHERE survey_completed = true`)).rows[0].n, 3, "onboarding completion untouched");
  const u = await t.call("POST", U, { batchId: h.json.batchId });
  assert.equal(u.status, 200); assert.equal(u.json.restoredCount, 1);
  assert.deepEqual(await t.visible(), ["u1", "u2", "u3"]);
  assert.ok((await t.raw()).every(r => r.hidden_at === null && r.hide_batch_id === null));
  await t.close();
});

test("hide all, then undo restores exactly the rows that operation hid (not rows hidden earlier by another operation)", async () => {
  const t = await setup();
  const one = await t.call("POST", H, { userIds: ["u1"] });
  const all = await t.call("POST", H, { all: true });
  assert.equal(all.json.hiddenCount, 2); assert.deepEqual([...all.json.userIds].sort(), ["u2", "u3"]);
  assert.deepEqual(await t.visible(), []);
  assert.equal((await t.query(`SELECT count(*)::int AS n FROM onboarding_surveys`)).rows[0].n, 3);
  const undoAll = await t.call("POST", U, { batchId: all.json.batchId });
  assert.equal(undoAll.json.restoredCount, 2);
  assert.deepEqual(await t.visible(), ["u2", "u3"], "u1 stays hidden: it belongs to the earlier operation");
  assert.equal((await t.call("POST", U, { batchId: all.json.batchId })).status, 404, "a second undo of the same batch reports nothing to restore");
  assert.equal((await t.call("POST", U, { batchId: one.json.batchId })).json.restoredCount, 1);
  assert.deepEqual(await t.visible(), ["u1", "u2", "u3"]);
  await t.close();
});

test("a later re-hide of a restored row is a new batch; the old batch id no longer touches it", async () => {
  const t = await setup();
  const b1 = await t.call("POST", H, { userIds: ["u3"] });
  await t.call("POST", U, { batchId: b1.json.batchId });
  const b2 = await t.call("POST", H, { userIds: ["u3"] });
  assert.notEqual(b1.json.batchId, b2.json.batchId);
  assert.equal((await t.call("POST", U, { batchId: b1.json.batchId })).status, 404);
  assert.deepEqual(await t.visible(), ["u1", "u2"]);
  await t.close();
});

test("hidden responses are excluded from the calendar counts", async () => {
  const t = await setup();
  const dec = ["2026-12-01", "2026-12-02", "2026-12-03"];
  const counted = async () => { const rows = (await t.call("GET", "/api/admin/onboarding-surveys/responses")).json; return countInRange(groupByDay(rows, "UTC"), dec); };
  assert.equal(await counted(), 3);
  await t.call("POST", H, { userIds: ["u1", "u2"] });
  assert.equal(await counted(), 1);
  await t.close();
});

test("errors are reported, never silent: unknown / already hidden / nothing to hide / bad input", async () => {
  const t = await setup();
  assert.equal((await t.call("POST", H, { userIds: ["nope"] })).status, 404);
  await t.call("POST", H, { userIds: ["u1"] });
  assert.equal((await t.call("POST", H, { userIds: ["u1"] })).status, 404, "already hidden");
  await t.call("POST", H, { all: true });
  assert.equal((await t.call("POST", H, { all: true })).status, 409, "nothing left to hide");
  assert.equal((await t.call("POST", H, {})).status, 400);
  assert.equal((await t.call("POST", H, { all: true, userIds: ["u1"] })).status, 400);
  assert.equal((await t.call("POST", U, { batchId: "x" })).status, 400);
  await t.close();
});

test("non-admin and signed-out callers are forbidden and nothing changes", async () => {
  const t = await setup();
  for (const h of [{}, { "x-user": "u1" }]) {
    assert.equal((await t.call("GET", "/api/admin/onboarding-surveys", undefined, h)).status, 403);
    assert.equal((await t.call("GET", "/api/admin/onboarding-surveys/responses", undefined, h)).status, 403);
    assert.equal((await t.call("POST", H, { all: true }, h)).status, 403);
    assert.equal((await t.call("POST", U, { batchId: "00000000-0000-0000-0000-000000000000" }, h)).status, 403);
  }
  assert.deepEqual(await t.visible(), ["u1", "u2", "u3"]);
  assert.ok((await t.raw()).every(r => r.hidden_at === null));
  await t.close();
});

test("page scope: a hidden response leaves the Responses page but stays in the shared list the Lead Heat Map reads", async () => {
  const t = await setup();
  await t.call("POST", H, { userIds: ["u2"] });
  assert.deepEqual(await t.visible(), ["u1", "u3"], "hidden on the Responses page");
  assert.deepEqual(await t.heatMapIds(), ["u1", "u2", "u3"], "still present in the heat map's data path");
  await t.call("POST", H, { all: true });
  assert.deepEqual(await t.visible(), []);
  assert.deepEqual(await t.heatMapIds(), ["u1", "u2", "u3"], "Clear All does not change what other views see");
  const row = (await t.call("GET", "/api/admin/onboarding-surveys")).json.find((r: any) => r.user_id === "u2");
  assert.equal(row.field, "Fitness"); assert.equal(row.user_email, "u2@example.invalid", "same joined fields as before hiding");
  assert.equal((await t.call("GET", "/api/admin/onboarding-surveys", undefined, { "x-user": "u1" })).status, 403, "shared route stays admin-only");
  await t.close();
});

test("durable: hidden state survives a full restart (new app instance, same database); Undo works after it too", async () => {
  const t = await setup();
  const h = await t.call("POST", H, { userIds: ["u1", "u3"] });
  t.restart();
  assert.deepEqual(await t.visible(), ["u2"], "list is the same after a restart");
  assert.deepEqual(await t.heatMapIds(), ["u1", "u2", "u3"]);
  const u = await t.call("POST", U, { batchId: h.json.batchId });
  assert.equal(u.json.restoredCount, 2);
  t.restart();
  assert.deepEqual(await t.visible(), ["u1", "u2", "u3"]);
  await t.close();
});

const resave = (t: any, id: string, field: string) => t.query(ONBOARDING_SURVEY_UPSERT_SQL, [id, null, field, null, null, null, null, null, "10,000 – 50,000", null, null, null, null, null, null, null, null, null, JSON.stringify({ resaved: true })]);

test("resaving the survey brings a hidden response back with the NEW answers; other hidden rows stay hidden", async () => {
  const t = await setup();
  const h = await t.call("POST", H, { userIds: ["u1", "u2"] });
  const before = (await t.query(`SELECT completed_at FROM onboarding_surveys WHERE user_id='u2'`)).rows[0].completed_at;
  await resave(t, "u2", "Cooking");
  assert.deepEqual(await t.visible(), ["u2", "u3"], "u2 is visible again, u1 is still hidden");
  const row = (await t.query(`SELECT field, follower_count, hidden_at, hide_batch_id, completed_at, answers FROM onboarding_surveys WHERE user_id='u2'`)).rows[0];
  assert.equal(row.field, "Cooking"); assert.equal(row.follower_count, "10,000 – 50,000"); assert.equal(row.hidden_at, null); assert.equal(row.hide_batch_id, null);
  assert.ok(new Date(row.completed_at) > new Date(before), "the date moved forward, as before hiding existed");
  assert.equal(row.answers.resaved, true);
  assert.equal((await t.query(`SELECT count(*)::int AS n FROM onboarding_surveys`)).rows[0].n, 3, "still one row per user");
  // Undo of the original batch now restores only what is still in it (u1) and does not touch the resaved row.
  const u = await t.call("POST", U, { batchId: h.json.batchId });
  assert.equal(u.status, 200); assert.equal(u.json.restoredCount, 1); assert.deepEqual(u.json.userIds, ["u1"]);
  assert.deepEqual(await t.visible(), ["u1", "u2", "u3"]);
  await t.close();
});

test("resaving a response that was never hidden behaves exactly as before", async () => {
  const t = await setup();
  await resave(t, "u3", "Music");
  const row = (await t.query(`SELECT field, hidden_at, hide_batch_id FROM onboarding_surveys WHERE user_id='u3'`)).rows[0];
  assert.equal(row.field, "Music"); assert.equal(row.hidden_at, null); assert.equal(row.hide_batch_id, null);
  assert.deepEqual(await t.visible(), ["u1", "u2", "u3"]);
  await t.close();
});
