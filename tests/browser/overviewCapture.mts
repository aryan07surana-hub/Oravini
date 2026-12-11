/**
 * Fictional-data screenshots of the admin Overview + timezone proof. Sandbox only: every /api call is stubbed, every external request aborted.
 *   npx vite --port 5199 --host 127.0.0.1 &   PLAYWRIGHT_PATH=$(npm root -g)/playwright npx tsx tests/browser/overviewCapture.mts <outDir>
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const OUT = process.argv[2] || "."; const CLIENT = "http://127.0.0.1:5199"; const ZONE = "Asia/Dubai";

const trend = Array.from({ length: 14 }, (_, i) => ({ date: `12/${String(i + 1).padStart(2, "0")}`, count: [2, 3, 1, 4, 6, 3, 2, 5, 7, 4, 3, 6, 8, 5][i] }));
const dg = (a: number, b: number) => ({ thisWeek: a, lastWeek: b, delta: a - b, pct: b ? Math.round(((a - b) / b) * 100) : null });
const stats = {
  unavailable: [] as string[], tz: ZONE, signupsThisMonth: 38, signupsTrend: trend, totalMembers: 212, membersByPlan: { free: 120, starter: 40, growth: 30, pro: 18, elite: 4 }, activeToday: 17,
  emailStats: { campaignsSent: 6, openRate: 41, clickRate: 9, totalSent: 1200 }, smsSentThisMonth: 320, surveyCompletionRate: 72, surveyCompleted: 153, referralConversions: 5, referralRegistered: 14,
  npsTrend: [], npsScore: 46, unreadMessages: 3, weeklyDigest: { signups: dg(21, 15), messages: dg(180, 205), calls: dg(0, 0) }, topEngagedMembers: [{ name: "Ana Example", plan: "pro", messages_sent: 31, tasks_done: 9 }, { name: "Ben Sample", plan: "growth", messages_sent: 22, tasks_done: 4 }],
  aiUsage: { features: [{ type: "bio", label: "Bio", uses: 40, credits_used: 120 }], totalUses: 40, totalCredits: 120 }, contentActivity: { postsThisWeek: 12, byPlatform: { instagram: 8, youtube: 4 } }, mrr: { estimated: 4120, goal: 10000, byPlan: [{ plan: "starter", count: 40 }, { plan: "growth", count: 30 }] },
};
const card = {
  tz: ZONE, windows: { current: { start: "2026-12-04", end: "2026-12-10" }, previous: { start: "2026-11-27", end: "2026-12-03" } },
  scorecard: { signups: { available: true, signups: { current: 21, previous: 15 }, onboardingComplete: { current: 12, previous: 9 }, verifiedCharge: { available: true, current: 4, previous: 3 } },
    revenue: { available: true, byCurrency: [{ currency: "usd", current: { grossCents: 129600, payments: 9 }, previous: { grossCents: 98000, payments: 7 } }, { currency: "eur", current: { grossCents: 19900, payments: 1 }, previous: { grossCents: 0, payments: 0 } }] } },
  activation: { available: false, reason: "No proven activation event is recorded, so none is shown." },
  attention: { needsReview: { available: true, total: 2, items: [{ id: "p1", amountCents: 4900, currency: "usd", paidAt: "2026-12-03T10:00:00Z", reason: "plan mismatch", name: "Cy Fictional", email: null }] },
    overdueTasks: { available: true, total: 1, items: [{ id: "t1", title: "Call Dee Example", dueAt: "2026-12-08T09:00:00", contactId: "c1", contact: "Dee Example" }] } },
};

const browser = await chromium.launch();
const seen: string[] = []; let blocked = 0;
async function shot(name: string, viewport: { width: number; height: number }, mode: "ok" | "partial" | "down") {
  const ctx = await browser.newContext({ viewport, timezoneId: ZONE, deviceScaleFactor: 1 });
  await ctx.route("**/*", r => { const h = new URL(r.request().url()).hostname; if (h === "127.0.0.1" || h === "localhost") return r.fallback(); blocked++; return r.abort(); });
  await ctx.route("**/api/**", r => {
    const u = new URL(r.request().url()); seen.push(u.pathname + u.search);
    if (u.pathname === "/api/auth/me") return r.fulfill({ json: { id: "a", role: "admin", name: "Fictional Admin", email: "admin@example.test", surveyCompleted: true, planConfirmed: true } });
    if (u.pathname === "/api/admin/overview-stats") return mode === "down" ? r.fulfill({ status: 500, json: { message: "boom" } }) : r.fulfill({ json: mode === "partial" ? { ...stats, unavailable: ["trend", "plans", "digestMessages", "nps", "sms"], signupsTrend: [], membersByPlan: { free: 0, starter: 0, growth: 0, pro: 0, elite: 0 }, smsSentThisMonth: 0, npsScore: null, weeklyDigest: { ...stats.weeklyDigest, messages: dg(0, 0) } } : stats });
    if (u.pathname === "/api/admin/overview-scorecard") return r.fulfill({ json: card });
    if (u.pathname === "/api/admin/lead-calendar") return r.fulfill({ json: { month: "2026-12", tz: ZONE, total: 0, days: {} } });
    if (u.pathname === "/api/admin/growth-summary") return r.fulfill({ status: 500, json: {} });
    return r.fulfill({ json: u.pathname === "/api/admin/project-trackers" ? {} : [] });
  });
  const page = await ctx.newPage(); await page.goto(CLIENT + "/admin"); await page.locator('[data-testid="overview-scorecard"]').waitFor({ timeout: 60000 });
  await page.getByRole("button", { name: "Decline" }).click({ timeout: 3000 }).catch(() => {}); // cookie banner would cover the shot
  await page.waitForTimeout(1200);
  if (mode === "ok") { // the viewer-local clock sits next to the world clocks and shows the browser zone
    const txt = await page.locator('[data-testid="viewer-local-clock"]').innerText(); assert.match(txt, /Your time · Asia\/Dubai/i);
    assert.ok(txt.match(/(\d\d):\d\d:\d\d (AM|PM)/), "ticking clock shown");
  }
  if (mode !== "ok") { const body = await page.locator("body").innerText(); assert.match(body, /Unavailable/); }
  if (mode === "partial") { const body = await page.locator("body").innerText(); assert.match(body, /Signup trend unavailable/); assert.match(body, /Plan distribution unavailable/); }
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true }); await ctx.close();
}
await shot("overview-desktop", { width: 1440, height: 900 }, "ok");
await shot("overview-mobile", { width: 390, height: 844 }, "ok");
await shot("overview-desktop-partial-failure", { width: 1440, height: 900 }, "partial");
await shot("overview-mobile-request-failed", { width: 390, height: 844 }, "down");

// Elite Members page: the Signup Calendar must ask for the same zone.
{ const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: ZONE });
  await ctx.route("**/*", r => { const h = new URL(r.request().url()).hostname; if (h === "127.0.0.1" || h === "localhost") return r.fallback(); blocked++; return r.abort(); });
  await ctx.route("**/api/**", r => { const u = new URL(r.request().url()); seen.push(u.pathname + u.search); if (u.pathname === "/api/auth/me") return r.fulfill({ json: { id: "a", role: "admin", name: "A", email: "a@example.test", surveyCompleted: true, planConfirmed: true } }); if (u.pathname === "/api/admin/lead-calendar") return r.fulfill({ json: { month: "2026-12", tz: ZONE, total: 0, days: {} } }); return r.fulfill({ json: [] }); });
  const page = await ctx.newPage(); await page.goto(CLIENT + "/admin/all-clients"); await page.locator('[data-testid="lead-calendar"]').waitFor({ timeout: 60000 });
  assert.match(await page.locator('[data-testid="lead-calendar"]').innerText(), /Asia\/Dubai \(your browser's time zone\)/); await ctx.close(); }

const z = (p: string) => seen.filter(s => s.startsWith(p)).map(s => new URL("http://x" + s).searchParams.get("tz"));
const report = { scorecardTz: [...new Set(z("/api/admin/overview-scorecard"))], statsTz: [...new Set(z("/api/admin/overview-stats"))], calendarTz: [...new Set(z("/api/admin/lead-calendar"))], externalBlocked: blocked };
assert.deepEqual(report.scorecardTz, [ZONE]); assert.deepEqual(report.statsTz, [ZONE]); assert.deepEqual(report.calendarTz, [ZONE]);
console.log(JSON.stringify({ ok: true, ...report, note: "UTC differs: 2026-12-09T20:30Z is Dec 10 in Asia/Dubai, Dec 9 in UTC (server boundary test in tests/adminScorecard.test.ts)" }, null, 2));
await browser.close();
