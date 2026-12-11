import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluateVelocity, groupByPost, findBreakouts, accountStatus, canonicalPostUrl, normalizeDraftPatch, missingForReady, median, sameAgeObservation, SELF_IDEAS_OFF_COPY,
} from "../shared/creatorEvidence";
import * as evidenceModule from "../shared/creatorEvidence";
import { NOW, post, readyAccount, learningAccount } from "./helpers/creatorFixtures";

test("median excludes candidate and uses only same-age (48h) observations", () => {
  const v = evaluateVelocity("instagram", "hit", groupByPost(readyAccount), NOW);
  assert.equal(v.state, "ready");
  if (v.state !== "ready") return;
  assert.equal(v.medianViews, 1000); // p1..p5 at 48h; the 9,999,999 lifetime counts are ignored
  assert.equal(v.priorCount, 5);
  assert.equal(v.ratio, 4.2);
  assert.equal(v.isBreakout, true);
  assert.ok(!v.baselineKeys.includes("hit"));
});

test("exactly 5 prior posts is Ready; 4 is Learning with have/need", () => {
  assert.equal(evaluateVelocity("instagram", "hit", groupByPost(readyAccount), NOW).state, "ready");
  const four = readyAccount.filter((o) => o.postKey !== "p5");
  const v = evaluateVelocity("instagram", "hit", groupByPost(four), NOW);
  assert.deepEqual(v, { state: "learning", reason: "baseline_building", have: 4, need: 5 });
  assert.equal(learningAccount.length > 0, true);
});

test("a prior without a ~48h snapshot is not counted (never interpolated)", () => {
  const obs = readyAccount.filter((o) => o.postKey !== "p5").concat(post("p5", 350, 1100, { ageH: 20 })); // observed at 20h only
  const v = evaluateVelocity("instagram", "hit", groupByPost(obs), NOW);
  assert.equal(v.state, "learning");
  assert.equal((v as any).have, 4);
});

test("age tolerance: 54h counts, 55h does not", () => {
  assert.ok(sameAgeObservation(post("a", 100, 10, { ageH: 54 })));
  assert.equal(sameAgeObservation(post("a", 100, 10, { ageH: 55 })), null);
  assert.ok(sameAgeObservation(post("a", 100, 10, { ageH: 42 })));
  assert.equal(sameAgeObservation(post("a", 100, 10, { ageH: 41 })), null);
});

test("posts younger than the 48h window are Learning (too_new), not guessed", () => {
  const obs = [...readyAccount.filter((o) => o.postKey !== "hit"), ...post("new", 20, null)];
  obs.push({ postKey: "new", postUrl: "https://www.instagram.com/reel/new/", postedAt: new Date(NOW.getTime() - 20 * 3_600_000).toISOString(), observedAt: NOW.toISOString(), views: 777, formatEvidence: "ig_clips" });
  const v = evaluateVelocity("instagram", "new", groupByPost(obs), NOW);
  assert.equal(v.state, "learning");
  assert.equal((v as any).reason, "too_new");
});

test("old post never observed at 48h is Unavailable, even with a later count", () => {
  const obs = [...readyAccount, ...post("gap", 300, null)];
  obs.push({ postKey: "gap", postUrl: "https://www.instagram.com/reel/gap/", postedAt: new Date(NOW.getTime() - 300 * 3_600_000).toISOString(), observedAt: NOW.toISOString(), views: 50000, formatEvidence: "ig_clips" });
  const v = evaluateVelocity("instagram", "gap", groupByPost(obs), NOW);
  assert.deepEqual(v, { state: "unavailable", reason: "no_same_age_snapshot" });
});

test("only prior posts (posted before the candidate) form the baseline", () => {
  const obs = [...readyAccount, ...post("later", 40, 100000)]; // posted after "hit"? 40h ago is later than 72h ago
  const v = evaluateVelocity("instagram", "hit", groupByPost(obs), NOW);
  assert.equal(v.state, "ready");
  assert.equal((v as any).medianViews, 1000);
});

test("unverified format (no evidence) is excluded; duration/views never imply Shorts", () => {
  const unverified = readyAccount.map((o) => ({ ...o, formatEvidence: null }));
  assert.deepEqual(evaluateVelocity("instagram", "hit", groupByPost(unverified), NOW), { state: "unavailable", reason: "format_unverified" });
  const yt = readyAccount.map((o) => ({ ...o, formatEvidence: null }));
  assert.equal(accountStatus("youtube", [], null, NOW).state, "unavailable", "YouTube is never Learning/Ready");
  const st = accountStatus("youtube", yt, null, NOW);
  assert.equal(st.state, "unavailable");
  assert.match(st.detail!, /can't confirm which YouTube videos are Shorts/);
  assert.doesNotMatch(st.detail!, /playlist|new data access/i);
  // a non-matching tag for the platform is also rejected
  assert.equal(evaluateVelocity("youtube", "hit", groupByPost(readyAccount), NOW).state, "unavailable");
});

test("zero baseline gives no ratio", () => {
  const zero = readyAccount.map((o) => (/^p\d$/.test(o.postKey) ? { ...o, views: 0 } : o));
  assert.deepEqual(evaluateVelocity("instagram", "hit", groupByPost(zero), NOW), { state: "unavailable", reason: "zero_baseline" });
});

test("breakouts: this week only, sorted by ratio, ≥2×", () => {
  const obs = [...readyAccount, ...post("ok", 90, 1500)]; // 1.5× -> not a breakout
  const b = findBreakouts("instagram", obs, NOW);
  assert.deepEqual(b.map((x) => x.postKey), ["hit"]);
  const old = readyAccount.map((o) => (o.postKey === "hit" ? { ...o, postedAt: new Date(NOW.getTime() - 9 * 86_400_000).toISOString(), observedAt: new Date(NOW.getTime() - 7 * 86_400_000).toISOString() } : o));
  assert.equal(findBreakouts("instagram", old, NOW).length, 0);
});

test("account status: unavailable on scan error, learning w/o snapshots or baseline, ready", () => {
  assert.equal(accountStatus("instagram", [], "Apify down", NOW).state, "unavailable");
  assert.equal(accountStatus("instagram", [], null, NOW).state, "learning");
  const l = accountStatus("instagram", learningAccount, null, NOW);
  assert.equal(l.state, "learning");
  assert.match(l.detail!, /need 5/);
  assert.equal(accountStatus("instagram", readyAccount, null, NOW).state, "ready");
});

test("median helper", () => { assert.equal(median([1, 3, 2]), 2); assert.equal(median([1, 2, 3, 4]), 2.5); assert.equal(median([]), null); });

test("source URL validation", () => {
  assert.equal(canonicalPostUrl("instagram", "https://instagram.com/reel/Cabc123/?igsh=1")?.url, "https://www.instagram.com/reel/Cabc123/");
  assert.equal(canonicalPostUrl("instagram", "https://www.instagram.com/someone/")?.url, undefined);
  assert.equal(canonicalPostUrl("instagram", "http://instagram.com/reel/Cabc123/"), null);
  assert.equal(canonicalPostUrl("instagram", "https://evil.com/reel/Cabc123/"), null);
  assert.equal(canonicalPostUrl("instagram", "https://user:pw@instagram.com/reel/Cabc123/"), null);
  assert.equal(canonicalPostUrl("youtube", "https://youtu.be/dQw4w9WgXcQ")?.postKey, "dQw4w9WgXcQ");
  assert.equal(canonicalPostUrl("youtube", "https://www.youtube.com/shorts/dQw4w9WgXcQ")?.isShortsPath, true);
  assert.equal(canonicalPostUrl("youtube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3")?.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(canonicalPostUrl("youtube", "https://www.youtube.com.evil.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(canonicalPostUrl("youtube", "javascript:alert(1)"), null);
});

test("draft patch + ready rules (Both needs distinct Reel and Short fields)", () => {
  assert.equal(normalizeDraftPatch({ targetFormat: "podcast" }).ok, false);
  assert.equal(normalizeDraftPatch({ shortTitle: "x".repeat(101) }).ok, false);
  assert.equal(normalizeDraftPatch({ angle: 5 }).ok, false);
  const base = { angle: "a", targetFormat: "both" as const, editPlan: "plan", reelHook: "", reelCaption: "", shortHook: "", shortTitle: "" };
  assert.deepEqual(missingForReady(base), ["Reel hook", "Reel caption", "Short hook", "Short title"]);
  assert.deepEqual(missingForReady({ ...base, targetFormat: "short", shortHook: "h", shortTitle: "t" }), []);
  assert.deepEqual(missingForReady({ ...base, editPlan: " ", targetFormat: "reel", reelHook: "h", reelCaption: "c" }), ["edit / recording plan"]);
});

test("YouTube is never ready: no tag, duration or /shorts/ URL shape counts as Shorts evidence", () => {
  for (const evidence of [null, "yt_shorts_playlist", "ig_clips", "duration<=60"]) {
    const obs = readyAccount.map((o) => ({ ...o, postUrl: `https://www.youtube.com/shorts/${o.postKey.padEnd(11, "x")}`, formatEvidence: evidence }));
    assert.equal(evaluateVelocity("youtube", "hit", groupByPost(obs), NOW).state, "unavailable");
    assert.equal(findBreakouts("youtube", obs, NOW).length, 0);
    assert.equal(accountStatus("youtube", obs, null, NOW).state, "unavailable");
  }
});

test("Tracking-derived ideas fail closed: no generator exists, copy explains what is missing", () => {
  assert.equal("selfIdeas" in evidenceModule, false);
  assert.match(SELF_IDEAS_OFF_COPY, /typed in by you/);
  assert.match(SELF_IDEAS_OFF_COPY, /link posts in Tracking manually/);
});
