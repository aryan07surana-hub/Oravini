/** Run: npm test. PGlite only: no real database is touched. */
import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { DM_LEADS_ADD_COLUMN_SQL, ensureDmLeadsColumns, makeListDmLeadsHandler, selectDmLeads } from "../server/dmLeads";

const silent = { log: () => {}, warn: () => {}, error: () => {} };
// The table as production has it: the original March 2026 columns, no email/phone/lead_score/...
const OLD_TABLE = `CREATE TABLE users (id VARCHAR PRIMARY KEY);
  CREATE TABLE dm_leads (id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(), client_id VARCHAR NOT NULL, name TEXT NOT NULL,
    instagram_handle VARCHAR, status VARCHAR NOT NULL DEFAULT 'new', notes TEXT, last_contact_at TIMESTAMP, follow_up_date TIMESTAMP,
    source VARCHAR, created_at TIMESTAMP DEFAULT NOW(), updated_at TIMESTAMP DEFAULT NOW());
  INSERT INTO users VALUES ('u1'), ('adm');
  INSERT INTO dm_leads (client_id, name, instagram_handle) VALUES ('u1', 'Ann', '@ann');`;

async function setup() {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const pg = new PGlite();
  await pg.exec(OLD_TABLE);
  const db = drizzle(pg);
  const q = { query: (sql: string) => pg.exec(sql) };
  const cols = async () => (await pg.query<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_name='dm_leads' ORDER BY ordinal_position`)).rows.map((r) => r.column_name);
  const app = express();
  app.use((req: any, _res, next) => { req.user = { id: String(req.get("x-user") || "u1"), role: req.get("x-user") === "adm" ? "admin" : "client" }; next(); });
  app.get("/api/dm/leads", makeListDmLeadsHandler((id) => selectDmLeads(db, id, silent)));
  const server = createServer(app); await new Promise<void>((r) => server.listen(0, r));
  const get = (user = "u1", qs = "") => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/dm/leads${qs}`, { headers: { "x-user": user } });
  return { pg, db, q, cols, get, close: () => server.close() };
}

test("sanity: a DB without email makes the plain drizzle select fail with 42703 (the production bug)", async () => {
  const t = await setup();
  const { dmLeads } = await import("../shared/schema");
  await assert.rejects(t.db.select().from(dmLeads), (e: any) => { assert.equal(e.code ?? e.cause?.code, "42703"); return true; });
  t.close();
});

test("fallback: missing columns do not 500 the Leads tab; base data still returned, error is logged", async () => {
  const t = await setup();
  const logged: any[] = [];
  const rows: any = await selectDmLeads(t.db, "u1", { ...silent, error: (...a: any[]) => logged.push(a) });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "Ann");
  assert.equal(rows[0].email, null);
  assert.equal(rows[0].isOptedOut, false);
  assert.equal(logged.length, 1, "must log, not hide");
  assert.equal((await t.get()).status, 200);
  t.close();
});

test("bootstrap adds the missing columns; endpoint returns 200 with the full shape", async () => {
  const t = await setup();
  assert.ok(!(await t.cols()).includes("email"));
  assert.equal(await ensureDmLeadsColumns(t.q, silent), true);
  const c = await t.cols();
  for (const n of ["email", "phone", "lead_score", "lead_score_reason", "is_opted_out"]) assert.ok(c.includes(n), n);
  await t.pg.exec(`UPDATE dm_leads SET email='a@b.co', is_opted_out=true`);
  const res = await t.get();
  assert.equal(res.status, 200);
  const body: any = await res.json();
  assert.equal(body[0].email, "a@b.co");
  assert.equal(body[0].isOptedOut, true);
  const adm = await t.get("adm");
  assert.equal(adm.status, 200);
  t.close();
});

test("bootstrap is idempotent: second run is a no-op, data and columns unchanged", async () => {
  const t = await setup();
  await ensureDmLeadsColumns(t.q, silent);
  await t.pg.exec(`UPDATE dm_leads SET email='keep@me.co', lead_score=7`);
  const before = await t.cols();
  assert.equal(await ensureDmLeadsColumns(t.q, silent), true);
  assert.deepEqual(await t.cols(), before);
  const r = await t.pg.query<any>(`SELECT email, lead_score, is_opted_out FROM dm_leads`);
  assert.deepEqual(r.rows, [{ email: "keep@me.co", lead_score: 7, is_opted_out: false }]);
  t.close();
});

test("bootstrap never throws: a failing DB is logged and reported as false", async () => {
  const logged: any[] = [];
  const ok = await ensureDmLeadsColumns({ query: async () => { throw new Error("boom"); } }, { ...silent, error: (...a: any[]) => logged.push(a) });
  assert.equal(ok, false);
  assert.equal(logged.length, 1);
});

test("bootstrap SQL is additive only", () => {
  for (const s of DM_LEADS_ADD_COLUMN_SQL) {
    assert.match(s, /^ALTER TABLE dm_leads ADD COLUMN IF NOT EXISTS /);
    assert.doesNotMatch(s, /DROP|ALTER COLUMN|UPDATE|DELETE|TYPE/i);
  }
  assert.equal(DM_LEADS_ADD_COLUMN_SQL.length, 5);
});
