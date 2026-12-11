/** Run: npm test. Pure scorer fixtures, no DB or network. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreLead, meetsHotCriteria } from "../client/src/lib/leadHeat";

const FOL = ["0 – 500", "500 – 2,000", "2,000 – 10,000", "10,000 – 50,000", "50,000 – 200,000", "200,000 – 1 million", "1 million+"];
const REV = ["$0 (not monetised yet)", "Under $500/mo", "$500 – $2,000/mo", "$2,000 – $10,000/mo", "$10,000+/mo"];
const lead = (o: any = {}) => ({ user_id: "u", completed_at: "2026-01-01", ...o });

test("HOT needs both buckets at or above the cut-off", () => {
  for (const [fi, f] of FOL.entries()) for (const [ri, r] of REV.entries()) {
    const expected = fi >= 3 && ri >= 3;
    assert.equal(meetsHotCriteria({ follower_count: f, monthly_revenue: r }), expected, `${f} / ${r}`);
    assert.equal(scoreLead(lead({ follower_count: f, monthly_revenue: r })).temp === "hot", expected, `scoreLead ${f} / ${r}`);
  }
});

test("adjacent lower buckets do not qualify just because their range ends at the cut-off", () => {
  assert.equal(meetsHotCriteria({ follower_count: "2,000 – 10,000", monthly_revenue: "$10,000+/mo" }), false);
  assert.equal(meetsHotCriteria({ follower_count: "1 million+", monthly_revenue: "$500 – $2,000/mo" }), false);
});

test("missing or unrecognised values never qualify", () => {
  for (const bad of [undefined, null, "", "10000-50000", "10,000 - 50,000", "lots", "10,000 – 50,000 "]) {
    assert.equal(meetsHotCriteria({ follower_count: bad as any, monthly_revenue: "$10,000+/mo" }), false, String(bad));
    assert.equal(meetsHotCriteria({ follower_count: "1 million+", monthly_revenue: bad as any }), false, String(bad));
  }
  assert.equal(meetsHotCriteria(null), false);
});

test("Tier 5 interest and a high score cannot make a lead HOT", () => {
  const h = scoreLead(lead({ answers: { eliteInterest: "yes" }, follower_count: "2,000 – 10,000", monthly_revenue: "$500 – $2,000/mo" }));
  assert.notEqual(h.temp, "hot");
  const noAnswers = scoreLead(lead({ answers: { eliteInterest: "yes" } }));
  assert.notEqual(noAnswers.temp, "hot");
  const maxed = scoreLead(lead({ answers: { eliteInterest: "yes" }, follower_count: "1 million+", monthly_revenue: "$500 – $2,000/mo", primary_goal: "Replace my 9–5 income", weekly_time: "20+ hours", experience: "5+ years", user_phone: "+1", instagram_link: "x", monetization_models: ["Online courses", "Coaching & consulting", "Community / membership"] }));
  assert.ok(maxed.score >= 60); assert.notEqual(maxed.temp, "hot");
});

test("score is unchanged so ordering is preserved; qualifying leads keep their score", () => {
  const a = scoreLead(lead({ follower_count: "10,000 – 50,000", monthly_revenue: "$2,000 – $10,000/mo" }));
  const b = scoreLead(lead({ follower_count: "10,000 – 50,000", monthly_revenue: "$2,000 – $10,000/mo", answers: { eliteInterest: "yes" } }));
  assert.equal(a.temp, "hot"); assert.equal(b.temp, "hot"); assert.ok(b.score > a.score);
  assert.equal(scoreLead({}).temp, "none");
});
