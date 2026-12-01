import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMindmap, fallbackIgMindmap, resolveIgMindmap } from "../shared/igMindmap";
import { buildIgAnalysisHtml } from "../client/src/lib/igAnalysisExport";

const analysis = {
  postByPost: [{ title: "Hook with a bold claim", contentType: "Educational", keyPoints: ["Opens with a number"] }, { title: "Story post", contentType: "Educational", keyPoints: ["Personal arc"] }, { title: "Promo", contentType: "Promotional", keyPoints: [] }],
  keyTakeaways: ["Lead with the result", "Use one CTA"],
  contentStrategy: "Pillar one.\nPillar two.",
};
const posts = [{ likes: 100, comments: 5, type: "reel" }, { likes: 10, comments: 1, type: "post" }];

test("valid AI mind map is kept and cleaned", () => {
  const m = normalizeMindmap({ center: "Growth", branches: [{ label: "Hooks", emoji: "🪝", nodes: ["a", "b", ""] }, { label: "", nodes: ["x"] }, { label: "Empty", nodes: [] }] })!;
  assert.equal(m.center, "Growth"); assert.equal(m.branches.length, 1); assert.deepEqual(m.branches[0].nodes, ["a", "b"]);
});
test("malformed or missing mind map falls back to one built from the analysis", () => {
  assert.equal(normalizeMindmap({ center: "x" }), null);
  assert.equal(normalizeMindmap("nope"), null);
  const m = resolveIgMindmap({ ...analysis, mindmap: { branches: "bad" } }, posts)!;
  const labels = m.branches.map(b => b.label);
  assert.ok(labels.includes("Content Types") && labels.includes("Post Themes") && labels.includes("Engagement"));
  assert.ok(m.branches.length <= 6);
  assert.equal(m.branches.find(b => b.label === "Content Types")!.nodes[0], "Educational (2)");
});
test("nothing to build from returns null", () => {
  assert.equal(fallbackIgMindmap({}, []), null);
  assert.equal(resolveIgMindmap({}, []), null);
});
test("export html includes the mind map svg and branch lists", () => {
  const html = buildIgAnalysisHtml({ overallSummary: "Hi <b>", mindmap: resolveIgMindmap(analysis, posts), postByPost: analysis.postByPost });
  assert.ok(html.includes("<svg")); assert.ok(html.includes("Mind Map")); assert.ok(html.includes("Hi &lt;b&gt;"));
});
