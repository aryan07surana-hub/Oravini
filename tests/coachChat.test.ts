/** Run: npm test. PGlite + fake AI + fake billing, no network and no real keys. */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import {
  registerCoachChatRoutes, __setCoachDepsForTests, ensureCoachChatTables, createThread, runMonthlyCoachRecipes,
  buildSystemPrompt, MAX_THREADS_PER_USER, MAX_CUSTOM_RECIPES, COACH_CHAT_COST, SEED_RECIPES, MONTHLY_SLUG,
} from "../server/routes/coach-chat";
import { renderMarkdown } from "../client/src/pages/client/coachMarkdown";
import { scoreArmedReducer, type ScoreEvent } from "../client/src/pages/client/coachScoreMode";
import { readFileSync } from "node:fs";

async function setup(opts: { balance?: number; streamer?: any } = {}) {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(`CREATE TABLE users (id VARCHAR PRIMARY KEY, role TEXT DEFAULT 'client', plan TEXT DEFAULT 'free');
    CREATE TABLE ai_memory (id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(), user_id VARCHAR, key TEXT, value JSONB, updated_at TIMESTAMP DEFAULT NOW());
    CREATE TABLE dm_leads (id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(), client_id VARCHAR, name TEXT, status TEXT, source TEXT, notes TEXT, is_opted_out BOOLEAN DEFAULT FALSE, updated_at TIMESTAMP DEFAULT NOW());
    INSERT INTO users (id, role) VALUES ('u1','client'), ('u2','client'), ('adm','admin');`);
  const balances: Record<string, number> = { u1: opts.balance ?? 100, u2: 100, adm: 0 };
  const calls: any = { deduct: [], refund: [], streams: [] };
  const storage: any = {
    getBrandVoiceProfile: async (id: string) => id === "u1" ? { tone: "casual", sentenceStructure: "short punchy", punctuationStyle: "minimal", perspective: "first person", voiceFingerprint: "Direct, funny, no fluff", uniquePatterns: ["Let's go"] } : undefined,
    deductCredits: async (id: string, amount: number, type: string, label: string) => {
      calls.deduct.push({ id, amount, type, label });
      if ((balances[id] ?? 0) < amount) return { success: false, balance: { monthlyCredits: balances[id] ?? 0 }, message: "Not enough credits" };
      balances[id] -= amount; return { success: true, balance: { monthlyCredits: balances[id] } };
    },
    refundCredits: async (id: string, amount: number) => { calls.refund.push({ id, amount }); balances[id] += amount; },
  };
  const streamer = opts.streamer ?? (async (messages: any[], onToken: (t: string) => void) => { calls.streams.push(messages); for (const t of ["Hello ", "**coach** ", "reply"]) onToken(t); return "Hello **coach** reply"; });
  const wrapped = async (messages: any[], onToken: any, o: any) => { calls.streams.push(messages); return streamer(messages, onToken, o); };
  // PGlite cannot run multi-statement DDL as a prepared query; real pg can. Route param-less SQL through exec().
  const pool = { query: (sql: string, params?: any[]) => params ? db.query(sql, params) : db.exec(sql).then(() => ({ rows: [] })) };
  __setCoachDepsForTests({ pool: pool as any, storage, streamer: wrapped as any });
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => { const id = String(req.get("x-user") || "u1"); req.user = { id, role: id === "adm" ? "admin" : "client", plan: "free" }; req.isAuthenticated = () => true; next(); });
  registerCoachChatRoutes(app, (_req: any, _res: any, next: any) => next());
  await ensureCoachChatTables();
  const server = createServer(app); await new Promise<void>((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/coach-chat`;
  const call = (path: string, init: any = {}, user = "u1") => fetch(base + path, { ...init, headers: { "content-type": "application/json", "x-user": user, ...(init.headers || {}) }, body: init.body ? JSON.stringify(init.body) : undefined });
  return { db, call, calls, balances, close: () => { server.close(); __setCoachDepsForTests(null); } };
}
const sse = async (res: Response) => (await res.text()).split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));

test("seeds the six recipes once, with exactly one monthly", async () => {
  const t = await setup();
  const r = await (await t.call("/recipes")).json();
  assert.equal(r.recipes.length, 6); assert.equal(r.cost, 2);
  assert.deepEqual(r.recipes.map((x: any) => x.title), SEED_RECIPES.map((x) => x.title));
  assert.equal(r.recipes.filter((x: any) => x.cadence === "monthly").length, 1);
  t.close();
});

test("thread CRUD, isolation between users, and the 50-thread cap returns a clear 409", async () => {
  const t = await setup();
  const a = await (await t.call("/threads", { method: "POST" })).json();
  assert.equal(a.thread.title, "New chat");
  assert.equal((await t.call(`/threads/${a.thread.id}`, { method: "PATCH", body: { title: "Reels plan" } })).status, 200);
  assert.equal((await t.call(`/threads/${a.thread.id}`, { method: "PATCH", body: { title: "  " } })).status, 400);
  assert.equal((await t.call(`/threads/${a.thread.id}`, { method: "PATCH", body: { title: "hack" } }, "u2")).status, 404);
  assert.equal((await t.call(`/threads/${a.thread.id}/messages`, {}, "u2")).status, 404);
  assert.equal((await t.call(`/threads/${a.thread.id}`, { method: "DELETE" }, "u2")).status, 404);
  assert.equal((await t.call(`/threads/not-a-uuid`, { method: "DELETE" })).status, 404);
  for (let i = 1; i < MAX_THREADS_PER_USER; i++) assert.equal((await t.call("/threads", { method: "POST" })).status, 201);
  const over = await t.call("/threads", { method: "POST" });
  assert.equal(over.status, 409); const body = await over.json(); assert.equal(body.code, "thread_limit"); assert.match(body.message, /Delete an old chat/);
  assert.equal((await t.call("/threads", { method: "POST" }, "u2")).status, 201, "other users are unaffected");
  assert.equal((await t.call(`/threads/${a.thread.id}`, { method: "DELETE" })).status, 200);
  assert.equal((await t.call("/threads", { method: "POST" })).status, 201, "deleting frees a slot");
  t.close();
});

test("stream: tokens arrive in order, messages persist, title auto-set, 2 credits charged once", async () => {
  const t = await setup();
  const { thread } = await (await t.call("/threads", { method: "POST" })).json();
  const res = await t.call(`/threads/${thread.id}/stream`, { method: "POST", body: { message: "Give me hooks about pricing" } });
  assert.match(res.headers.get("content-type") || "", /text\/event-stream/);
  const ev = await sse(res);
  assert.equal(ev.filter((e) => e.t).map((e) => e.t).join(""), "Hello **coach** reply");
  assert.equal(ev.at(-1).done, true); assert.equal(ev.at(-1).title, "Give me hooks about pricing");
  const msgs = (await (await t.call(`/threads/${thread.id}/messages`)).json()).messages;
  assert.deepEqual(msgs.map((m: any) => [m.role, m.content]), [["user", "Give me hooks about pricing"], ["assistant", "Hello **coach** reply"]]);
  assert.deepEqual(t.calls.deduct, [{ id: "u1", amount: COACH_CHAT_COST, type: "ai_coach", label: "AI Content Coach chat" }]);
  assert.equal(t.balances.u1, 98);
  t.close();
});

test("system prompt = persona + brand voice + ai_memory + anonymised DM data (never lead names)", async () => {
  const t = await setup();
  await t.db.exec(`INSERT INTO ai_memory (user_id,key,value) VALUES ('u1','niche','"fitness coach for busy dads"');
    INSERT INTO dm_leads (client_id,name,status,notes) VALUES ('u1','Secret Person','new','asked if 997 is worth it'), ('u1','Opted Out','new','should not appear');
    UPDATE dm_leads SET is_opted_out = TRUE WHERE name = 'Opted Out';`);
  const p = await buildSystemPrompt("u1");
  assert.match(p, /AI Content Coach named "Coach"/); assert.match(p, /Direct, funny, no fluff/); assert.match(p, /fitness coach for busy dads/);
  assert.match(p, /asked if 997 is worth it/); assert.doesNotMatch(p, /Secret Person|should not appear/);
  assert.doesNotMatch(p, /Return ONLY this JSON/, "no JSON scoring format in chat mode");
  assert.match(await buildSystemPrompt("u1", { score: true }), /Scoring mode/);
  assert.match(await buildSystemPrompt("u2"), /No DM leads are connected/);
  t.close();
});

test("out of credits: 402 with a clear message, nothing is generated or saved", async () => {
  const t = await setup({ balance: 1 });
  const { thread } = await (await t.call("/threads", { method: "POST" })).json();
  const res = await t.call(`/threads/${thread.id}/stream`, { method: "POST", body: { message: "hi" } });
  assert.equal(res.status, 402); const b = await res.json();
  assert.equal(b.insufficientCredits, true); assert.match(b.message, /out of credits/i);
  assert.equal(t.calls.streams.length, 0);
  assert.equal((await t.db.query("SELECT count(*)::int AS n FROM coach_messages")).rows[0].n, 0);
  t.close();
});

test("admins are not charged; empty and oversized messages are rejected before any charge", async () => {
  const t = await setup();
  const { thread } = await (await t.call("/threads", { method: "POST" }, "adm")).json();
  await sse(await t.call(`/threads/${thread.id}/stream`, { method: "POST", body: { message: "hi" } }, "adm"));
  assert.equal(t.calls.deduct.length, 0);
  assert.equal((await t.call(`/threads/${thread.id}/stream`, { method: "POST", body: { message: "  " } }, "adm")).status, 400);
  assert.equal((await t.call(`/threads/${thread.id}/stream`, { method: "POST", body: { message: "x".repeat(4001) } }, "adm")).status, 400);
  t.close();
});

test("AI failure before any token refunds the 2 credits; failure after tokens does not", async () => {
  const early = await setup({ streamer: async () => { throw new Error("AI error: 500"); } });
  let { thread } = await (await early.call("/threads", { method: "POST" })).json();
  const r1 = await early.call(`/threads/${thread.id}/stream`, { method: "POST", body: { message: "hi" } });
  assert.equal(r1.status, 500); assert.match((await r1.json()).message, /weren't charged/);
  assert.deepEqual(early.calls.refund, [{ id: "u1", amount: 2 }]); assert.equal(early.balances.u1, 100);
  assert.equal((await early.db.query("SELECT count(*)::int AS n FROM coach_messages")).rows[0].n, 0);
  early.close();

  const late = await setup({ streamer: async (_m: any, onToken: any) => { onToken("partial"); throw new Error("stream cut"); } });
  ({ thread } = await (await late.call("/threads", { method: "POST" })).json());
  const ev = await sse(await late.call(`/threads/${thread.id}/stream`, { method: "POST", body: { message: "hi" } }));
  assert.equal(ev.at(-1).code, "ai_error"); assert.equal(ev.at(-1).refunded, false);
  assert.equal(late.calls.refund.length, 0); assert.equal(late.balances.u1, 98);
  late.close();

  const nokey = await setup({ streamer: async () => { throw new Error("AI API key not configured"); } });
  ({ thread } = await (await nokey.call("/threads", { method: "POST" })).json());
  const r3 = await nokey.call(`/threads/${thread.id}/stream`, { method: "POST", body: { message: "hi" } });
  assert.equal(r3.status, 503); assert.equal(nokey.balances.u1, 100);
  nokey.close();
});

test("recipes: custom create, list, delete, cap; monthly opt-in only on the monthly recipe", async () => {
  const t = await setup();
  assert.equal((await t.call("/recipes", { method: "POST", body: { title: "", prompt: "x" } })).status, 400);
  const c = await (await t.call("/recipes", { method: "POST", body: { title: "My weekly hooks", prompt: "Write 10 hooks for my niche" } })).json();
  assert.equal(c.recipe.custom, true);
  assert.equal((await (await t.call("/recipes", {}, "u2")).json()).recipes.length, 6, "custom recipes are private");
  const list = (await (await t.call("/recipes")).json()).recipes; assert.equal(list.length, 7); assert.equal(list.at(-1).title, "My weekly hooks");
  const monthly = list.find((r: any) => r.slug === MONTHLY_SLUG), oneTime = list.find((r: any) => r.slug === "content-ideas-from-dms");
  assert.equal((await t.call(`/recipes/${oneTime.id}/monthly`, { method: "PUT", body: { enabled: true } })).status, 404);
  assert.equal((await t.call(`/recipes/${monthly.id}/monthly`, { method: "PUT", body: { enabled: true } })).status, 200);
  assert.equal((await (await t.call("/recipes")).json()).recipes.find((r: any) => r.slug === MONTHLY_SLUG).monthly_enabled, true);
  assert.equal((await t.call(`/recipes/${monthly.id}`, { method: "DELETE" })).status, 404, "seeded recipes cannot be deleted");
  assert.equal((await t.call(`/recipes/${c.recipe.id}`, { method: "DELETE" }, "u2")).status, 404);
  assert.equal((await t.call(`/recipes/${c.recipe.id}`, { method: "DELETE" })).status, 200);
  for (let i = 0; i < MAX_CUSTOM_RECIPES; i++) assert.equal((await t.call("/recipes", { method: "POST", body: { title: `r${i}`, prompt: "some prompt" } })).status, 201);
  assert.equal((await t.call("/recipes", { method: "POST", body: { title: "one too many", prompt: "some prompt" } })).status, 409);
  t.close();
});

test("monthly cron: runs for opted-in users once per month, charges 2, skips users out of credits", async () => {
  const t = await setup();
  const rec = (await t.db.query(`SELECT id FROM coach_recipes WHERE slug = $1`, [MONTHLY_SLUG])).rows[0];
  await t.db.exec(`INSERT INTO coach_recipe_optins (user_id, recipe_id) VALUES ('u1','${rec.id}'), ('u2','${rec.id}')`);
  t.balances.u2 = 1;
  const may = new Date("2026-05-01T11:41:00Z");
  assert.deepEqual(await runMonthlyCoachRecipes(may), { ran: 1, skipped: 1, failed: 0 });
  assert.equal(t.balances.u1, 98);
  const th = (await t.db.query(`SELECT user_id, title, monthly_key FROM coach_threads`)).rows;
  assert.equal(th.length, 1); assert.equal(th[0].user_id, "u1"); assert.match(th[0].title, /May 2026/);
  assert.equal((await t.db.query(`SELECT count(*)::int n FROM coach_messages`)).rows[0].n, 2);
  assert.deepEqual(await runMonthlyCoachRecipes(may), { ran: 0, skipped: 2, failed: 0 }, "second run in the same month does nothing");
  assert.equal(t.balances.u1, 98, "and does not charge again");
  assert.equal((await runMonthlyCoachRecipes(new Date("2026-06-01T11:41:00Z"))).ran, 1, "next month runs again");
  t.close();
});

test("createThread cap is atomic under concurrency", async () => {
  const t = await setup();
  const results = await Promise.all(Array.from({ length: MAX_THREADS_PER_USER + 10 }, () => createThread("u1")));
  assert.equal(results.filter((r) => r.ok).length, MAX_THREADS_PER_USER);
  t.close();
});

test("markdown renderer builds React nodes only: no raw HTML, no javascript: links", () => {
  const html = renderToStaticMarkup(createElement("div", null, renderMarkdown(
    "# Title\n\n**bold** and *it* and `code`\n\n- a\n- b\n\n1. one\n2. two\n\n[ok](https://example.com) [bad](javascript:alert(1))\n\n<script>alert(1)</script><img src=x onerror=alert(1)>\n\n```js\nconst a = 1;\n```\n\n> quote",
  )));
  assert.match(html, /<strong[^>]*>bold<\/strong>/); assert.match(html, /<ul/); assert.match(html, /<ol/); assert.match(html, /<blockquote/); assert.match(html, /const a = 1;/);
  assert.match(html, /href="https:\/\/example.com"/); assert.doesNotMatch(html, /javascript:/i);
  assert.doesNotMatch(html, /<script|<img/i, "model-provided HTML is escaped, never injected");
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotThrow(() => renderMarkdown("```js\nunclosed code block while streaming **bol"), "partial streamed text is safe");
});

test("Score flag: only `arm` turns it on; a send or a new chat always turns it off", () => {
  const run = (events: ScoreEvent[]) => events.reduce(scoreArmedReducer, false);
  assert.equal(run(["arm"]), true, "Score click arms the next message");
  assert.equal(run(["arm", "send"]), false, "typed send uses it up");
  assert.equal(run(["arm", "send", "send"]), false, "so the following normal message is not a score request");
  assert.equal(run(["arm", "send"]), false, "Score then a recipe card (also a send) does not leave it armed");
  assert.equal(run(["arm", "new_chat"]), false, "Score then New chat does not leave it armed");
  assert.equal(run(["arm", "new_chat", "send"]), false);
  assert.equal(run(["arm", "arm"]), true, "clicking Score twice is still one armed message");
  assert.equal(run(["send"]), false); assert.equal(run(["new_chat"]), false);
});

// Source check: the reducer is only useful if the component dispatches it from the two paths. A DOM test would be stronger;
// this guards against the wiring being deleted. The real click-through is verified manually in a browser (see PR).
test("CoachChat wires the Score reset into send() (after its guard) and newChat()", () => {
  const src = readFileSync(new URL("../client/src/pages/client/CoachChat.tsx", import.meta.url), "utf8");
  const send = src.slice(src.indexOf("async function send("), src.indexOf("const newChat"));
  assert.ok(send.indexOf("if (!message || busy) return;") !== -1 && send.indexOf('dispatchScore("send")') > send.indexOf("if (!message || busy) return;"), "send resets only after the empty/busy guard");
  assert.match(src, /const newChat = \(\) => \{ dispatchScore\("new_chat"\)/);
  assert.match(src, /dispatchScore\("arm"\)/);
  assert.doesNotMatch(src, /setScoreNext/, "no leftover direct flag setter");
});

// Importing ../storage (for its types and real pool) leaves idle handles that keep this process alive after the tests pass.
// Exit once the runner has set its status, so `npm test` cannot hang on this file.
after(() => { setTimeout(() => process.exit(process.exitCode ?? 0), 300).unref?.(); setTimeout(() => process.exit(process.exitCode ?? 0), 1500); });
