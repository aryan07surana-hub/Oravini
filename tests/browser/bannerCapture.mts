/**
 * Project Tracker banner + AI credit-debit card: settled captures (light and dark) and measured text contrast.
 * Fictional data, every /api call stubbed, external requests aborted. Sandbox only.
 *   npx vite --port 5199 --host 127.0.0.1 &
 *   PLAYWRIGHT_PATH=$(npm root -g)/playwright npx tsx tests/browser/bannerCapture.mts <outDir> <prefix> [--assert]
 * Contrast is measured from real pixels: text colour from the computed style, background from a second render
 * of the same element with all text made transparent (so gradients and overlays are included). Worst pixel wins.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const [OUT = ".", PREFIX = "shot"] = process.argv.slice(2); const MUST_PASS = process.argv.includes("--assert");
const CLIENT = "http://127.0.0.1:5199"; const MIN = 4.5;

const dg = (a: number, b: number) => ({ thisWeek: a, lastWeek: b, delta: a - b, pct: b ? Math.round(((a - b) / b) * 100) : null });
const stats = {
  unavailable: [], tz: "UTC", signupsThisMonth: 38, signupsTrend: [{ date: "12/01", count: 2 }, { date: "12/02", count: 5 }], totalMembers: 212, membersByPlan: { free: 120, starter: 40, growth: 30, pro: 18, elite: 4 }, activeToday: 17,
  emailStats: { campaignsSent: 6, openRate: 41, clickRate: 9, totalSent: 1200 }, smsSentThisMonth: 320, surveyCompletionRate: 72, surveyCompleted: 153, referralConversions: 5, referralRegistered: 14, npsTrend: [], npsScore: 46, unreadMessages: 0,
  weeklyDigest: { signups: dg(21, 15), messages: dg(180, 205), calls: dg(3, 3) }, topEngagedMembers: [],
  // fictional ledger rows: bio 6 debit events = 18 credits; hooks 4 events = 20 credits
  aiUsage: { features: [{ type: "bio_generator", label: "Bio", uses: 6, credits_used: 18 }, { type: "hooks", label: "Hooks", uses: 4, credits_used: 20 }], totalUses: 10, totalCredits: 38 },
  contentActivity: { postsThisWeek: 0, byPlatform: {} }, mrr: { estimated: 0, goal: 10000, byPlan: [] },
};
const browser = await chromium.launch(); let blocked = 0; const results: any = {};

async function run(theme: "light" | "dark") {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, timezoneId: "UTC" });
  await ctx.route("**/*", r => { const h = new URL(r.request().url()).hostname; if (h === "127.0.0.1" || h === "localhost") return r.fallback(); blocked++; return r.abort(); });
  await ctx.route("**/api/**", r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/auth/me") return r.fulfill({ json: { id: "a", role: "admin", name: "Fictional Admin", email: "admin@example.test", surveyCompleted: true, planConfirmed: true } });
    if (u.pathname === "/api/admin/overview-stats") return r.fulfill({ json: stats });
    if (u.pathname === "/api/admin/project-trackers") return r.fulfill({ json: { metrics: { activeProjects: 7, blockedProjects: 2, approvalsPending: 4 } } });
    if (u.pathname === "/api/admin/overview-scorecard") return r.fulfill({ status: 500, json: {} });
    return r.fulfill({ json: [] });
  });
  await ctx.addInitScript("window.__name = (f) => f;"); // tsx/esbuild helper used inside page.evaluate callbacks
  const page = await ctx.newPage(); await page.goto(CLIENT + "/admin");
  await page.locator("text=Project Tracker command center is live").waitFor({ timeout: 60000 });
  await page.getByRole("button", { name: "Decline" }).click({ timeout: 3000 }).catch(() => {});
  if (theme === "dark") await page.evaluate(() => { const c = document.documentElement.classList; c.remove("calm-light"); c.add("dark"); });
  await page.waitForTimeout(2500); // charts and transitions settle
  const banner = page.locator("text=Project Tracker command center is live").locator('xpath=ancestor::div[contains(@class,"border-card-border")][1]');
  await banner.scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
  const cta = banner.getByRole("link", { name: /Open Project Tracker/ });
  const targets: [string, any][] = [["title", banner.getByText("Project Tracker command center is live")], ["body", banner.getByText(/Track all Tier 5 client missions/)],
    ["chip-Active", banner.getByText("Active", { exact: true })], ["chip-Blocked", banner.getByText("Blocked", { exact: true })], ["chip-Approvals", banner.getByText("Approvals", { exact: true })],
    ["chip-count", banner.locator("p.text-lg").first()], ["cta", cta]];
  // The CTA is a rounded pill: its bounding rectangle includes corner pixels that belong to the card behind it,
  // not to the text background. Sample only the straight middle section (16px = rounded-2xl radius), minus 3px top/bottom for anti-aliased edge pixels.
  const insetBox = async (name: string, loc: any) => { const b = await loc.boundingBox(); if (!b || name !== "cta") return b; return { x: b.x + 16, y: b.y + 3, width: Math.max(1, b.width - 32), height: Math.max(1, b.height - 6) }; };
  const measure = async (state: string) => {
    const info = await Promise.all(targets.map(async ([name, loc]) => ({ name, color: await loc.evaluate((el: Element) => getComputedStyle(el).color), box: await insetBox(name, loc) })));
    const bb = (await banner.boundingBox())!;
    const withText = await banner.screenshot();
    await page.addStyleTag({ content: "[data-mt] , [data-mt] * { color: transparent !important; -webkit-text-fill-color: transparent !important; } [data-mt] svg { visibility: hidden !important; }" });
    await banner.evaluate((el: Element) => el.setAttribute("data-mt", "1"));
    const bgOnly = await banner.screenshot();
    await banner.evaluate((el: Element) => el.removeAttribute("data-mt"));
    const out = await page.evaluate(async ({ info, bb, bg }: any) => {
      const img = new Image(); img.src = "data:image/png;base64," + bg; await img.decode();
      const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height; const g = cv.getContext("2d")!; g.drawImage(img, 0, 0);
      const s = img.width / bb.width, lum = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
      return info.map((t: any) => {
        const m = t.color.match(/[\d.]+/g).map(Number), fg = [m[0], m[1], m[2]], a = m[3] ?? 1; if (!t.box) return { name: t.name, ratio: null };
        const x0 = Math.max(0, Math.floor((t.box.x - bb.x) * s)), y0 = Math.max(0, Math.floor((t.box.y - bb.y) * s)), w = Math.max(1, Math.floor(t.box.width * s)), h = Math.max(1, Math.floor(t.box.height * s));
        const d = g.getImageData(x0, y0, Math.min(w, img.width - x0), Math.min(h, img.height - y0)).data; let worst = 99;
        for (let i = 0; i < d.length; i += 4 * 3) { const bgc = [d[i], d[i + 1], d[i + 2]]; const eff = fg.map((v: number, k: number) => v * a + bgc[k] * (1 - a)); const L1 = lum(eff), L2 = lum(bgc); worst = Math.min(worst, (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)); }
        return { name: t.name, color: t.color, ratio: Math.round(worst * 100) / 100 };
      });
    }, { info, bb, bg: bgOnly.toString("base64") });
    results[`${theme}-${state}`] = out;
    await page.screenshot({ path: `${OUT}/${PREFIX}-banner-${theme}-${state}.png`, clip: { x: Math.max(0, bb.x - 12), y: Math.max(0, bb.y - 12), width: Math.min(1280, bb.width + 24), height: bb.height + 24 } }).catch(() => {});
    void withText;
  };
  await banner.screenshot({ path: `${OUT}/${PREFIX}-banner-${theme}.png` });
  await measure("rest");
  await cta.hover(); await page.waitForTimeout(500); await banner.screenshot({ path: `${OUT}/${PREFIX}-banner-${theme}-hover.png` }); await measure("hover");
  await page.mouse.move(5, 5); await page.keyboard.press("Shift"); await cta.focus(); await page.waitForTimeout(400); await banner.screenshot({ path: `${OUT}/${PREFIX}-banner-${theme}-focus.png` }); await measure("focus");
  // AI credit-debit card, settled
  const ai = page.locator("text=/Credit debits by feature|AI Feature Usage/i").first().locator('xpath=ancestor::div[contains(@class,"border-card-border")][1]');
  await ai.scrollIntoViewIfNeeded(); await page.waitForTimeout(2500);
  const bars = ai.locator(".recharts-bar-rectangle").first(); await bars.hover().catch(() => {}); await page.waitForTimeout(600);
  await ai.screenshot({ path: `${OUT}/${PREFIX}-ai-card-${theme}.png` });
  results[`${theme}-ai-text`] = (await ai.innerText()).replace(/\s+/g, " ").trim();
  await ctx.close();
}
await run("light"); await run("dark");
const failing = Object.entries(results).filter(([k]) => !k.endsWith("ai-text")).flatMap(([k, rows]: any) => rows.filter((r: any) => r.ratio !== null && r.ratio < MIN).map((r: any) => `${k}/${r.name}=${r.ratio}`));
console.log(JSON.stringify({ min: MIN, externalBlocked: blocked, failing, results }, null, 1));
if (MUST_PASS) assert.deepEqual(failing, [], "text contrast below 4.5:1");
await browser.close();
