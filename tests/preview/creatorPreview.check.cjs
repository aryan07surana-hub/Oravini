// Browser check for the fixture-only preview. Run: vite dev server on :5199, then
//   NODE_PATH=$(npm root -g):$PWD/node_modules node tests/preview/creatorPreview.check.cjs [shotsDir]
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const B = "http://127.0.0.1:5199/creator-preview.html";
const S = (process.argv[2] || "/tmp/creator-shots") + "/";
require("node:fs").mkdirSync(S, { recursive: true });
const box = async (loc) => (await loc.boundingBox());

(async () => {
  const browser = await chromium.launch();
  const errs = []; const external = [];
  const open = async (q, w = 1440, h = 1000) => {
    const p = await browser.newPage({ viewport: { width: w, height: h } });
    p.on("pageerror", (e) => errs.push(String(e)));
    // Abort anything non-local (the app stylesheet @imports Google Fonts); data requests must never leave localhost.
    await p.route("**/*", (route) => {
      const r = route.request(); const u = new URL(r.url());
      if (["127.0.0.1", "localhost"].includes(u.hostname) || !u.protocol.startsWith("http")) return route.continue();
      if (!["stylesheet", "font", "image"].includes(r.resourceType())) external.push(`${r.resourceType()} ${r.url()}`);
      return route.abort();
    });
    await p.goto(B + q); return p;
  };
  const t = (p, id) => p.getByTestId(id);
  const shot = (p, n) => p.screenshot({ path: S + n + ".png", fullPage: false });

  // 1) Competitor Study desktop: blue lead panel, two columns, filters, inline reasons
  let p = await open("?scenario=happy");
  await t(p, "list-breakouts").waitFor();
  assert.ok(await t(p, "lead-panel").isVisible());
  assert.match(await t(p, "lead-panel").innerText(), /Breakouts this week/);
  const src = await box(t(p, "col-sources")), wl = await box(t(p, "col-watchlist"));
  assert.ok(wl.x > src.x + src.width - 4 && Math.abs(wl.y - src.y) < 40, "two columns on wide desktop: source cards left, watchlist right");
  assert.ok((await p.locator("body").innerText()).includes("ORAVINI"), "real product shell/branding");
  assert.equal(await p.locator('[data-testid^="breakout-"]').count(), 1);
  assert.match(await t(p, "reason-w-ig-learning").innerText(), /Learning/);
  assert.match(await t(p, "reason-w-ig-error").innerText(), /lookup failed/);
  await shot(p, "01-competitor-feed-desktop");
  await t(p, "filter-youtube").click(); await p.waitForTimeout(400);
  assert.equal(await p.locator('[data-testid^="breakout-"]').count(), 0);
  const ytReason = await t(p, "reason-w-yt-sample").innerText();
  assert.match(ytReason, /can't confirm which YouTube videos are Shorts/);
  assert.doesNotMatch(await p.locator("body").innerText(), /playlist|new data access|Shorts shelf/i, "no promise of an unavailable Shorts check");
  await shot(p, "02-competitor-youtube-filter");
  await t(p, "filter-instagram").click(); await p.waitForTimeout(400);
  assert.equal(await p.locator('[data-testid^="breakout-"]').count(), 1);
  await t(p, "filter-all").click(); await p.waitForTimeout(300);

  // 2) Review: observed vs tentative pattern vs editable angle, side by side on desktop
  await t(p, "button-review-Hit1abc").click(); await t(p, "section-observed").waitFor();
  assert.match(await t(p, "text-baseline").innerText(), /median 10,000/);
  const ob = await box(t(p, "section-observed")), tr = await box(t(p, "section-try")), tp = await box(t(p, "section-tentative"));
  assert.ok(tr.x > ob.x + ob.width - 4 && tp.x > ob.x + ob.width - 4 && tp.y < tr.y, "observed left; pattern above angle on the right");
  assert.match(await t(p, "section-tentative").innerText(), /not evidence/i);
  await t(p, "input-angle").fill("My own angle about X"); await t(p, "format-both").click();
  await shot(p, "03-review-desktop");
  await t(p, "button-adapt").click();

  // 3) Adapt lands in Content Ideas > Post Next (single navigation scheme), keeps angle/format/source
  await t(p, "editor").waitFor();
  assert.equal(await t(p, "tab-post-next").getAttribute("aria-selected"), "true");
  assert.equal(await t(p, "input-angle").inputValue(), "My own angle about X");
  assert.match(await t(p, "source-box").innerText(), /instagram\.com\/reel\/Hit1abc/);
  const reel = await box(t(p, "block-reel")), short = await box(t(p, "block-short")), side = await box(t(p, "col-side")), main = await box(t(p, "col-draft")), plan = await box(t(p, "block-plan"));
  assert.ok(short.x > reel.x + reel.width - 4 && Math.abs(short.y - reel.y) < 4, "Reel and Short variants side by side");
  assert.ok(plan.y + plan.height <= reel.y + 4, "one core plan above both variants");
  assert.ok(side.x > main.x + main.width - 4, "source evidence + next steps on the right");
  assert.match(await t(p, "text-short-note").innerText(), /Competitor Short data isn't available/);
  assert.equal(await t(p, "button-ready").isDisabled(), true);
  await shot(p, "04-draft-desktop-both");
  await t(p, "input-plan").fill("shared plan"); await t(p, "input-reel-hook").fill("rh"); await t(p, "input-reel-caption").fill("rc");
  await t(p, "input-short-hook").fill("sh"); await t(p, "input-short-title").fill("st");
  await t(p, "button-ready").click(); await t(p, "badge-ready").waitFor();
  await t(p, "input-live-instagram").fill("https://www.instagram.com/reel/Mine123abc/"); await t(p, "input-date-instagram").fill("2026-06-09");
  await t(p, "button-attach-instagram").click(); await t(p, "attached-instagram").waitFor();
  await t(p, "input-live-youtube").fill("https://www.youtube.com/shorts/dQw4w9WgXcQ"); await t(p, "input-date-youtube").fill("2026-06-09");
  await t(p, "button-attach-youtube").click(); await t(p, "attached-youtube").waitFor();
  await shot(p, "05-draft-ready-linked");
  await t(p, "link-tracking-youtube").click();
  assert.equal(await t(p, "tracking-path").innerText(), "/tracking/content/youtube");
  await p.close();

  // 4) Content Ideas: generator keeps working and Post Next is the discoverable second tab
  p = await open("?scenario=happy&page=generate");
  await t(p, "content-ideas-tabs").waitFor();
  assert.equal(await t(p, "tab-generate").getAttribute("aria-selected"), "true");
  assert.match(await p.locator("body").innerText(), /Choose Platform/, "existing generator retained");
  await t(p, "tab-post-next").click(); await t(p, "list-ideas").waitFor();
  assert.equal(await p.locator('[data-testid="tab-post-next"]').count(), 1, "single entry, no second nav scheme");
  assert.match(await t(p, "lead-panel").innerText(), /Post Next/);
  const ideas = await box(t(p, "col-ideas")), aside = await box(t(p, "col-helpers"));
  assert.ok(aside.x > ideas.x + ideas.width - 4, "feed: ideas left, helper cards right on desktop");
  await p.waitForTimeout(300);
  assert.ok((await p.locator('[data-testid="idea-source"]').allInnerTexts()).every((s) => /competitor study/i.test(s)), "only source-backed competitor ideas");
  await t(p, "list-insufficient").getByText(/Show \d+ more/).click();
  assert.match(await t(p, "list-insufficient").innerText(), /Ideas from your own Tracking posts are off for now/);
  await shot(p, "06-post-next-feed-desktop");
  await t(p, "ideas-filter-youtube").click(); await p.waitForTimeout(500);
  assert.equal(await p.locator('[data-testid="idea-competitor"]').count(), 0);
  assert.match(await t(p, "empty-ideas").innerText(), /No evidence-backed ideas/);
  await shot(p, "07-post-next-youtube-filter");
  await t(p, "tab-generate").click(); await p.getByText("Choose Platform").waitFor();
  await p.close();

  // 5) Learning first-time journey + empty
  p = await open("?scenario=learning");
  await t(p, "empty-breakouts").waitFor();
  assert.match(await t(p, "empty-breakouts").innerText(), /Still learning/);
  assert.equal(await t(p, "badge-state-ready").count(), 0);
  assert.match(await t(p, "reason-w-ig-learning").innerText(), /need 5 earlier/);
  await shot(p, "08-learning-desktop");
  await p.close();
  p = await open("?scenario=empty");
  await t(p, "empty-breakouts").waitFor();
  assert.match(await t(p, "empty-breakouts").innerText(), /Start here/);
  await p.close();

  // 6) Failed save: edits preserved, retry, no Ready, no navigation; then Ready-step failure
  p = await open("?scenario=happy&page=post-next&failsave=1");
  await t(p, "button-scratch").click(); await t(p, "editor").waitFor();
  await t(p, "input-angle").fill("scratch angle"); await t(p, "input-plan").fill("plan text");
  await t(p, "input-reel-hook").fill("hook"); await t(p, "input-reel-caption").fill("caption");
  await t(p, "button-ready").click(); await t(p, "banner-save-error").waitFor();
  assert.equal(await t(p, "badge-ready").count(), 0, "must not show Ready");
  assert.equal(await t(p, "section-publish").count(), 0);
  assert.equal(await t(p, "editor").count(), 1, "still on the draft; no navigation");
  assert.equal(await t(p, "input-plan").inputValue(), "plan text");
  assert.ok(await t(p, "text-unsaved").isVisible());
  await shot(p, "09-save-failed-retry");
  await t(p, "button-retry").click(); await t(p, "badge-ready").waitFor();
  await t(p, "input-reel-hook").fill("hook v2"); await t(p, "preview-fail-ready").click(); await t(p, "button-ready").click();
  await t(p, "banner-save-error").waitFor();
  assert.match(await t(p, "banner-save-error").innerText(), /not marked Ready/);
  assert.equal(await t(p, "badge-ready").count(), 0);
  await t(p, "button-retry").click(); await t(p, "badge-ready").waitFor();
  await p.close();

  // 7) Narrow widths stack (mobile)
  p = await open("?scenario=happy", 390, 900);
  await t(p, "list-breakouts").waitFor();
  const s2 = await box(t(p, "col-sources")), w2 = await box(t(p, "col-watchlist"));
  assert.ok(w2.y > s2.y + s2.height - 4 && Math.abs(w2.x - s2.x) < 8, "stacked on narrow widths");
  await shot(p, "10-competitor-mobile");
  await t(p, "button-review-Hit1abc").click(); await t(p, "section-observed").waitFor();
  const o3 = await box(t(p, "section-observed")), y3 = await box(t(p, "section-try"));
  assert.ok(y3.y > o3.y + o3.height - 4, "review stacks on mobile");
  await shot(p, "11-review-mobile");
  await p.close();

  await browser.close();
  assert.deepEqual(external, [], "no data/script requests left localhost (only blocked font/style assets)");
  console.log(errs.length ? "PAGE ERRORS:\n" + errs.join("\n") : "PREVIEW CHECKS PASSED (no page errors, no external requests)");
  if (errs.length) process.exit(1);
})().catch((e) => { console.error("FAIL", e.message.split("\n").slice(0, 8).join("\n")); process.exit(1); });
