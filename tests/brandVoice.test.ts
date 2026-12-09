import test from "node:test";
import assert from "node:assert/strict";
import { pool, storage } from "../server/storage";
import {
  autoBuildBrandVoice, brandVoiceEligibility, cleanCaptions, collectInstagramCaptions,
  formatBrandVoiceBlock, getBrandVoiceContext, refreshBrandVoiceForConnectedUsers, BRAND_VOICE_STALE_MS,
} from "../server/brandVoice";

const NOW = Date.UTC(2026, 11, 8);
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000);

test("eligibility: missing data and too few captions never build", () => {
  assert.deepEqual(brandVoiceEligibility(0, null, NOW), { captionCount: 0, eligible: false, shouldBuild: false, reason: "no_data" });
  assert.equal(brandVoiceEligibility(NaN, null, NOW).reason, "no_data");
  assert.equal(brandVoiceEligibility(-3, null, NOW).reason, "no_data");
  const four = brandVoiceEligibility(4, null, NOW);
  assert.equal(four.eligible, false); assert.equal(four.shouldBuild, false); assert.equal(four.reason, "too_few");
});
test("eligibility: 5+ captions and no profile builds", () => {
  const e = brandVoiceEligibility(5, null, NOW);
  assert.equal(e.eligible, true); assert.equal(e.shouldBuild, true); assert.equal(e.reason, "no_profile");
});
test("eligibility: 7-day staleness boundary", () => {
  assert.equal(brandVoiceEligibility(8, { lastAnalyzedAt: daysAgo(6) }, NOW).shouldBuild, false);
  assert.equal(brandVoiceEligibility(8, { lastAnalyzedAt: daysAgo(6) }, NOW).reason, "fresh");
  assert.equal(brandVoiceEligibility(8, { lastAnalyzedAt: new Date(NOW - BRAND_VOICE_STALE_MS) }, NOW).shouldBuild, false); // exactly 7d is not older than 7d
  assert.equal(brandVoiceEligibility(8, { lastAnalyzedAt: daysAgo(8) }, NOW).reason, "stale");
  assert.equal(brandVoiceEligibility(8, { lastAnalyzedAt: daysAgo(8).toISOString() }, NOW).shouldBuild, true);
  assert.equal(brandVoiceEligibility(8, { lastAnalyzedAt: null }, NOW).reason, "stale"); // profile without a date
  assert.equal(brandVoiceEligibility(3, { lastAnalyzedAt: daysAgo(30) }, NOW).shouldBuild, false); // stale but too few captions
});
test("cleanCaptions drops blanks/non-strings, dedupes, caps at 20", () => {
  assert.deepEqual(cleanCaptions(["  a ", "A", "", "   ", null, 5, undefined, "b"]), ["a", "b"]);
  assert.equal(cleanCaptions(Array.from({ length: 50 }, (_, i) => `caption ${i}`)).length, 20);
});
test("prompt block matches the legacy inline text and is empty without a profile", () => {
  assert.equal(formatBrandVoiceBlock(null), "");
  const p = { tone: "casual", sentenceStructure: "short punchy", punctuationStyle: "minimal", perspective: "first person", voiceFingerprint: "casual tone + short punchy sentences + minimal style", uniquePatterns: ["conversational openers", "value-driven language"] };
  assert.equal(formatBrandVoiceBlock(p),
    "BRAND VOICE (match this EXACTLY):\nTone: casual\nSentence structure: short punchy\nPunctuation style: minimal\nPerspective: first person\nVoice fingerprint: casual tone + short punchy sentences + minimal style\nUnique patterns: conversational openers, value-driven language\n\n");
  assert.ok(!formatBrandVoiceBlock({ ...p, uniquePatterns: [] }).includes("Unique patterns"));
});
test("getBrandVoiceContext never throws", async () => {
  (storage as any).getBrandVoiceProfile = async () => { throw new Error("db down"); };
  assert.equal(await getBrandVoiceContext("u1"), "");
  assert.equal(await getBrandVoiceContext(""), "");
  (storage as any).getBrandVoiceProfile = async () => undefined;
  assert.equal(await getBrandVoiceContext("u1"), "");
});

const captions = (n: number) => Array.from({ length: n }, (_, i) => ({ caption: `Here's the thing about post ${i}. Pro tip: keep it short!` }));
const stub = (rows: any[], reels: any[] = [], profile: any = undefined) => {
  const saved: any[] = [];
  (pool as any).query = async (sql: string) => { if (/FROM instagram_unified_media/.test(sql)) return { rows }; throw new Error("unexpected " + sql); };
  (storage as any).getAiHistory = async () => (reels.length ? [{ output: { reels } }] : []);
  (storage as any).getBrandVoiceProfile = async () => profile;
  (storage as any).upsertBrandVoiceProfile = async (d: any) => { saved.push(d); return { ...d }; };
  return saved;
};

test("collect uses synced IG data (unified media + coach-lab IG reels), not manual posts", async () => {
  (storage as any).getContentPosts = async () => { throw new Error("must not read manual content_posts"); };
  stub(captions(3), [
    { id: "ig_1", source: "instagram", transcript: "reel caption one", postedAt: "2026-11-01" },
    { id: "m_2", source: "manual", transcript: "manual paste, ignore" },
    { id: "ig_3", source: "instagram", hook: "hook only", transcript: "", postedAt: "2026-11-02" },
  ]);
  const c = await collectInstagramCaptions("u1");
  assert.equal(c.length, 5);
  assert.ok(!c.includes("manual paste, ignore"));
});
test("collect survives missing tables", async () => {
  (pool as any).query = async () => { throw new Error('relation "instagram_unified_media" does not exist'); };
  (storage as any).getAiHistory = async () => { throw new Error("nope"); };
  assert.deepEqual(await collectInstagramCaptions("u1"), []);
});
test("autoBuild: builds with 5+ captions and no profile", async () => {
  const saved = stub(captions(5));
  const s = await autoBuildBrandVoice("u1", { now: NOW });
  assert.equal(s.built, true); assert.equal(saved.length, 1);
  assert.equal(saved[0].userId, "u1"); assert.equal(saved[0].analyzedPostsCount, 5);
  assert.ok(saved[0].voiceFingerprint); assert.ok(saved[0].uniquePatterns.includes("conversational openers"));
});
test("autoBuild: skips with 4 captions, fresh profile; refreshes stale profile", async () => {
  let saved = stub(captions(4));
  assert.equal((await autoBuildBrandVoice("u2", { now: NOW })).built, false); assert.equal(saved.length, 0);
  saved = stub(captions(9), [], { lastAnalyzedAt: daysAgo(2) });
  const fresh = await autoBuildBrandVoice("u3", { now: NOW });
  assert.equal(fresh.built, false); assert.equal(fresh.reason, "fresh"); assert.equal(saved.length, 0);
  saved = stub(captions(9), [], { lastAnalyzedAt: daysAgo(10) });
  assert.equal((await autoBuildBrandVoice("u4", { now: NOW })).built, true); assert.equal(saved.length, 1);
});
test("autoBuild force rebuilds a fresh profile but never below 5 captions", async () => {
  let saved = stub(captions(9), [], { lastAnalyzedAt: daysAgo(1) });
  assert.equal((await autoBuildBrandVoice("u5", { force: true, now: NOW })).built, true); assert.equal(saved.length, 1);
  saved = stub(captions(2), [], { lastAnalyzedAt: daysAgo(1) });
  assert.equal((await autoBuildBrandVoice("u5", { force: true, now: NOW })).built, false); assert.equal(saved.length, 0);
});
test("weekly refresh walks connected users and only rebuilds eligible ones", async () => {
  const saved: any[] = [];
  (pool as any).query = async (sql: string, params?: any[]) => {
    if (/SELECT DISTINCT user_id FROM instagram_unified_media/.test(sql)) return { rows: [{ user_id: "a" }, { user_id: "b" }] };
    if (/FROM meta_tokens/.test(sql)) return { rows: [{ user_id: "b" }, { user_id: "c" }] };
    if (/FROM instagram_unified_media/.test(sql)) return { rows: params![0] === "a" ? captions(6) : captions(2) };
    throw new Error("unexpected " + sql);
  };
  (storage as any).getAiHistory = async () => [];
  (storage as any).getBrandVoiceProfile = async () => undefined;
  (storage as any).upsertBrandVoiceProfile = async (d: any) => { saved.push(d); return d; };
  const r = await refreshBrandVoiceForConnectedUsers();
  assert.deepEqual(r, { checked: 3, built: 1 }); // a, b, c de-duplicated; only a has 5+
  assert.equal(saved[0].userId, "a");
});
