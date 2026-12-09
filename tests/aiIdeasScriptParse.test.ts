import test from "node:test";
import assert from "node:assert/strict";
import { parseScript, parseTweets, fullCopyText, parseLabeledLine } from "../client/src/components/ai-ideas/scriptParse";

test("reel: hook / beats / cta grouping with times", () => {
  const p = parseScript(`## HOOK
On-screen text: Stop doing this
Say: You are wasting money.

## BODY
### Beat 1 (0:03 - 0:10)
Say: First point
Shot: Close-up
### Beat 2 (0:10 - 0:20)
Say: Second point

## CALL TO ACTION
Say: Follow for more

## CAPTION
Great caption #tag`);
  assert.equal(p.hook.length, 1);
  assert.equal(p.body.length, 2);
  assert.equal(p.body[0].heading, "Beat 1");
  assert.equal(p.body[0].time, "0:03 - 0:10");
  assert.equal(p.cta.length, 1);
  assert.equal(p.extras.length, 1);
});

test("partial streams never throw and keep the open section", () => {
  const p = parseScript("## HOOK\nStop doing th");
  assert.equal(p.hook[0].lines[0], "Stop doing th");
  assert.deepEqual(parseScript("").body, []);
});

test("youtube legacy headings classify (INTRO body, CONCLUSION & CTA cta, empty BODY dropped)", () => {
  const p = parseScript(`## HOOK (0:00 - 0:20)\nHi\n\n## INTRO (0:20 - 0:50)\nIntro\n\n## BODY — MAIN CONTENT\n\n### Section 1: Topic (0:50 - 2:00)\nText (pause)\n\n## CONCLUSION & CTA\nBye\n\n## END SCREEN (Final 20 seconds)\nSub`);
  assert.equal(p.hook[0].time, "0:00 - 0:20");
  assert.equal(p.body.map(s => s.heading).join("|"), "INTRO|Section 1: Topic");
  assert.equal(p.cta.length, 2);
});

test("twitter thread: numbered tweets, multi-line joined, copy text", () => {
  const raw = `## HOOK\n1/ Big claim\n\n## BODY\n2/ Point one\nsecond line\n3. Point two\n\n## CALL TO ACTION\n4/ Follow me`;
  const p = parseScript(raw);
  const tweets = parseTweets([...p.hook, ...p.body, ...p.cta].flatMap(s => s.lines));
  assert.equal(tweets.length, 4);
  assert.equal(tweets[1].text, "Point one\nsecond line");
  assert.equal(fullCopyText(raw, "twitter").split("\n\n").length, 4);
});

test("linkedin copy is ready-to-post text without headings", () => {
  const out = fullCopyText(`## HOOK\nLine\n\n## BODY\nPara 1\n\nPara 2\n\n## CALL TO ACTION\nComment X\n\n## HASHTAGS\n#a #b`, "linkedin");
  assert.equal(out, "Line\n\nPara 1\n\nPara 2\n\nComment X\n\n#a #b");
});

test("labeled lines", () => {
  assert.deepEqual(parseLabeledLine("On-screen text: Hi"), { label: "On-screen text", value: "Hi" });
  assert.equal(parseLabeledLine("Random: thing"), null);
});
