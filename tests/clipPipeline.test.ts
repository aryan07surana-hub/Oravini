/** Run: npm test. Uses PGlite (real Postgres in WASM) for the DB-touching tests; no network. */
import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { capsForPlan, planSlots, validateClips, youtubeMeta } from "../server/clipPipeline/plan";
import { registerClipPipelineRoutes } from "../server/clipPipeline/routes";
import { youtubePublisher } from "../server/clipPipeline/publishers";

test("caps fail closed for unknown/free plans", () => {
  assert.equal(capsForPlan(undefined).maxClipsPerBatch, 0);
  assert.equal(capsForPlan("mystery").maxClipsPerBatch, 0);
  assert.equal(capsForPlan("growth").maxClipsPerBatch, 10);
});
test("validateClips enforces batch, monthly and length limits", () => {
  const c = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `c${i}`, startSeconds: 0, endSeconds: 30 }));
  const g = capsForPlan("growth");
  assert.equal(validateClips(c(10), g, 0), null);
  assert.match(validateClips(c(11), g, 0)!, /per batch/);
  assert.match(validateClips(c(5), g, 28)!, /monthly/);
  assert.match(validateClips([{ title: "x", startSeconds: 0, endSeconds: 181 }], g, 0)!, /length/);
  assert.match(validateClips(c(1), capsForPlan("free"), 0)!, /does not include/);
});
test("planSlots is strictly increasing and starts after now", () => {
  const from = new Date("2026-12-03T14:00:00Z");
  const s = planSlots(5, from, { perDay: 2 });
  assert.equal(s.length, 5);
  assert.ok(s[0] > from);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] > s[i - 1]);
  assert.equal(s[0].toISOString(), "2026-12-03T17:00:00.000Z");
});
test("youtubeMeta caps title and adds #Shorts once", () => {
  const m = youtubeMeta({ title: "a".repeat(200), hook: null, caption: "hi" });
  assert.ok(m.title.length <= 100 && m.title.endsWith("#Shorts"));
  assert.equal(youtubeMeta({ title: "x #Shorts" }).title, "x #Shorts");
});

async function setup(planId: string | null = "growth") {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(`CREATE TABLE users (id VARCHAR PRIMARY KEY); INSERT INTO users VALUES ('u1'),('u2');`);
  const query = async (t: string, v?: any[]) => { if (!v) { await db.exec(t); return { rows: [] as any[], rowCount: 0 }; } const r = await db.query(t, v); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
  const created: any[] = [];
  const app = express(); app.use(express.json());
  app.use((req: any, _res, next) => { req.user = { id: req.get("x-user") || "u1" }; req.isAuthenticated = () => req.get("x-anon") !== "1"; next(); });
  await registerClipPipelineRoutes(app, {
    query, env: { CLIP_PIPELINE_ENABLED: "true" } as any, getPlanId: async () => planId,
    now: () => new Date("2026-12-03T14:00:00Z"),
    publishers: [youtubePublisher({ createScheduledYoutubePost: async (row) => { created.push(row); return { id: `yt${created.length}` }; } })],
  });
  const server = app.listen(0); const port = (server.address() as any).port;
  const call = async (method: string, path: string, body?: any, headers: any = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "content-type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json() };
  };
  return { call, created, query, close: () => { server.close(); } };
}
const clips = [0, 1, 2].map(i => ({ title: `Clip ${i}`, startSeconds: i * 60, endSeconds: i * 60 + 30, clipUrl: `https://cdn.example.com/c${i}.mp4` }));

test("disabled flag registers nothing", async () => {
  const app = express(); await registerClipPipelineRoutes(app, { query: async () => { throw new Error("no db"); }, publishers: [], getPlanId: async () => "pro", env: {} as any });
  assert.equal((app as any)._router?.stack?.filter((l: any) => l.route).length ?? 0, 0);
});
test("auth required; free plan rejected", async () => {
  const s = await setup("free");
  assert.equal((await s.call("POST", "/api/clip-pipeline/batches", { clips }, { "x-anon": "1" })).status, 401);
  assert.equal((await s.call("POST", "/api/clip-pipeline/batches", { clips })).status, 400);
  s.close();
});
test("create -> edit -> approve schedules each clip once; second approve is rejected", async () => {
  const s = await setup();
  const b = await s.call("POST", "/api/clip-pipeline/batches", { clips });
  assert.equal(b.status, 201);
  assert.equal(s.created.length, 0, "nothing scheduled before approve");
  const got = await s.call("GET", `/api/clip-pipeline/batches/${b.json.id}`);
  const it = got.json.items[0];
  assert.equal((await s.call("PATCH", `/api/clip-pipeline/items/${it.id}`, { hook: "Stop doing this" })).status, 200);
  const a = await s.call("POST", `/api/clip-pipeline/batches/${b.json.id}/approve`, {});
  assert.deepEqual(a.json, { scheduled: 3, failed: 0 });
  assert.equal(s.created.length, 3);
  assert.match(s.created[0].title, /^Stop doing this #Shorts$/);
  assert.equal((await s.call("POST", `/api/clip-pipeline/batches/${b.json.id}/approve`, {})).status, 409);
  assert.equal(s.created.length, 3, "no double scheduling");
  assert.equal((await s.call("PATCH", `/api/clip-pipeline/items/${it.id}`, { hook: "late" })).status, 409, "approved batch is immutable");
  s.close();
});
test("approve with a missing clip url reverts to draft and schedules nothing", async () => {
  const s = await setup();
  const b = await s.call("POST", "/api/clip-pipeline/batches", { clips: [{ title: "x", startSeconds: 0, endSeconds: 20 }] });
  const a = await s.call("POST", `/api/clip-pipeline/batches/${b.json.id}/approve`, {});
  assert.equal(a.status, 400); assert.equal(s.created.length, 0);
  const again = await s.call("GET", `/api/clip-pipeline/batches/${b.json.id}`);
  assert.equal(again.json.batch.status, "draft");
  s.close();
});
test("users cannot read or approve each other's batches", async () => {
  const s = await setup();
  const b = await s.call("POST", "/api/clip-pipeline/batches", { clips });
  assert.equal((await s.call("GET", `/api/clip-pipeline/batches/${b.json.id}`, undefined, { "x-user": "u2" })).status, 404);
  assert.equal((await s.call("POST", `/api/clip-pipeline/batches/${b.json.id}/approve`, {}, { "x-user": "u2" })).status, 409);
  s.close();
});
test("monthly cap counts earlier batches", async () => {
  const s = await setup();
  for (let i = 0; i < 3; i++) assert.equal((await s.call("POST", "/api/clip-pipeline/batches", { clips: Array.from({ length: 10 }, (_, j) => ({ title: `t${j}`, startSeconds: 0, endSeconds: 10 })) })).status, 201);
  assert.equal((await s.call("POST", "/api/clip-pipeline/batches", { clips })).status, 400);
  s.close();
});
