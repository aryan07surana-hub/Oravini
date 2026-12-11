// Product-copy, navigation and "disabled path" assertions (source-level; no browser, no network).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { YOUTUBE_UNCONFIRMABLE_COPY, SELF_IDEAS_OFF_COPY, VERIFIED_SHORT_EVIDENCE } from "../shared/creatorEvidence";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const CREATOR_FILES = ["shared/creatorEvidence.ts", "server/creatorWorkflow.ts", "server/creatorDeps.ts", "client/src/lib/creatorApi.ts",
  "client/src/components/creator/BreakoutsSection.tsx", "client/src/components/creator/PostNextView.tsx", "client/src/components/creator/ContentIdeasTabs.tsx", "client/src/components/creator/LeadPanel.tsx"];

test("honest YouTube copy; no promise of a Shorts-only playlist/shelf check anywhere in product code", () => {
  assert.match(YOUTUBE_UNCONFIRMABLE_COPY, /can't confirm which YouTube videos are Shorts/);
  assert.deepEqual(VERIFIED_SHORT_EVIDENCE.youtube, []);
  for (const f of CREATOR_FILES) assert.doesNotMatch(read(f), /Shorts-only playlist|Shorts shelf|shorts playlist|UUSH|yt_shorts_playlist/i, f);
});

test("competitor YouTube collection is disabled: no scan code, no cron entry, no recent-videos call", () => {
  const wf = read("server/creatorWorkflow.ts"), cron = read("server/cron.ts"), deps = read("server/creatorDeps.ts");
  assert.doesNotMatch(wf, /getRecentVideos|scanYoutube|scanAllYoutube|getYouTubeChannelRecentVideos/);
  assert.doesNotMatch(cron, /scanAllYoutubeAccounts|creatorDeps|YoutubeAccount/);
  assert.doesNotMatch(deps, /getYouTubeChannelRecentVideos|getRecentVideos/);
  assert.match(deps, /getYouTubeChannelStats/, "channel lookup (standard quota) remains");
});

test("Tracking-based ideas fail closed with plain copy", () => {
  assert.match(SELF_IDEAS_OFF_COPY, /off for now/);
  assert.doesNotMatch(read("shared/creatorEvidence.ts"), /export function selfIdeas/);
  assert.match(read("server/creatorWorkflow.ts"), /Fail closed/);
});

test("AI draft reuses the script metering helpers, ledger calls and the /api/ai rate-limited prefix", () => {
  const wf = read("server/creatorWorkflow.ts"), deps = read("server/creatorDeps.ts"), routes = read("server/routes.ts");
  assert.match(wf, /createRefundOnce/); assert.match(wf, /generateScriptWithRefund/); assert.match(wf, /withRefundNote/);
  assert.match(wf, /app\.post\("\/api\/ai\/creator-draft"/);
  assert.match(deps, /SCRIPT_CREDIT_COST/);
  for (const d of ["AI Script / Coach generation\"", "AI Script / Coach generation (AI failed)\""]) { assert.ok(deps.includes(d) && routes.includes(d), `same ledger description: ${d}`); }
  assert.match(read("server/security.ts"), /app\.use\("\/api\/ai", aiLimiter\)/);
});

test("Post Next is reached only through Content Ideas (one navigation scheme)", () => {
  const ideas = read("client/src/pages/client/AIIdeas.tsx"), tabs = read("client/src/components/creator/ContentIdeasTabs.tsx"), app = read("client/src/App.tsx"), api = read("client/src/lib/creatorApi.ts");
  assert.match(ideas, /<ContentIdeasTabs tab="generate" \/>/); assert.match(ideas, /<ContentIdeasTabs tab="post-next" \/>/); assert.match(ideas, /<PostNextView \/>/);
  assert.match(tabs, /"Post Next"/); assert.match(tabs, /"Generate ideas"/); assert.match(tabs, /postNextPath\(\)/);
  assert.match(api, /\/ai-ideas\?tab=post-next/);
  assert.match(app, /<Route path="\/post-next">\{\(\) => <Redirect to="\/ai-ideas\?tab=post-next" \/>\}<\/Route>/);
  assert.doesNotMatch(app, /PostNextPage/);
  assert.doesNotMatch(read("client/src/components/layout/ClientLayout.tsx"), /Post Next|post-next/, "no second nav entry in the sidebar");
  assert.match(ideas, /Choose Platform/, "existing script/idea generator retained");
});

test("preview + fixtures stay out of product code and the production build", () => {
  for (const f of CREATOR_FILES.concat(["client/src/pages/client/AIIdeas.tsx", "client/src/App.tsx", "client/src/pages/client/CompetitorStudy.tsx"])) {
    assert.doesNotMatch(read(f), /preview\/|creatorFixtures|creatorPreview/, f);
  }
  assert.doesNotMatch(read("vite.config.ts"), /creator-preview/, "preview html is not a build input");
  assert.match(read("client/src/preview/creatorPreview.tsx"), /window\.fetch = async/, "preview blocks the network");
});

// The route fixture also asserts both actual stored values.
test("Post Next's saved type is selectable in the existing Tracking editor", () => {
  const editor = read("client/src/pages/client/TrackingPages.tsx");
  assert.match(editor, /<Select value={form.contentType}/);
  assert.match(editor, /isYt \? <SelectItem value="video">Video<\/SelectItem> :/);
  assert.match(editor, /<SelectItem value="reel">Reel<\/SelectItem>/);
});
