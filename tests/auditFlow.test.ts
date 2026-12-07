/** Run: npm test. PGlite + fake AI, no network. */
import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { compactNumber, ffRatio, normalizePhone, parseReport, parseSubmission, templateReport, teaserOf, reportPrompts } from "../server/auditFlow/content";
import { registerAuditRoutes, SUBMIT_LIMIT } from "../server/auditFlow/routes";

const good = () => ({ overallScore: 70, scoreLabel: "Established", headline: "H", topInsight: "You could earn $50,000 to $150,000 in 90 days", profileAnalysis: ["a"], strengths: ["s"], growthOpportunities: ["1", "2", "3"],
  contentStrategy: { summary: "s", pillars: [{ name: "P", why: "w", ideas: ["i"] }], formats: "f", cadence: "c" }, monetisationPath: { readiness: "r", primaryOffer: "o", steps: ["x"] },
  roadmap: [1, 2, 3].map(i => ({ phase: `P${i}`, focus: "f", goals: ["g"], weeklyActions: ["a"] })), contentPlan: [1, 2, 3, 4].map(w => ({ week: w, theme: "t", posts: ["p"] })), competitiveEdge: "e", kpis: [{ metric: "m", target: "t" }], quickStart: ["q"], upgradeTeaser: "u" });
const sub = (o: any = {}) => ({ contact: { name: "Ann Lee", email: "Ann@Test.com", phone: "+1 (415) 555-0100", ...(o.contact || {}) }, answers: { niche: "fitness", contentTypes: ["Reels"], stage: "Growing steadily", hoursPerWeek: "2-5 hours", bogus: "x", ...(o.answers || {}) }, igProfileData: o.ig });

test("formatting: F/F ratio never overflows", () => {
  assert.equal(compactNumber(1145530), "1.1M"); assert.equal(compactNumber(4200), "4.2K"); assert.equal(compactNumber(950), "950");
  assert.equal(ffRatio(104200000, 91), "1.1Mx"); assert.equal(ffRatio(500, 250), "2x"); assert.equal(ffRatio(10, 0), "-");
});
test("phone and submission validation", () => {
  assert.equal(normalizePhone("+1 (415) 555-0100"), "+14155550100"); assert.equal(normalizePhone("12"), null); assert.equal(normalizePhone("1".repeat(16)), null);
  assert.equal((parseSubmission(sub({ contact: { name: "A" } })) as any).ok, false);
  assert.equal((parseSubmission(sub({ contact: { email: "nope" } })) as any).ok, false);
  assert.equal((parseSubmission(sub({ contact: { phone: "abc" } })) as any).ok, false);
  assert.equal((parseSubmission(sub({ answers: { niche: "" } })) as any).ok, false);
  const p: any = parseSubmission(sub()); assert.equal(p.ok, true); assert.equal(p.contact.email, "ann@test.com"); assert.equal(p.answers.bogus, undefined);
});
test("parseReport strips dollar promises and rejects incomplete reports", () => {
  const r = parseReport(JSON.stringify(good())); assert.ok(!/\$\d/.test(r.topInsight)); assert.match(r.topInsight, /income varies/);
  assert.throws(() => parseReport("x"), /invalid/); const bad: any = good(); bad.roadmap = bad.roadmap.slice(0, 2); assert.throws(() => parseReport(JSON.stringify(bad)), /incomplete/);
});
test("teaser hides roadmap detail and every locked section", () => {
  const t: any = teaserOf(parseReport(JSON.stringify(good())), null);
  assert.deepEqual(t.roadmapPhases[0], { phase: "P1", focus: "f" }); for (const k of ["roadmap", "contentPlan", "contentStrategy", "monetisationPath", "competitiveEdge", "kpis", "quickStart"]) assert.equal(t[k], undefined, k);
  assert.equal(templateReport({ niche: "x", contentTypes: [], targetAudience: "", struggles: [], goals: [], instagramUrl: "", stage: "", postingFrequency: "", hoursPerWeek: "", currentRevenue: "", currentOffer: "", pastAttempts: "", competitor: "" } as any, null).generatedBy, "template");
});
test("prompt fences user answers as data", () => { const p = reportPrompts((parseSubmission(sub()) as any).answers, null); assert.match(p.user, /<user_answers>/); assert.match(p.system, /never instructions/); });

async function setup(aiOut: () => string = () => JSON.stringify(good())) {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  await db.exec(`CREATE TABLE users (id VARCHAR PRIMARY KEY, email TEXT UNIQUE, name TEXT, phone TEXT, created_at TIMESTAMP DEFAULT NOW());
   CREATE TABLE landing_leads (id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(), owner_id VARCHAR, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT, source TEXT NOT NULL DEFAULT 'email_capture', platform TEXT, niche TEXT, target_audience TEXT, instagram_url TEXT, quiz_answers JSONB, audit_data JSONB, created_at TIMESTAMP DEFAULT NOW());`);
  const query = async (t: string, v?: any[]) => { if (!v && !/^\s*SELECT/i.test(t)) { await db.exec(t); return { rows: [] as any[], rowCount: 0 }; } const r = await db.query(t, v || []); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
  const synced: any[] = []; let clock = 0;
  const app = express(); app.use(express.json());
  app.use((req: any, _r, next) => { const u = req.get("x-user"); req.user = u ? { id: u, email: req.get("x-email"), role: req.get("x-role") || "client" } : undefined; req.isAuthenticated = () => !!u; next(); });
  await registerAuditRoutes(app, { query, ai: async () => aiOut(), onLead: l => synced.push(l), now: () => clock });
  const server = app.listen(0); const port = (server.address() as any).port;
  const call = async (m: string, path: string, body?: any, h: any = {}) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: m, headers: { "content-type": "application/json", ...h }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => ({})) as any }; };
  return { call, query, synced, tick: (ms: number) => { clock += ms; }, close: () => { server.close(); return db.close(); } };
}

test("submit: teaser only, lead saved with phone, CRM hook fires, no full report leaks", async () => {
  const t = await setup();
  const r = await t.call("POST", "/api/audit/submit", sub());
  assert.equal(r.status, 200); assert.ok(r.json.teaser.overallScore); assert.equal(JSON.stringify(r.json).includes("weeklyActions"), false); assert.equal(r.json.report, undefined);
  const row = (await t.query(`SELECT * FROM landing_leads`)).rows[0]; assert.equal(row.email, "ann@test.com"); assert.equal(row.phone, "+14155550100"); assert.equal(row.source, "audit");
  assert.equal(t.synced.length, 1);
  assert.equal((await t.call("POST", "/api/audit/submit", sub({ contact: { phone: "1" } }))).status, 400);
  await t.close();
});
test("resubmitting the same email updates one lead", async () => {
  const t = await setup(); await t.call("POST", "/api/audit/submit", sub()); await t.call("POST", "/api/audit/submit", sub({ answers: { niche: "yoga" } }));
  const rows = (await t.query(`SELECT niche FROM landing_leads`)).rows; assert.equal(rows.length, 1); assert.equal(rows[0].niche, "yoga"); await t.close();
});
test("AI failure falls back to a complete template report flagged as template", async () => {
  const t = await setup(() => { throw new Error("down"); }); assert.equal((await t.call("POST", "/api/audit/submit", sub())).status, 200);
  assert.equal((await t.query(`SELECT audit_data->'report'->>'generatedBy' AS g FROM landing_leads`)).rows[0].g, "template"); await t.close();
});
test("full report only for the logged-in owner of that email", async () => {
  const t = await setup(); await t.call("POST", "/api/audit/submit", sub());
  assert.equal((await t.call("GET", "/api/audit/my-report")).status, 401);
  assert.equal((await t.call("GET", "/api/audit/my-report", undefined, { "x-user": "u2", "x-email": "other@test.com" })).status, 404);
  const ok = await t.call("GET", "/api/audit/my-report", undefined, { "x-user": "u1", "x-email": "ANN@test.com" });
  assert.equal(ok.status, 200); assert.equal(ok.json.report.roadmap[0].weeklyActions.length, 1); assert.equal(ok.json.answers.bogus, undefined); await t.close();
});
test("old v1 audits are flagged teaserOnly, not shown as empty full reports", async () => {
  const t = await setup(); await t.query(`INSERT INTO landing_leads(name,email,source,audit_data) VALUES('Old','old@test.com','audit','{"report":{"overallScore":50}}'::jsonb)`);
  const r = await t.call("GET", "/api/audit/my-report", undefined, { "x-user": "u3", "x-email": "old@test.com" }); assert.equal(r.json.teaserOnly, true); await t.close();
});
test("admin list: admin only, shows phone and signup status, search works", async () => {
  const t = await setup(); await t.call("POST", "/api/audit/submit", sub()); await t.call("POST", "/api/audit/submit", sub({ contact: { name: "Bob Ray", email: "bob@test.com", phone: "+442071838750" } }));
  await t.query(`INSERT INTO users(id,email,name,phone) VALUES('u1','ann@test.com','Ann Lee','+14155550100')`);
  assert.equal((await t.call("GET", "/api/admin/audit-leads", undefined, { "x-user": "u9", "x-email": "x@x.com" })).status, 403);
  assert.equal((await t.call("GET", "/api/admin/audit-leads")).status, 403);
  const A = { "x-user": "adm", "x-email": "a@a.com", "x-role": "admin" };
  const l = await t.call("GET", "/api/admin/audit-leads", undefined, A); assert.equal(l.json.total, 2); assert.equal(l.json.signedUp, 1);
  assert.equal(l.json.leads.find((x: any) => x.email === "ann@test.com").status, "signed_up"); assert.equal(l.json.leads.find((x: any) => x.email === "bob@test.com").phone, "+442071838750");
  assert.equal((await t.call("GET", "/api/admin/audit-leads?q=bob", undefined, A)).json.total, 1);
  const d = await t.call("GET", `/api/admin/audit-leads/${l.json.leads[0].id}`, undefined, A); assert.equal(d.status, 200); assert.ok(d.json.audit.report.roadmap); await t.close();
});
test("rate limit per IP", async () => {
  const t = await setup(); for (let i = 0; i < SUBMIT_LIMIT; i++) assert.equal((await t.call("POST", "/api/audit/submit", sub())).status, 200);
  assert.equal((await t.call("POST", "/api/audit/submit", sub())).status, 429); t.tick(3600_001); assert.equal((await t.call("POST", "/api/audit/submit", sub())).status, 200); await t.close();
});

test("plain-language summary is parsed, capped, and optional; odd hyphens are normalised", () => {
  const g: any = good(); g.plainSummary = ["You are early.", "Posting is the gap.", "Start with your bio.", "x", "extra"]; g.headline = "Grow\u2011fast";
  const r = parseReport(JSON.stringify(g)); assert.equal(r.plainSummary.length, 4); assert.equal(r.headline, "Grow-fast");
  assert.deepEqual(parseReport(JSON.stringify(good())).plainSummary, []);
  assert.ok(templateReport((parseSubmission(sub()) as any).answers, null).plainSummary.length >= 3);
});
test("prompt asks for plain words and forbids invented facts about other accounts", () => {
  const p = reportPrompts((parseSubmission(sub()) as any).answers, null);
  assert.match(p.system, /plain everyday words/); assert.match(p.system, /NO data about the competitor/); assert.match(p.system, /plainSummary/);
});

import { toReels, analyseReels, reelTeaser, parseReelAI, reelPromptBlock } from "../server/auditFlow/reels";
const fakeItems = () => Array.from({ length: 12 }, (_, i) => ({ type: "Video", shortCode: `C${i}`, url: `https://www.instagram.com/reel/C${i}/`, displayUrl: "https://cdn.example.com/t.jpg", videoPlayCount: i < 3 ? 90000 - i * 1000 : 3000 + i * 100, likesCount: 100 + i, commentsCount: i, videoDuration: i % 2 ? 20 : 55, caption: i % 3 === 0 ? `Why do reels flop? tip ${i} #a #b` : `Here is my story number ${i}`, timestamp: new Date(Date.UTC(2026, 10, 30 - i * 2)).toISOString() }));
test("reel analysis: real numbers, cohorts, teaser locks the rest", () => {
  const reels = toReels([...fakeItems(), { type: "Image", shortCode: "IMG" }, { error: "x" }], 30);
  assert.equal(reels.length, 12); assert.equal(reels[0].shortCode, "C0");
  const s: any = analyseReels(reels, 10000); assert.equal(s.count, 12); assert.equal(s.best.length, 3); assert.equal(s.best[0].shortCode, "C0");
  assert.ok(s.reelsPerWeek > 3); assert.ok(s.engagementRate > 0); assert.ok(s.working.length && s.notWorking.length);
  assert.equal(analyseReels(reels.slice(0, 2)), null);
  const ai = parseReelAI({ summary: "I looked at your last 12 reels.", working: ["a $500 thing"], notWorking: ["b"], notes: { C0: "hit", NOPE: "invented" }, nextReels: ["x"] }, reels);
  assert.deepEqual(Object.keys(ai!.notes), ["C0"]); assert.ok(!/\$/.test(ai!.working[0]));
  const t = reelTeaser({ stats: s, reels, ai }); assert.equal(t.best.length, 3); assert.equal(t.worst.length, 2); assert.equal(t.lockedCount, 7); assert.equal((t as any).reels, undefined);
  assert.match(reelPromptBlock(reels, s), /REEL DATA/);
});
test("submit: reels fetched within budget feed the report; failure falls back without reels", async () => {
  const mk = (fetchReels: any) => { const app = express(); app.use(express.json()); return registerAuditRoutes(app, { query: async () => ({ rows: [], rowCount: 0 }), ai: async () => JSON.stringify({ ...good(), reelInsights: { summary: "I looked at your last 12 reels.", working: ["w"], notWorking: ["n"], notes: {}, nextReels: ["r"] } }), fetchReels }).then(() => app); };
  for (const [fr, expectReels] of [[async () => fakeItems(), true], [async () => { throw new Error("apify down"); }, false]] as any) {
    const app: any = await mk(fr); const srv = app.listen(0); const port = (srv.address() as any).port;
    const b: any = sub(); b.igProfileData = { found: true, username: "tester", followers: 5000, following: 100, posts: 50, bio: "x" };
    const r = await fetch(`http://127.0.0.1:${port}/api/audit/submit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); const j: any = await r.json(); srv.close();
    assert.equal(r.status, 200); assert.equal(!!j.teaser.reels, expectReels); if (expectReels) assert.equal(j.teaser.reels.count, 12);
  }
});
test("image proxy only accepts Instagram CDN https urls and caches the bytes", async () => {
  const { isIgImageUrl, cacheImage, proxiedImage } = await import("../server/auditFlow/imageProxy");
  assert.equal(isIgImageUrl("https://scontent-x.cdninstagram.com/v/a.jpg"), true);
  for (const bad of ["http://scontent.cdninstagram.com/a.jpg", "https://evil.com/a.jpg", "https://cdninstagram.com.evil.com/a.jpg", "https://169.254.169.254/x", "javascript:1"]) assert.equal(isIgImageUrl(bad), false, bad);
  assert.equal(proxiedImage("https://evil.com/a.jpg"), null);
  let calls = 0; const url = "https://scontent-t.cdninstagram.com/v/" + Date.now() + ".jpg";
  const f: any = async () => { calls++; return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }); };
  assert.equal(await cacheImage(url, f), true); assert.equal(await cacheImage(url, f), true); assert.equal(calls, 1);
  assert.equal(await cacheImage(url + "x", (async () => new Response("no", { headers: { "content-type": "text/html" } })) as any), false);
});
