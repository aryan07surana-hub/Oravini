// Route/service tests on in-memory Postgres (PGlite). No network, no real DB, no providers.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { ensureCreatorWorkflowTables, registerCreatorWorkflowRoutes, recordObservations, instagramObservationsFromScrape, type CreatorDeps } from "../server/creatorWorkflow";
import { NOW } from "./helpers/creatorFixtures";

const H = 3_600_000;
let pg: PGlite; let server: any; let base = ""; let aiMode: "ok" | "throw" | "garbage" = "ok"; let aiCalls = 0; let credits = { deducted: 0, refunded: 0, balance: 10 };
const calls: string[] = [];

const api = async (user: string, method: string, path: string, body?: any) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json", "x-user": user }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) as any };
};

before(async () => {
  pg = new PGlite();
  await pg.exec(`
    CREATE TABLE users (id VARCHAR PRIMARY KEY);
    INSERT INTO users VALUES ('u1'),('u2');
    CREATE TABLE competitor_watchlist (id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(), user_id VARCHAR NOT NULL, competitor_url TEXT NOT NULL, handle VARCHAR NOT NULL, display_name TEXT, avatar_url TEXT, is_active BOOLEAN NOT NULL DEFAULT true, last_scanned_at TIMESTAMP, created_at TIMESTAMP DEFAULT NOW());
    CREATE TABLE competitor_content_ideas (id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(), user_id VARCHAR NOT NULL, source_post_id VARCHAR, competitor_handle VARCHAR NOT NULL, topic TEXT NOT NULL, hook TEXT NOT NULL, format VARCHAR NOT NULL DEFAULT 'reel', structure TEXT, cta TEXT, rationale TEXT, status VARCHAR NOT NULL DEFAULT 'idea', created_at TIMESTAMP DEFAULT NOW());
    CREATE TABLE content_posts (id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(), client_id VARCHAR NOT NULL, platform TEXT NOT NULL, content_type TEXT NOT NULL, title TEXT, post_url TEXT, post_date TIMESTAMP NOT NULL, views_2w INTEGER, two_week_synced_at TIMESTAMP, CONSTRAINT no_failme CHECK (post_url IS NULL OR post_url NOT LIKE '%failme%'));
  `);
  await ensureCreatorWorkflowTables(pg as any);
  await ensureCreatorWorkflowTables(pg as any); // idempotent
  const longPlan = "Shoot the opening in one take, then cut to b-roll; keep on-screen text to five words per beat. ".repeat(3);
  const deps: CreatorDeps = {
    db: pg as any, now: () => NOW, tx: (fn) => pg.transaction((t) => fn(t as any)),
    youtube: {
      extractChannelRef: (u) => (/youtube\.com\/@([\w.-]+)/.exec(u) ? { type: "handle", value: RegExp.$1 } : null),
      getChannelStats: async (ref) => { calls.push(`yt:${ref.value}`); if (ref.value === "boom") throw new Error("quota"); return ref.value === "missing" ? null : { channelId: "UC123", title: "Chan", handle: `@${ref.value}`, thumbnailUrl: "" }; },
    },
    billing: {
      deduct: async () => (credits.balance >= 2 ? (credits.balance -= 2, credits.deducted++, { success: true }) : { success: false, message: "Not enough credits", balance: credits.balance }),
      refund: async () => { credits.refunded++; credits.balance += 2; },
    },
    writeDraft: async () => { aiCalls++; if (aiMode === "throw") throw new Error("provider down"); if (aiMode === "garbage") return "not json"; return JSON.stringify({ editPlan: longPlan, reelHook: "rh", reelCaption: "rc", shortHook: "sh", shortTitle: "st" }); },
  };
  const app = express(); app.use(express.json());
  registerCreatorWorkflowRoutes(app, (req: any, res, next) => { const u = String(req.headers["x-user"] || ""); if (!u) return res.status(401).end(); req.user = { id: u, role: u.startsWith("admin") ? "admin" : "client", plan: "growth" }; next(); }, deps);
  server = app.listen(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => { server?.close(); await pg?.close(); });

async function seedReadyAccount(user = "u1") {
  const { rows: [w] } = await pg.query(`INSERT INTO competitor_watchlist (user_id, competitor_url, handle, platform) VALUES ($1,'https://www.instagram.com/rival/','@rival','instagram') RETURNING id`, [user]) as any;
  const mk = (key: string, hoursAgo: number, v: number) => ({ postKey: key, postUrl: `https://www.instagram.com/reel/${key}abc/`, postedAt: new Date(NOW.getTime() - hoursAgo * H), views: v, formatEvidence: "ig_clips", caption: `cap ${key}` });
  for (const [k, h, v] of [["p1", 600, 800], ["p2", 500, 1000], ["p3", 450, 1200], ["p4", 400, 900], ["p5", 350, 1100], ["hit", 72, 4200]] as const) {
    const p = mk(k, h, v);
    await recordObservations(pg as any, w.id, "instagram", [p], new Date(p.postedAt.getTime() + 48 * H));
  }
  return w.id as string;
}

test("recordObservations: dedupes, keeps first sight + young posts only", async () => {
  const { rows: [w] } = await pg.query(`INSERT INTO competitor_watchlist (user_id, competitor_url, handle) VALUES ('u1','https://www.instagram.com/x/','@x') RETURNING id`) as any;
  const p = { postKey: "k", postUrl: "https://www.instagram.com/reel/kabcde/", postedAt: new Date(NOW.getTime() - 300 * H), views: 10, formatEvidence: null };
  assert.equal(await recordObservations(pg as any, w.id, "instagram", [p], NOW), 1); // first sight of an old post
  assert.equal(await recordObservations(pg as any, w.id, "instagram", [p], new Date(NOW.getTime() + H)), 0); // old + already seen
  const items = instagramObservationsFromScrape([{ shortCode: "a", timestamp: NOW.toISOString(), videoPlayCount: 3, productType: "clips" }, { shortCode: "b", timestamp: NOW.toISOString(), videoViewCount: 3 }, { timestamp: NOW.toISOString() }]);
  assert.deepEqual(items.map((i) => i.formatEvidence), ["ig_clips", null]); // video count alone is not format evidence
});

test("breakouts + evidence separate observed facts from the tentative pattern; ownership enforced", async () => {
  const id = await seedReadyAccount();
  const b = await api("u1", "GET", "/api/creator/breakouts?platform=instagram");
  assert.equal(b.status, 200);
  assert.equal(b.body.accounts.find((a: any) => a.id === id).state, "ready");
  assert.equal(b.body.breakouts[0].postKey, "hit");
  assert.equal((await api("u1", "GET", "/api/creator/breakouts?platform=youtube")).body.breakouts.length, 0);
  assert.equal((await api("u2", "GET", "/api/creator/breakouts")).body.breakouts.length, 0, "other users see nothing");
  const ev = await api("u1", "GET", `/api/creator/evidence?watchlistId=${id}&postKey=hit`);
  assert.equal(ev.body.observed.snapshots.length, 1);
  assert.equal(ev.body.observed.snapshots[0].views, 4200);
  assert.equal(ev.body.observed.transcript, null);
  assert.match(ev.body.observed.transcriptNote, /No transcript/);
  assert.match(ev.body.tentativePattern.note, /not evidence of why/);
  assert.equal((await api("u2", "GET", `/api/creator/evidence?watchlistId=${id}&postKey=hit`)).status, 404);
});

test("watch accounts: validation, YouTube lookup failures save nothing, new accounts are saved per platform", async () => {
  assert.equal((await api("u2", "POST", "/api/creator/watch-accounts", { platform: "instagram", url: "https://www.instagram.com/reel/abc12345/" })).status, 400);
  assert.equal((await api("u2", "POST", "/api/creator/watch-accounts", { platform: "youtube", url: "https://example.com/@a" })).status, 400);
  assert.equal((await api("u2", "POST", "/api/creator/watch-accounts", { platform: "youtube", url: "https://www.youtube.com/@boom" })).status, 502);
  assert.equal((await api("u2", "POST", "/api/creator/watch-accounts", { platform: "youtube", url: "https://www.youtube.com/@missing" })).status, 404);
  assert.equal((await pg.query(`SELECT 1 FROM competitor_watchlist WHERE user_id='u2'`)).rows.length, 0);
  const ok = await api("u2", "POST", "/api/creator/watch-accounts", { platform: "youtube", url: "https://www.youtube.com/@good" });
  assert.equal(ok.status, 200);
  assert.equal((await api("u2", "POST", "/api/creator/watch-accounts", { platform: "youtube", url: "https://www.youtube.com/@good" })).status, 409);
  const ig = await api("u2", "POST", "/api/creator/watch-accounts", { platform: "instagram", url: "@Some.Handle" });
  assert.equal(ig.body.handle, "@some.handle");
  assert.equal((await api("u1", "DELETE", `/api/creator/watch-accounts/${ok.body.id}`)).status, 404, "cannot delete another user's account");
  // YouTube: lookup only. No scan, no snapshots, honest copy.
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await pg.query(`SELECT 1 FROM competitor_post_observations o JOIN competitor_watchlist w ON w.id=o.watchlist_id WHERE w.platform='youtube'`)).rows.length, 0);
  const acc = (await api("u2", "GET", "/api/creator/breakouts?platform=youtube")).body.accounts[0];
  assert.equal(acc.state, "unavailable");
  assert.match(acc.detail, /can't confirm which YouTube videos are Shorts/);
});

test("draft: adapt keeps format/angle/validated source; edits persist; Ready requires saved fields; Tracking handoff", async () => {
  const wid = (await pg.query(`SELECT id FROM competitor_watchlist WHERE handle='@rival' AND user_id='u1'`)).rows[0] as any;
  const bad = await api("u1", "POST", "/api/creator/drafts", { sourceKind: "competitor", watchlistId: wid.id, postKey: "p1", angle: "x", targetFormat: "both" });
  assert.equal(bad.status, 400, "non-breakout/baseline post can't be adapted? p1 has no 5 priors"); assert.match(bad.body.message, /same-age breakout/);
  assert.equal((await api("u2", "POST", "/api/creator/drafts", { sourceKind: "competitor", watchlistId: wid.id, postKey: "hit" })).status, 404);
  const c = await api("u1", "POST", "/api/creator/drafts", { sourceKind: "competitor", watchlistId: wid.id, postKey: "hit", angle: "My own take", targetFormat: "both", sourceUrl: "https://evil.example/x" });
  assert.equal(c.status, 200);
  assert.equal(c.body.sourceUrl, "https://www.instagram.com/reel/hitabc/", "source URL comes from stored evidence, not the client");
  assert.equal(c.body.angle, "My own take"); assert.equal(c.body.targetFormat, "both");
  const id = c.body.id;

  // Ready is refused until required fields are saved
  assert.equal((await api("u1", "POST", `/api/creator/drafts/${id}/ready`)).status, 400);
  assert.equal((await api("u1", "PATCH", `/api/creator/drafts/${id}`, { shortTitle: "x".repeat(101) })).status, 400);
  assert.equal((await api("u2", "PATCH", `/api/creator/drafts/${id}`, { angle: "hijack" })).status, 404);
  const p = await api("u1", "PATCH", `/api/creator/drafts/${id}`, { editPlan: "Shoot once, cut twice", reelHook: "RH", reelCaption: "RC", shortHook: "SH", shortTitle: "ST" });
  assert.equal(p.status, 200);
  assert.equal((await api("u1", "GET", `/api/creator/drafts/${id}`)).body.reelCaption, "RC", "edits persisted");
  const ready = await api("u1", "POST", `/api/creator/drafts/${id}/ready`);
  assert.equal(ready.status, 200); assert.ok(ready.body.readyAt);
  // editing after Ready clears it until re-confirmed
  assert.equal((await api("u1", "PATCH", `/api/creator/drafts/${id}`, { reelHook: "RH2" })).body.readyAt, null);
  assert.equal((await api("u1", "POST", `/api/creator/drafts/${id}/ready`)).status, 200);

  // Tracking handoff
  assert.equal((await api("u1", "POST", `/api/creator/drafts/${id}/live-url`, { platform: "instagram", url: "https://evil.com/reel/abc123/", postedAt: NOW.toISOString() })).status, 400);
  assert.equal((await api("u1", "POST", `/api/creator/drafts/${id}/live-url`, { platform: "instagram", url: "https://www.instagram.com/reel/mine123/", postedAt: "2027-01-01T00:00:00Z" })).status, 400, "no future/invented time");
  assert.equal((await api("u1", "POST", `/api/creator/drafts/${id}/live-url`, { platform: "instagram", url: "https://www.instagram.com/reel/mine123/" })).status, 400, "time is required, not defaulted");
  assert.equal((await api("u2", "POST", `/api/creator/drafts/${id}/live-url`, { platform: "instagram", url: "https://www.instagram.com/reel/mine123/", postedAt: NOW.toISOString() })).status, 404, "owner scoped");
  const body = { platform: "instagram", url: "https://www.instagram.com/reel/mine123/?utm=1", postedAt: NOW.toISOString() };
  // overlapping identical requests: one Tracking row, both succeed, same link
  const [a1, a2] = await Promise.all([api("u1", "POST", `/api/creator/drafts/${id}/live-url`, body), api("u1", "POST", `/api/creator/drafts/${id}/live-url`, body)]);
  assert.deepEqual([a1.status, a2.status], [200, 200]);
  assert.equal(a1.body.trackingPath, "/tracking/content/instagram"); assert.equal(a1.body.status, "drafted");
  assert.equal(a1.body.livePosts.length, 1); assert.equal(a2.body.livePosts.length, 1);
  assert.equal((await pg.query(`SELECT 1 FROM content_posts WHERE post_url='https://www.instagram.com/reel/mine123/'`)).rows.length, 1, "no duplicate Tracking rows");
  const retry = await api("u1", "POST", `/api/creator/drafts/${id}/live-url`, body);
  assert.equal(retry.status, 200); assert.equal(retry.body.alreadyLinked, true, "same canonical link returns the prior result");
  assert.equal((await api("u1", "POST", `/api/creator/drafts/${id}/live-url`, { platform: "instagram", url: "https://www.instagram.com/reel/other12/", postedAt: NOW.toISOString() })).status, 409);
  assert.equal(a1.body.livePosts[0].userSupplied, true, "typed link/date recorded as user-supplied, not observed");
  const yt = await api("u1", "POST", `/api/creator/drafts/${id}/live-url`, { platform: "youtube", url: "https://www.youtube.com/shorts/dQw4w9WgXcQ", postedAt: NOW.toISOString() });
  assert.equal(yt.body.trackingPath, "/tracking/content/youtube"); assert.equal(yt.body.status, "published");
  const rows = (await pg.query(`SELECT platform, content_type, client_id, post_url FROM content_posts ORDER BY platform`)).rows as any[];
  assert.deepEqual(rows.map((r) => [r.platform, r.content_type, r.client_id, r.post_url]), [["instagram", "reel", "u1", "https://www.instagram.com/reel/mine123/"], ["youtube", "video", "u1", "https://www.youtube.com/shorts/dQw4w9WgXcQ"]]);
  assert.equal(yt.body.livePosts.length, 2);
});

test("attach rolls back completely when the Tracking write fails, and a corrected retry succeeds", async () => {
  const d = await api("u1", "POST", "/api/creator/drafts", { sourceKind: "scratch", targetFormat: "reel", angle: "rb" });
  await api("u1", "PATCH", `/api/creator/drafts/${d.body.id}`, { editPlan: "p", reelHook: "h", reelCaption: "c" });
  await api("u1", "POST", `/api/creator/drafts/${d.body.id}/ready`);
  const before = (await pg.query(`SELECT count(*)::int AS n FROM content_posts`)).rows[0] as any;
  const bad = await api("u1", "POST", `/api/creator/drafts/${d.body.id}/live-url`, { platform: "instagram", url: "https://www.instagram.com/reel/failme1/", postedAt: NOW.toISOString() });
  assert.equal(bad.status, 500);
  const after = await api("u1", "GET", `/api/creator/drafts/${d.body.id}`);
  assert.deepEqual(after.body.livePosts, [], "draft link list unchanged");
  assert.equal(after.body.status, "drafted");
  assert.equal((await pg.query(`SELECT count(*)::int AS n FROM content_posts`)).rows[0].n, before.n, "no Tracking row left behind");
  const ok = await api("u1", "POST", `/api/creator/drafts/${d.body.id}/live-url`, { platform: "instagram", url: "https://www.instagram.com/reel/fixed12/", postedAt: NOW.toISOString() });
  assert.equal(ok.status, 200); assert.equal(ok.body.status, "published");
});

test("two drafts linking the same canonical link share one Tracking row", async () => {
  const mk = async () => { const d = await api("u1", "POST", "/api/creator/drafts", { sourceKind: "scratch", targetFormat: "reel", angle: "dup" }); await api("u1", "PATCH", `/api/creator/drafts/${d.body.id}`, { editPlan: "p", reelHook: "h", reelCaption: "c" }); await api("u1", "POST", `/api/creator/drafts/${d.body.id}/ready`); return d.body.id as string; };
  const [x, y] = [await mk(), await mk()];
  const b = { platform: "instagram", url: "https://www.instagram.com/reel/shared1/", postedAt: NOW.toISOString() };
  const r = await Promise.all([api("u1", "POST", `/api/creator/drafts/${x}/live-url`, b), api("u1", "POST", `/api/creator/drafts/${y}/live-url`, b)]);
  assert.deepEqual(r.map((q) => q.status), [200, 200]);
  assert.equal((await pg.query(`SELECT 1 FROM content_posts WHERE post_url='https://www.instagram.com/reel/shared1/'`)).rows.length, 1);
});

test("Tracking-based adaptation fails closed", async () => {
  await pg.query(`INSERT INTO content_posts (id, client_id, platform, content_type, title, post_url, post_date, views_2w) VALUES ('t1','u1','instagram','reel','mine','https://www.instagram.com/reel/trk12345/', NOW(), 9999)`);
  const r = await api("u1", "POST", "/api/creator/drafts", { sourceKind: "self", contentPostId: "t1" });
  assert.equal(r.status, 400); assert.match(r.body.message, /Tracking posts are off|Ideas from your own Tracking posts are off/);
});

test("a draft only accepts live URLs for its own format, and only once Ready", async () => {
  const s = await api("u1", "POST", "/api/creator/drafts", { sourceKind: "scratch", targetFormat: "reel", angle: "scratch idea" });
  assert.equal(s.status, 200); assert.equal(s.body.sourceKind, "scratch");
  assert.equal((await api("u1", "POST", `/api/creator/drafts/${s.body.id}/live-url`, { platform: "instagram", url: "https://www.instagram.com/reel/abcde12/", postedAt: NOW.toISOString() })).status, 400);
  await api("u1", "PATCH", `/api/creator/drafts/${s.body.id}`, { editPlan: "p", reelHook: "h", reelCaption: "c" });
  await api("u1", "POST", `/api/creator/drafts/${s.body.id}/ready`);
  const wrong = await api("u1", "POST", `/api/creator/drafts/${s.body.id}/live-url`, { platform: "youtube", url: "https://www.youtube.com/shorts/dQw4w9WgXcQ", postedAt: NOW.toISOString() });
  assert.equal(wrong.status, 400); assert.match(wrong.body.message, /instagram/);
});

test("AI draft: same metering as full-script (cost, 402, admin exempt, single refund); proposal only; no provider calls", async () => {
  const s = await api("u1", "POST", "/api/creator/drafts", { sourceKind: "scratch", targetFormat: "both", angle: "a" });
  const run = (u = "u1") => api(u, "POST", "/api/ai/creator-draft", { draftId: s.body.id });
  credits = { deducted: 0, refunded: 0, balance: 10 }; aiCalls = 0; aiMode = "ok";
  const ok = await run();
  assert.equal(ok.status, 200); assert.equal(ok.body.proposal.reelHook, "rh");
  assert.deepEqual([credits.deducted, credits.refunded, credits.balance], [1, 0, 8], "2 credits charged once, no refund on success");
  assert.equal((await api("u1", "GET", `/api/creator/drafts/${s.body.id}`)).body.reelHook, "", "not persisted until the user saves");

  aiMode = "throw";
  const t = await run();
  assert.equal(t.status, 502); assert.match(t.body.message, /refunded/); assert.equal(t.body.creditsRefunded, 2);
  assert.deepEqual([credits.deducted, credits.refunded, credits.balance], [2, 1, 8], "failure refunded exactly once");

  aiMode = "garbage";
  const g = await run();
  assert.equal(g.status, 502); assert.deepEqual([credits.deducted, credits.refunded], [3, 2]);

  aiMode = "ok"; credits.balance = 1; const calls = aiCalls;
  const poor = await run();
  assert.equal(poor.status, 402); assert.equal(poor.body.insufficientCredits, true);
  assert.equal(aiCalls, calls, "no model call without a successful charge");

  const before = { ...credits };
  const admin = await api("admin1", "POST", "/api/creator/drafts", { sourceKind: "scratch", targetFormat: "reel", angle: "x" });
  const ad = await api("admin1", "POST", "/api/ai/creator-draft", { draftId: admin.body.id });
  assert.equal(ad.status, 200); assert.deepEqual(credits, before, "admins aren't charged (same as full-script)");
  assert.equal((await api("u2", "POST", "/api/ai/creator-draft", { draftId: s.body.id })).status, 404, "owner scoped");
  assert.deepEqual([credits.deducted, credits.refunded], [before.deducted, before.refunded], "404 before any charge");
});

test("ideas feed: platform filter, source labels, honest insufficient states", async () => {
  const all = await api("u1", "GET", "/api/creator/ideas");
  assert.ok(all.body.ideas.some((i: any) => i.source === "competitor" && i.platform === "instagram" && /4\.2×/.test(i.why)));
  assert.equal(all.body.ideas.some((i: any) => i.source === "self"), false, "no Tracking-derived ideas");
  assert.ok(all.body.insufficient.some((i: any) => i.source === "self" && /off for now/.test(i.reason)));
  assert.ok((await api("u2", "GET", "/api/creator/ideas?platform=youtube")).body.insufficient.some((i: any) => i.source === "competitor" && /can't confirm which YouTube videos are Shorts/.test(i.reason)));
  assert.equal((await api("u1", "GET", "/api/creator/ideas?platform=youtube")).body.ideas.length, 0);
  assert.equal((await api("u1", "GET", "/api/creator/ideas?platform=instagram")).body.ideas.every((i: any) => i.platform === "instagram"), true);
  assert.equal((await api("nobody", "GET", "/api/creator/ideas")).status, 200);
  const unauth = await fetch(base + "/api/creator/ideas"); assert.equal(unauth.status, 401);
});
