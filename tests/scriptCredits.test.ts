import test from "node:test";
import assert from "node:assert/strict";
import {
  SCRIPT_CREDIT_COST, createRefundOnce, generateScriptWithRefund, withRefundNote,
} from "../server/scriptCredits";

const GOOD = "x".repeat(500);

function harness() {
  const refunds: number[] = [];
  const refundOnce = createRefundOnce(async () => { refunds.push(SCRIPT_CREDIT_COST); }, () => {});
  return { refunds, refundOnce };
}

test("success: a usable script is never refunded", async () => {
  const h = harness();
  const out = await generateScriptWithRefund({ generate: async () => GOOD, refundOnce: h.refundOnce });
  assert.equal(out.ok, true);
  assert.deepEqual(h.refunds, []);
});

test("failure: generator throws -> exactly one refund of 2 credits, error surfaced", async () => {
  const h = harness();
  const out = await generateScriptWithRefund({ generate: async () => { throw new Error("provider down"); }, refundOnce: h.refundOnce });
  assert.deepEqual(out, { ok: false, error: "provider down", refunded: true });
  assert.deepEqual(h.refunds, [2]);
});

test("empty script -> exactly one refund", async () => {
  const h = harness();
  const out = await generateScriptWithRefund({ generate: async () => "", refundOnce: h.refundOnce });
  assert.equal(out.ok, false);
  assert.deepEqual(h.refunds, [2]);
});

test("too-short script (<=200 chars) is treated as a failure and refunded once", async () => {
  const h = harness();
  const out = await generateScriptWithRefund({ generate: async () => "y".repeat(200), refundOnce: h.refundOnce });
  assert.equal(out.ok, false);
  assert.equal(h.refunds.length, 1);
});

test("201 chars is the smallest accepted script", async () => {
  const h = harness();
  const out = await generateScriptWithRefund({ generate: async () => "y".repeat(201), refundOnce: h.refundOnce });
  assert.equal(out.ok, true);
  assert.equal(h.refunds.length, 0);
});

test("stream path: tokens emitted then failure still refunds once (partial text does not count as success)", async () => {
  const h = harness();
  const emitted: string[] = [];
  const out = await generateScriptWithRefund({
    refundOnce: h.refundOnce,
    generate: async () => { emitted.push("## HOOK\n"); emitted.push("partial"); throw new Error("stream cut"); },
  });
  assert.equal(out.ok, false);
  assert.equal(emitted.length, 2);
  assert.equal(h.refunds.length, 1);
});

test("refund is idempotent: the route's outer catch cannot double-refund after an inner failure", async () => {
  const h = harness();
  await generateScriptWithRefund({ generate: async () => "", refundOnce: h.refundOnce });
  assert.equal(await h.refundOnce(), false); // second caller (outer catch) is a no-op
  assert.equal(h.refunds.length, 1);
});

test("nothing charged (admin): failure issues no refund", async () => {
  const out = await generateScriptWithRefund({ generate: async () => "", refundOnce: null });
  assert.deepEqual(out, { ok: false, error: "Script generation failed", refunded: false });
});

test("a refund that throws is logged, reported as not refunded, and not retried", async () => {
  let calls = 0; const errors: unknown[] = [];
  const refundOnce = createRefundOnce(async () => { calls++; throw new Error("db down"); }, (e) => errors.push(e));
  const out = await generateScriptWithRefund({ generate: async () => "", refundOnce });
  assert.equal(out.ok === false && out.refunded, false);
  await refundOnce();
  assert.equal(calls, 1);
  assert.equal(errors.length, 1);
});

test("refund note only appears when a refund happened", () => {
  assert.equal(withRefundNote("Failed.", true), "Failed. Your 2 credits were refunded.");
  assert.equal(withRefundNote("Failed.", false), "Failed.");
  assert.equal(withRefundNote("AI error: boom", true), "AI error: boom. Your 2 credits were refunded.");
});
