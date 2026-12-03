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

import { buildFfmpegArgs, buildSrt, renderClip } from "../server/clipPipeline/render";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("buildSrt keeps only words in range, shifts time to 0, groups lines", () => {
  const words = [0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ word: `w${i}`, start: 10 + i, end: 10.9 + i }));
  const srt = buildSrt(words, 12, 16, 2);
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:01,900\nw2 w3\n/);
  assert.ok(!srt.includes("w0") && !srt.includes("w7"));
});
test("buildFfmpegArgs crops to 9:16 and only adds subtitles when asked", () => {
  const a = buildFfmpegArgs({ src: "in.mp4", out: "o.mp4", start: 5, end: 35 });
  assert.ok(a.join(" ").includes("scale=1080:1920") && !a.join(" ").includes("subtitles"));
  assert.equal(a[a.indexOf("-t") + 1], "30");
  assert.ok(buildFfmpegArgs({ src: "i", out: "o", start: 0, end: 5, srtName: "c.srt" }).join(" ").includes("subtitles=c.srt"));
});
const ff = spawnSync("ffmpeg", ["-version"]).status === 0;
test("real ffmpeg render yields a 1080x1920 clip of the right length", { skip: !ff }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rt-"));
  const src = path.join(dir, "src.mp4"), out = path.join(dir, "out", "c.mp4");
  assert.equal(spawnSync("ffmpeg", ["-f", "lavfi", "-i", "testsrc=size=1280x720:rate=25", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "8", "-c:v", "libx264", "-c:a", "aac", "-y", src]).status, 0);
  const r = await renderClip({ ffmpeg: "ffmpeg", src, outPath: out, start: 2, end: 6, words: [{ word: "hello", start: 2.2, end: 2.6 }, { word: "world", start: 2.7, end: 3.1 }] });
  const p = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-show_entries", "format=duration", "-of", "csv=p=0", out]).stdout.toString();
  console.log("render probe:", p.trim().replace(/\n/g, " "), "captions:", r.captions);
  assert.match(p, /1080,1920/);
  const dur = Number(p.trim().split("\n").pop()); assert.ok(dur > 3.8 && dur < 4.4, `duration ${dur}`);
});

test("render route: claims once, fills clip urls in background, approve blocked while rendering", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(`CREATE TABLE users (id VARCHAR PRIMARY KEY); INSERT INTO users VALUES ('u1'),('u2');`);
  const query = async (t: string, v?: any[]) => { if (!v) { await db.exec(t); return { rows: [] as any[], rowCount: 0 }; } const r = await db.query(t, v); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
  const created: any[] = []; let release!: () => void; const gate = new Promise<void>(r => (release = r)); let renders = 0;
  const app = express(); app.use(express.json());
  app.use((req: any, _res, next) => { req.user = { id: req.get("x-user") || "u1" }; req.isAuthenticated = () => true; next(); });
  await registerClipPipelineRoutes(app, {
    query, env: { CLIP_PIPELINE_ENABLED: "true" } as any, getPlanId: async () => "growth",
    getSource: async (u, id) => (u === "u1" && id === 7 ? { filePath: "/x.mp4", words: [] } : null),
    renderClip: async ({ itemId }) => { renders++; await gate; return { url: `https://cdn.example.com/${itemId}.mp4`, captions: true }; },
    publishers: [youtubePublisher({ createScheduledYoutubePost: async (row) => { created.push(row); return { id: "y" }; } })],
  });
  const server = app.listen(0); const port = (server.address() as any).port;
  const call = async (m: string, p: string, body?: any, h: any = {}) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: m, headers: { "content-type": "application/json", ...h }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json() }; };
  const noUrl = [0, 1].map(i => ({ title: `c${i}`, startSeconds: i * 30, endSeconds: i * 30 + 20 }));
  assert.equal((await call("POST", "/api/clip-pipeline/batches", { clips: noUrl, sourceEditId: 7 }, { "x-user": "u2" })).status, 400, "other user's source rejected");
  const b = await call("POST", "/api/clip-pipeline/batches", { clips: noUrl, sourceEditId: 7 });
  assert.equal(b.status, 201);
  const r1 = await call("POST", `/api/clip-pipeline/batches/${b.json.id}/render`, {});
  assert.deepEqual([r1.status, r1.json.rendering], [202, 2]);
  assert.equal((await call("POST", `/api/clip-pipeline/batches/${b.json.id}/render`, {})).json.rendering, 0, "second click renders nothing");
  assert.equal((await call("POST", `/api/clip-pipeline/batches/${b.json.id}/approve`, {})).json.error, "still_rendering");
  release(); await new Promise(r => setTimeout(r, 300));
  const got = await call("GET", `/api/clip-pipeline/batches/${b.json.id}`);
  assert.ok(got.json.items.every((i: any) => i.status === "draft" && i.clip_url && i.captions === true));
  assert.equal(renders, 2);
  assert.deepEqual((await call("POST", `/api/clip-pipeline/batches/${b.json.id}/approve`, {})).json, { scheduled: 2, failed: 0 });
  assert.equal(created.length, 2);
  server.close();
});

test("caption from the batch request is stored on the item", async () => {
  const s = await setup();
  const b = await s.call("POST", "/api/clip-pipeline/batches", { clips: [{ ...clips[0], caption: "my caption" }] });
  const got = await s.call("GET", `/api/clip-pipeline/batches/${b.json.id}`);
  assert.equal(got.json.items[0].caption, "my caption");
  s.close();
});
