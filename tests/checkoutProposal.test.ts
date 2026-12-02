import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractCheckoutProposal, PROPOSAL_MAX_USD, PROPOSAL_MIN_USD } from "../server/checkoutProposal";

const wrap = (j: string) => `Got it. Press Confirm below.\nCHECKOUT_PROPOSAL: ${j}\nSUGGESTIONS: a||b||c`;

test("valid proposal is extracted and stripped from the reply", () => {
  const r = extractCheckoutProposal(`Got it. Press Confirm.\nCHECKOUT_PROPOSAL: {"title":"VIP call","price":97,"redirectUrl":""}`);
  assert.deepEqual(r.proposal, { title: "VIP call", price: 97, redirectUrl: "" });
  assert.equal(r.reply, "Got it. Press Confirm.");
  assert.equal(r.rejected, false);
});
test("limits: $1 and $5000 pass, outside is rejected", () => {
  for (const p of [1, 5000, 19.99]) assert.ok(extractCheckoutProposal(`x\nCHECKOUT_PROPOSAL: {"title":"Ab","price":${p}}`).proposal);
  for (const p of [0, 0.99, 5000.01, -5, 100000]) {
    const r = extractCheckoutProposal(`x\nCHECKOUT_PROPOSAL: {"title":"Ab","price":${p}}`);
    assert.equal(r.proposal, null); assert.equal(r.rejected, true); assert.ok(!r.reply.includes("CHECKOUT_PROPOSAL"));
  }
});
test("bad json, bad title, string price and http link are rejected", () => {
  for (const j of ['{"title":"Ab","price":', '{"title":"A","price":10}', '{"title":"Ab","price":"10"}', '{"title":"Ab","price":10,"redirectUrl":"http://x.com"}', '{"title":"Ab","price":10,"redirectUrl":"javascript:alert(1)"}']) {
    assert.equal(extractCheckoutProposal(`x\nCHECKOUT_PROPOSAL: ${j}`).proposal, null, j);
  }
});
test("https thank-you link is kept; plain replies pass through", () => {
  assert.equal(extractCheckoutProposal(`x\nCHECKOUT_PROPOSAL: {"title":"Ab","price":10,"redirectUrl":"https://a.com/thanks"}`).proposal?.redirectUrl, "https://a.com/thanks");
  const r = extractCheckoutProposal("Just a normal answer."); assert.equal(r.proposal, null); assert.equal(r.rejected, false); assert.equal(r.reply, "Just a normal answer.");
});
test("proposal limits match the server create route limits", () => {
  const src = readFileSync(new URL("../server/whopPlatform.ts", import.meta.url), "utf8");
  assert.equal(Number(/const MIN_CENTS = (\d+)/.exec(src)![1]) / 100, PROPOSAL_MIN_USD);
  assert.equal(Number(/const MAX_CENTS = ([\d_]+)/.exec(src)![1].replace(/_/g, "")) / 100, PROPOSAL_MAX_USD);
});
