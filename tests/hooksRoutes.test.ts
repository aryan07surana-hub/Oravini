import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { registerHooksRoutes } from "../server/routes/hooks";
import { extractReportHooks, normalizeHookType, upsertReportHooks } from "../server/hooksLibrary";

const DDL = `
CREATE TYPE hook_type AS ENUM ('curiosity','authority','storytelling','controversy','pain_point','education','proof','question');
CREATE TYPE platform AS ENUM ('instagram','youtube');
CREATE TABLE hook_library (
  id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(), hook TEXT NOT NULL, hook_type hook_type NOT NULL, platform platform NOT NULL,
  niche TEXT NOT NULL, viral_score REAL NOT NULL DEFAULT 0, avg_views INTEGER NOT NULL DEFAULT 0, avg_engagement REAL NOT NULL DEFAULT 0,
  usage_count INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT 'user_content', created_at TIMESTAMP DEFAULT NOW());`;

async function setup(userNiche: string | null = null) {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(DDL);
  const query = async (t: string, v?: any[]) => { const r = await db.query(t, v || []); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
  const app = express(); app.use(express.json());
  app.use((req: any, _r, next) => { const u = req.get("x-user"); req.user = u ? { id: u } : undefined; next(); });
  registerHooksRoutes(app, (req: any, res, next) => (req.user ? next() : res.status(401).json({ error: "no" })), { query, getUserNiche: async () => userNiche });
  const server = app.listen(0); const port = (server.address() as any).port;
  const call = async (m: string, path: string) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: m, headers: { "x-user": "u1" } }); return { status: r.status, json: await r.json().catch(() => ({})) as any }; };
  const seed = (hook: string, niche: string, score: number, usage = 0, platform = "instagram", type = "curiosity") =>
    query(`INSERT INTO hook_library(hook,hook_type,platform,niche,viral_score,usage_count) VALUES($1,$2::hook_type,$3::platform,$4,$5,$6)`, [hook, type, platform, niche, score, usage]);
  return { call, query, seed, close: () => { server.close(); return db.close(); } };
}

test("report hooks map to rows: types normalised, junk dropped, viral DNA match scores higher", () => {
  const rows = extractReportHooks({
    hookLibrary: [
      { hook: "Nobody tells you this about reach", type: "curiosity" },
      { hook: "I lost 10k followers in a week", type: "pain-point" },
      { hook: "I lost 10k followers in a week", type: "pain-point" }, // dup in report
      { hook: "short", type: "curiosity" },
      { hook: "Why does nobody post at 6am?", type: "weird-new-type" },
      { hook: "   ", type: "authority" },
    ],
    viralDNA: [{ rank: 1, views: 120000, hook: "nobody tells you this about  reach" }],
  }, "fitness");
  assert.equal(rows.length, 3);
  assert.equal(rows[0].viralScore, 9.5); assert.equal(rows[0].avgViews, 120000);
  assert.equal(rows[1].hookType, "pain_point"); assert.equal(rows[1].viralScore, 6);
  assert.equal(rows[2].hookType, "question"); // unknown type + trailing "?"
  assert.ok(rows.every(r => r.source === "ai_generated" && r.platform === "instagram" && r.niche === "fitness"));
  assert.deepEqual(extractReportHooks({}, "x"), []);
  assert.equal(normalizeHookType("Story"), "storytelling");
});

test("ranking: viralScore desc, then usageCount desc, capped at 50", async () => {
  const t = await setup();
  await t.seed("low score", "n", 3, 100); await t.seed("top", "n", 9, 0); await t.seed("tie high use", "n", 7, 5); await t.seed("tie low use", "n", 7, 1);
  const r = await t.call("GET", "/api/hooks");
  assert.deepEqual(r.json.hooks.map((h: any) => h.hook), ["top", "tie high use", "tie low use", "low score"]);
  assert.equal(typeof r.json.hooks[0].viralScore, "number"); assert.ok("avgViews" in r.json.hooks[0]);
  for (let i = 0; i < 60; i++) await t.seed(`bulk ${i}`, "n", 5);
  assert.equal((await t.call("GET", "/api/hooks")).json.hooks.length, 50);
  await t.close();
});
test("user's niche first, niche/platform filters, bad platform rejected", async () => {
  const t = await setup("fitness");
  await t.seed("finance big", "finance", 9.5); await t.seed("fitness small", "Fitness", 4); await t.seed("yt fitness", "fitness", 8, 0, "youtube");
  const all = (await t.call("GET", "/api/hooks")).json;
  assert.equal(all.hooks[0].hook, "yt fitness"); assert.equal(all.hooks[1].hook, "fitness small"); assert.equal(all.hooks[2].hook, "finance big");
  assert.deepEqual((await t.call("GET", "/api/hooks?niche=finan")).json.hooks.map((h: any) => h.hook), ["finance big"]);
  assert.deepEqual((await t.call("GET", "/api/hooks?platform=youtube")).json.hooks.map((h: any) => h.hook), ["yt fitness"]);
  assert.equal((await t.call("GET", "/api/hooks?platform=tiktok")).status, 400);
  await t.close();
});
test("empty state returns an empty list, not an error", async () => {
  const t = await setup();
  const r = await t.call("GET", "/api/hooks");
  assert.equal(r.status, 200); assert.deepEqual(r.json.hooks, []);
  await t.close();
});
test("upsert: new hooks inserted; duplicate (same text+niche) keeps max score and bumps usage; other niche is separate", async () => {
  const t = await setup();
  const q = t.query as any;
  const report = (score: number) => ({ hookLibrary: [{ hook: "Nobody tells you this about reach", type: "curiosity" }], viralDNA: score ? [{ rank: 1, views: 5000, hook: "Nobody tells you this about reach" }] : [] });
  assert.deepEqual(await upsertReportHooks(q, report(0), "fitness"), { inserted: 1, bumped: 0 });
  assert.deepEqual(await upsertReportHooks(q, report(1), "fitness"), { inserted: 0, bumped: 1 }); // score 9.5 > 6
  assert.deepEqual(await upsertReportHooks(q, report(0), "fitness"), { inserted: 0, bumped: 1 }); // lower score must not reduce it
  let rows = (await q(`SELECT * FROM hook_library`)).rows;
  assert.equal(rows.length, 1); assert.equal(rows[0].viral_score, 9.5); assert.equal(rows[0].usage_count, 2); assert.equal(rows[0].avg_views, 5000); assert.equal(rows[0].source, "ai_generated");
  await upsertReportHooks(q, report(0), "finance");
  assert.equal((await q(`SELECT * FROM hook_library`)).rows.length, 2);
  // concurrent identical saves must not create duplicates
  await Promise.all([upsertReportHooks(q, report(0), "travel"), upsertReportHooks(q, report(0), "travel")]);
  assert.equal((await q(`SELECT * FROM hook_library WHERE niche='travel'`)).rows.length, 1);
  await t.close();
});
test("use increments usageCount; unknown / malformed ids handled", async () => {
  const t = await setup();
  await t.seed("copy me", "n", 8);
  const id = (await t.call("GET", "/api/hooks")).json.hooks[0].id;
  const a = await t.call("POST", `/api/hooks/${id}/use`); assert.equal(a.json.usageCount, 1);
  const b = await t.call("POST", `/api/hooks/${id}/use`); assert.equal(b.json.usageCount, 2);
  assert.equal((await t.call("GET", "/api/hooks")).json.hooks[0].usageCount, 2);
  assert.equal((await t.call("POST", "/api/hooks/00000000-0000-0000-0000-000000000000/use")).status, 404);
  assert.equal((await t.call("POST", "/api/hooks/not-a-uuid/use")).status, 400);
  await t.close();
});
