import test from "node:test";
import assert from "node:assert/strict";
import { buildContentDna, classifyHook, compareContentDna, firstLine, type DnaPost } from "../shared/contentDna";

const d = (daysAgo: number, hour = 10) => { const t = new Date(Date.UTC(2026, 10, 30, hour)); t.setUTCDate(t.getUTCDate() - daysAgo); return t.toISOString(); };

test("hook classification", () => {
  assert.equal(classifyHook("Why do most reels flop?"), "question");
  assert.equal(classifyHook("5 ways to grow without ads"), "number");
  assert.equal(classifyHook("How to write a hook in 10 seconds"), "how_to");
  assert.equal(classifyHook("I quit my job and my sales doubled"), "story");
  assert.equal(classifyHook("Stop posting every day"), "bold_claim");
  assert.equal(classifyHook("Nobody tells you this about reach"), "curiosity");
  assert.equal(classifyHook(""), "other");
});
test("firstLine takes first sentence and trims", () => {
  assert.equal(firstLine("Hello there. More text\nline2"), "Hello there.");
  assert.equal(firstLine("\n\n  Only line  "), "Only line");
});
const posts: DnaPost[] = [
  { caption: "5 ways to grow fast #growth", format: "reel", likes: 900, comments: 100, postedAt: d(1) },
  { caption: "5 tips for reels #growth", format: "reel", likes: 800, comments: 80, postedAt: d(3) },
  { caption: "Why does nobody post consistently? Here is a very long caption " + "word ".repeat(70), format: "carousel", likes: 100, comments: 5, postedAt: d(5) },
  { caption: "Behind the scenes", format: "image", likes: 50, comments: 2, postedAt: d(8) },
  { caption: "Stop doing this #growth", format: "reel", likes: 700, comments: 60, postedAt: d(10) },
  { caption: "", format: "image", likes: 10, comments: 0, postedAt: d(12) },
  { caption: "I tried posting daily for 30 days", format: "reel", likes: 600, comments: 40, postedAt: d(14) },
  { caption: "Why reels beat posts?", format: "carousel", likes: 90, comments: 1, postedAt: d(16) },
];
test("buildContentDna finds winning hook, format, topic and rhythm", () => {
  const dna = buildContentDna(posts);
  assert.equal(dna.sampleSize, 8);
  assert.equal(dna.winnersCount, 2);
  assert.equal(dna.hooks.find(h => h.key === "number")!.count, 2);
  assert.equal(dna.hooks.find(h => h.key === "number")!.winnerShare, 1);
  assert.ok(dna.hooks.find(h => h.key === "number")!.lift > 1);
  assert.equal(dna.formats[0].key, "reel");
  assert.ok(dna.formats[0].avgScore > dna.formats.find(f => f.key === "carousel")!.avgScore);
  assert.equal(dna.topics[0].label, "#growth");
  assert.equal(dna.rhythm.datedPosts, 8);
  assert.equal(dna.rhythm.postsPerWeek, 3.3); // 7 gaps over 15 days
  assert.ok(dna.length.find(l => l.key === "long")!.count === 1);
  assert.equal(dna.topPosts[0].hook, "5 ways to grow fast #growth");
  assert.ok(dna.summary.length >= 3);
});
test("empty input is safe", () => {
  const dna = buildContentDna([]);
  assert.equal(dna.sampleSize, 0); assert.equal(dna.rhythm.postsPerWeek, null);
  assert.deepEqual(compareContentDna(dna, dna), []);
});
test("compare surfaces hook, format and topic gaps", () => {
  const theirs = buildContentDna(posts);
  const mine = buildContentDna([
    { caption: "Behind the scenes of my week", format: "image", likes: 30, comments: 2, postedAt: d(2) },
    { caption: "Behind the desk today", format: "image", likes: 20, comments: 1, postedAt: d(9) },
    { caption: "Sunday reset routine", format: "image", likes: 25, comments: 1, postedAt: d(16) },
  ]);
  const gaps = compareContentDna(mine, theirs);
  const areas = gaps.map(g => g.area);
  assert.ok(areas.includes("Format"));
  assert.ok(areas.includes("Hooks"));
  assert.ok(areas.includes("Topics"));
});
