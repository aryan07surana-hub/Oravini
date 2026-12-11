/**
 * B5: durable restore list + protection while the hide columns are missing.
 * Run: npx tsx --test tests/surveyHideB5.test.ts. PGlite with the real shared/schema tables, fictional rows, no network, no live DB.
 * "migrated" = the current schema. "premigration" = the same schema with the two hide columns removed (the table as it was before B3).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import express from "express";
import * as schema from "../shared/schema";
import {
  registerSurveyHideRoutes, chooseOnboardingSurveyUpsertSql, surveyHideColumnsReady, resetSurveyHideColumnsCache,
  ONBOARDING_SURVEY_UPSERT_SQL, ONBOARDING_SURVEY_UPSERT_SQL_LEGACY, SURVEY_HIDE_UNAVAILABLE_MESSAGE,
} from "../server/surveyHide/surveyHide";

type Shape = "migrated" | "premigration" | "only_hidden_at" | "only_batch_id";
async function setup(shape: Shape = "migrated", opts: { failMatching?: RegExp } = {}) {
  resetSurveyHideColumnsCache();
  const { PGlite } = await import("@electric-sql/pglite");
  const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
  const db = new PGlite();
  for (const s of await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema as any))) await db.exec(s);
  if (shape === "premigration") await db.exec(`ALTER TABLE onboarding_surveys DROP COLUMN hidden_at, DROP COLUMN hide_batch_id`);
  if (shape === "only_hidden_at") await db.exec(`ALTER TABLE onboarding_surveys DROP COLUMN hide_batch_id`);
  if (shape === "only_batch_id") await db.exec(`ALTER TABLE onboarding_surveys DROP COLUMN hidden_at`);
  const query = async (t: string, v?: any[]) => {
    if (opts.failMatching?.test(t)) throw new Error("simulated unrelated database failure");
    const r = await db.query(t, v || []); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length };
  };
  const plain = async (t: string, v?: any[]) => { const r = await db.query(t, v || []); return r.rows as any[]; };
  for (const id of ["u1", "u2", "u3", "u4"]) {
    await plain(`INSERT INTO users(id,email,password,name,role,survey_completed) VALUES ($1,$2,'x',$3,'client',true)`, [id, `${id}@example.invalid`, `Fictional ${id}`]);
    await plain(`INSERT INTO onboarding_surveys(user_id,field,follower_count,completed_at) VALUES ($1,'Fitness','1,000 – 10,000',$2)`, [id, `2026-12-0${id.slice(1)}T10:00:00Z`]);
  }
  const loadAll = async () => (await query(`SELECT os.*, u.name as user_name, u.email as user_email, u.phone as user_phone, u.plan as user_plan, u.created_at as user_created_at
       FROM onboarding_surveys os LEFT JOIN users u ON u.id = os.user_id ORDER BY os.completed_at DESC`)).rows;
  const requireAdmin = (req: any, res: any, next: any) => (req.user?.role === "admin" ? next() : res.status(403).json({ message: "Forbidden" }));
  const app = express(); app.use(express.json());
  app.use((req: any, _r, next) => { const u = req.get("x-user"); req.user = u ? { id: u, role: req.get("x-role") || "client" } : undefined; next(); });
  registerSurveyHideRoutes(app, { query, requireAdmin, loadAll });
  const server = app.listen(0); const port = (server.address() as any).port;
  const call = async (m: string, path: string, body?: any, h: any = { "x-user": "a1", "x-role": "admin" }) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: m, headers: { "content-type": "application/json", ...h }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => ({})) as any };
  };
  // The exact statement storage.saveOnboardingSurvey would run, with the same 19 parameters.
  const resave = async (userId: string, field: string) => {
    const sql = await chooseOnboardingSurveyUpsertSql(query);
    const r = await query(sql, [userId, null, field, null, null, null, null, "Beginner", "10,000 – 50,000", "$0", "Grow", null, null, null, null, null, null, null, JSON.stringify({ resaved: true })]);
    return { sql, row: r.rows[0] };
  };
  return { call, query, plain, resave, db, close: async () => { server.close(); await db.close(); } };
}
const H = "/api/admin/onboarding-surveys/hide", U = "/api/admin/onboarding-surveys/unhide";
const BATCHES = "/api/admin/onboarding-surveys/hidden-batches", RESP = "/api/admin/onboarding-surveys/responses", SHARED = "/api/admin/onboarding-surveys";

test("restore list: one entry per still-hidden batch, minimal metadata only, newest first, admin only", async () => {
  const t = await setup();
  const a = await t.call("POST", H, { userIds: ["u1", "u2"] });
  await new Promise(r => setTimeout(r, 15));
  const b = await t.call("POST", H, { userIds: ["u3"] });
  const r = await t.call("GET", BATCHES);
  assert.equal(r.status, 200); assert.equal(r.json.available, true);
  assert.deepEqual(r.json.batches.map((x: any) => [x.batchId, x.count]), [[b.json.batchId, 1], [a.json.batchId, 2]], "newest first, with counts");
  for (const x of r.json.batches) { assert.deepEqual(Object.keys(x).sort(), ["batchId", "count", "hiddenAt"]); assert.ok(!Number.isNaN(Date.parse(x.hiddenAt))); }
  const text = JSON.stringify(r.json); assert.ok(!/Fictional|example\.invalid|Fitness|u1|u2|u3/.test(text), "no names, emails, answers or user ids");
  assert.equal((await t.call("GET", BATCHES, undefined, { "x-user": "c1", "x-role": "client" })).status, 403);
  assert.equal((await t.call("GET", BATCHES, undefined, {})).status, 403);
  await t.close();
});

test("restoring one listed batch restores exactly that batch; the other hidden batch is unchanged and stays listed", async () => {
  const t = await setup();
  const a = await t.call("POST", H, { userIds: ["u1", "u2"] });
  const b = await t.call("POST", H, { userIds: ["u3"] });
  const before = await t.plain(`SELECT user_id, hidden_at, hide_batch_id FROM onboarding_surveys WHERE user_id IN ('u3') `);
  const u = await t.call("POST", U, { batchId: a.json.batchId });
  assert.equal(u.json.restoredCount, 2);
  const left = await t.call("GET", BATCHES); assert.deepEqual(left.json.batches.map((x: any) => x.batchId), [b.json.batchId]);
  assert.deepEqual(await t.plain(`SELECT user_id, hidden_at, hide_batch_id FROM onboarding_surveys WHERE user_id IN ('u3')`), before, "the other batch's rows are byte-for-byte unchanged");
  assert.deepEqual((await t.call("GET", RESP)).json.map((x: any) => x.user_id).sort(), ["u1", "u2", "u4"]);
  assert.equal((await t.plain(`SELECT count(*)::int AS n FROM users WHERE survey_completed = true`))[0].n, 4, "no onboarding change");
  await t.close();
});

test("restore list ignores rows with no batch id and never offers a bulk restore", async () => {
  const t = await setup();
  await t.plain(`UPDATE onboarding_surveys SET hidden_at = now() WHERE user_id = 'u4'`); // hidden by hand, no batch
  assert.deepEqual((await t.call("GET", BATCHES)).json.batches, []);
  assert.equal((await t.call("POST", U, { all: true })).status, 400, "unhide still needs one batchId");
  await t.close();
});

for (const shape of ["premigration", "only_hidden_at", "only_batch_id"] as const) {
  test(`columns missing (${shape}): ordinary onboarding resubmission still works with the original statement`, async () => {
    const t = await setup(shape);
    assert.equal(await surveyHideColumnsReady(t.query), false);
    const before = (await t.plain(`SELECT completed_at FROM onboarding_surveys WHERE user_id='u2'`))[0].completed_at;
    const { sql, row } = await t.resave("u2", "Cooking");
    assert.equal(sql, ONBOARDING_SURVEY_UPSERT_SQL_LEGACY);
    assert.ok(!/hidden_at|hide_batch_id/.test(sql), "legacy statement never names a hide column");
    assert.equal(row.field, "Cooking"); assert.equal(row.answers.resaved, true); assert.ok(new Date(row.completed_at) > new Date(before));
    // a brand-new respondent (insert path) works too
    await t.plain(`INSERT INTO users(id,email,password,name,role) VALUES ('u9','u9@example.invalid','x','Fictional u9','client')`);
    const ins = await t.resave("u9", "Travel"); assert.equal(ins.row.user_id, "u9");
    assert.equal((await t.plain(`SELECT count(*)::int AS n FROM onboarding_surveys`))[0].n, 5);
    await t.close();
  });

  test(`columns missing (${shape}): shared survey list unchanged, Responses page shows every row, hide and restore say unavailable and change nothing`, async () => {
    const t = await setup(shape);
    const shared = await t.call("GET", SHARED); assert.equal(shared.status, 200); assert.deepEqual(shared.json.map((x: any) => x.user_id).sort(), ["u1", "u2", "u3", "u4"]);
    const resp = await t.call("GET", RESP); assert.equal(resp.status, 200); assert.equal(resp.json.length, 4, "no filter on a column that does not exist, and no error");
    const batches = await t.call("GET", BATCHES); assert.equal(batches.status, 200); assert.equal(batches.json.available, false); assert.equal(batches.json.message, SURVEY_HIDE_UNAVAILABLE_MESSAGE); assert.deepEqual(batches.json.batches, []);
    const snapshot = JSON.stringify(await t.plain(`SELECT * FROM onboarding_surveys ORDER BY user_id`));
    for (const [path, body] of [[H, { userIds: ["u1"] }], [H, { all: true }], [U, { batchId: "11111111-1111-1111-1111-111111111111" }]] as const) {
      const r = await t.call("POST", path, body); assert.equal(r.status, 503); assert.equal(r.json.message, SURVEY_HIDE_UNAVAILABLE_MESSAGE);
    }
    assert.equal(JSON.stringify(await t.plain(`SELECT * FROM onboarding_surveys ORDER BY user_id`)), snapshot, "no row changed");
    await t.close();
  });
}

test("migrated: B4's atomic resubmission is used and still clears the hide stamp in the same statement", async () => {
  const t = await setup("migrated");
  assert.equal(await surveyHideColumnsReady(t.query), true);
  const h = await t.call("POST", H, { userIds: ["u1", "u2"] });
  const { sql, row } = await t.resave("u2", "Cooking");
  assert.equal(sql, ONBOARDING_SURVEY_UPSERT_SQL);
  assert.equal(row.hidden_at, null); assert.equal(row.hide_batch_id, null); assert.equal(row.field, "Cooking");
  const left = await t.call("GET", BATCHES); assert.deepEqual(left.json.batches.map((x: any) => [x.batchId, x.count]), [[h.json.batchId, 1]], "only u1 is still in the batch");
  await t.close();
});

test("a late migration is noticed without a restart: unavailable first, then available once both columns exist", async () => {
  const t = await setup("premigration");
  assert.equal((await t.call("GET", BATCHES)).json.available, false);
  assert.equal((await t.resave("u1", "A")).sql, ONBOARDING_SURVEY_UPSERT_SQL_LEGACY);
  await t.db.exec(`ALTER TABLE onboarding_surveys ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMP, ADD COLUMN IF NOT EXISTS hide_batch_id VARCHAR`);
  assert.equal((await t.call("GET", BATCHES)).json.available, true);
  assert.equal((await t.resave("u1", "B")).sql, ONBOARDING_SURVEY_UPSERT_SQL);
  const h = await t.call("POST", H, { userIds: ["u1"] }); assert.equal(h.status, 200);
  await t.close();
});

test("unrelated database errors are not swallowed or turned into 'unavailable'", async () => {
  // 1. the column check itself fails: the error propagates, no silent fallback to either statement
  const a = await setup("migrated", { failMatching: /information_schema/ });
  await assert.rejects(() => chooseOnboardingSurveyUpsertSql(a.query), /simulated unrelated database failure/);
  const r1 = await a.call("GET", BATCHES); assert.equal(r1.status, 500); assert.notEqual(r1.json.available, false);
  assert.equal((await a.call("POST", H, { userIds: ["u1"] })).status, 500);
  assert.equal((await a.call("GET", RESP)).status, 500);
  await a.close();
  // 2. the upsert itself fails (here: NOT NULL violation on user_id): propagates, does not fall back to the legacy statement
  const b = await setup("migrated");
  await assert.rejects(() => b.resave(null as any, "X"), /null value|violates not-null|user_id/i);
  // 3. a failing hidden-batches read on a migrated table is a 500, not "unavailable"
  const c = await setup("migrated", { failMatching: /GROUP BY hide_batch_id/ });
  const r3 = await c.call("GET", BATCHES); assert.equal(r3.status, 500); assert.ok(!r3.json.available);
  await b.close(); await c.close();
});

test("storage.saveOnboardingSurvey picks its statement through the column check (guard against drifting back to a fixed statement)", () => {
  const src = readFileSync(new URL("../server/storage.ts", import.meta.url), "utf8");
  assert.match(src, /chooseOnboardingSurveyUpsertSql\(/); assert.ok(!/\bONBOARDING_SURVEY_UPSERT_SQL\b/.test(src.replace(/ONBOARDING_SURVEY_UPSERT_SQL_LEGACY/g, "")), "storage never hard-codes the hide-aware statement");
});
