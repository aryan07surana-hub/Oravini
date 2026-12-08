import test from "node:test";
import assert from "node:assert/strict";
import { normalizeWhyItWorked, applyWhyItWorked } from "../shared/whyItWorked";

test("old report without the fields is untouched and yields null", () => {
  const old = { overallSummary: "x", postByPost: [{ postNumber: 1, title: "t", keyPoints: ["a"] }], mindmap: { center: "c", branches: [] } };
  const copy = JSON.parse(JSON.stringify(old));
  applyWhyItWorked(old);
  assert.deepEqual(old, copy);
  assert.equal(normalizeWhyItWorked(old.postByPost[0]), null);
  assert.equal(normalizeWhyItWorked(undefined), null);
});
test("new IG report keeps old keys and gains cleaned fields", () => {
  const a: any = { postByPost: [{ title: "t", keyPoints: ["a"], hook: "  Stop  scrolling ", angle: "A", proof: 5, cta: "", whyItWorked: "Because." }] };
  applyWhyItWorked(a);
  const p = a.postByPost[0];
  assert.equal(p.title, "t"); assert.deepEqual(p.keyPoints, ["a"]);
  assert.equal(p.hook, "Stop scrolling"); assert.equal(p.proof, ""); assert.equal(p.whyItWorked, "Because.");
});
test("YouTube videoBreakdown kept when valid, dropped when garbage", () => {
  const ok: any = { videoBreakdown: { hook: "h", angle: "a", proof: "p", cta: "c", whyItWorked: "w" } };
  applyWhyItWorked(ok); assert.equal(ok.videoBreakdown.hook, "h");
  const bad: any = { videoBreakdown: "nope", overallSummary: "s" };
  applyWhyItWorked(bad); assert.ok(!("videoBreakdown" in bad)); assert.equal(bad.overallSummary, "s");
});
test("malformed items never throw", () => {
  assert.doesNotThrow(() => applyWhyItWorked({ postByPost: [null, 3, "x", []] }));
  assert.doesNotThrow(() => applyWhyItWorked(null));
});
