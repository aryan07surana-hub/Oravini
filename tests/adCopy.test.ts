import test from "node:test";
import assert from "node:assert/strict";
import {
  AD_COPY_CHARGE_CREDITS,
  AD_COPY_LIMITS,
  AD_COPY_DAILY_CAP,
  createDailyCap,
  validateAdCopyInput,
  parseAdCopyResult,
  clampText,
  buildAdCopyPrompts,
  buildBrandVoiceBlock,
  createAdCopyHandler,
  type AdCopyDeps,
} from "../server/routes/adCopy";

const good = {
  primaryTexts: ["a".repeat(50), "b".repeat(50), "c".repeat(50)],
  headlines: ["One", "Two", "Three"],
  descriptions: ["Short one", "Short two"],
  cta: "Learn More",
};

function makeDeps(over: Partial<AdCopyDeps> = {}) {
  const calls = { deduct: 0, refund: 0, voice: 0 };
  const deps: AdCopyDeps = {
    getBrandVoiceProfile: async () => { calls.voice++; return null; },
    generateJson: async () => JSON.stringify(good),
    deductCredits: async () => { calls.deduct++; return { success: true, balance: {} as any }; },
    refundCredits: async () => { calls.refund++; },
    dailyCap: createDailyCap(),
    ...over,
  };
  return { deps, calls };
}

async function run(handler: any, body: any, user: any = { id: "u1", plan: "pro", role: "user" }) {
  let status = 200; let json: any; const headers: Record<string, string> = {};
  const res: any = { status(c: number) { status = c; return res; }, json(b: any) { json = b; return res; }, setHeader(k: string, v: string) { headers[k] = v; } };
  await handler({ body, user } as any, res);
  return { status, json, headers };
}

const validBody = { product: "Standing desk", audience: "Remote workers", goal: "Website visits" };

// ── charge flag ────────────────────────────────────────────────────────────
test("charge is disabled: AD_COPY_CHARGE_CREDITS is 0", () => {
  assert.equal(AD_COPY_CHARGE_CREDITS, 0);
});

// ── request validation ────────────────────────────────────────────────────
test("validation rejects missing/blank/non-string required fields", () => {
  for (const bad of [undefined, null, {}, { ...validBody, product: "  " }, { ...validBody, audience: 5 }, { product: "x", audience: "y" }]) {
    const r = validateAdCopyInput(bad);
    assert.equal(r.ok, false);
  }
});

test("validation rejects over-long fields and non-string optionals", () => {
  assert.equal(validateAdCopyInput({ ...validBody, product: "x".repeat(301) }).ok, false);
  assert.equal(validateAdCopyInput({ ...validBody, offer: "x".repeat(201) }).ok, false);
  assert.equal(validateAdCopyInput({ ...validBody, tone: 3 }).ok, false);
});

test("validation trims and keeps optional fields only when present", () => {
  const r = validateAdCopyInput({ product: " P ", audience: " A ", goal: " G ", offer: " ", tone: " warm " });
  assert.deepEqual(r.ok && r.value, { product: "P", audience: "A", goal: "G", tone: "warm" });
});

test("handler returns 400 for invalid body and does not call the model", async () => {
  let generated = 0;
  const { deps } = makeDeps({ generateJson: async () => { generated++; return "{}"; } });
  const r = await run(createAdCopyHandler(deps), { product: "x" });
  assert.equal(r.status, 400);
  assert.equal(generated, 0);
});

// ── JSON shape parse ──────────────────────────────────────────────────────
test("parse accepts the valid shape and returns exact counts", () => {
  const r = parseAdCopyResult(JSON.stringify(good))!;
  assert.equal(r.primaryTexts.length, 3);
  assert.equal(r.headlines.length, 3);
  assert.equal(r.descriptions.length, 2);
  assert.equal(r.cta, "Learn More");
});

test("parse enforces character limits and trims extra items", () => {
  const r = parseAdCopyResult({
    primaryTexts: Array(5).fill("word ".repeat(60)),
    headlines: Array(4).fill("headline ".repeat(20)),
    descriptions: Array(3).fill("desc ".repeat(20)),
    cta: "Call to action label that is far too long",
  })!;
  assert.equal(r.primaryTexts.length, 3);
  assert.equal(r.headlines.length, 3);
  assert.equal(r.descriptions.length, 2);
  assert.ok(r.primaryTexts.every((t) => t.length <= AD_COPY_LIMITS.primaryText));
  assert.ok(r.headlines.every((t) => t.length <= AD_COPY_LIMITS.headline));
  assert.ok(r.descriptions.every((t) => t.length <= AD_COPY_LIMITS.description));
  assert.ok(r.cta.length <= AD_COPY_LIMITS.cta);
});

test("parse rejects malformed output", () => {
  assert.equal(parseAdCopyResult("not json"), null);
  assert.equal(parseAdCopyResult(null), null);
  assert.equal(parseAdCopyResult({ ...good, primaryTexts: ["only one"] }), null);
  assert.equal(parseAdCopyResult({ ...good, headlines: "nope" }), null);
  assert.equal(parseAdCopyResult({ ...good, cta: "" }), null);
  assert.equal(parseAdCopyResult({ ...good, descriptions: [1, 2] }), null);
});

test("clampText cuts on a word boundary", () => {
  assert.equal(clampText("hello big wonderful world", 15), "hello big");
  assert.equal(clampText("short", 15), "short");
});

test("handler returns 502 on unusable model output", async () => {
  const { deps } = makeDeps({ generateJson: async () => "{\"headlines\":[]}" });
  const r = await run(createAdCopyHandler(deps), validBody);
  assert.equal(r.status, 502);
});

test("handler returns the parsed shape on success", async () => {
  const { deps } = makeDeps();
  const r = await run(createAdCopyHandler(deps), validBody);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.json).sort(), ["cta", "descriptions", "headlines", "primaryTexts"]);
});

// ── brand voice ───────────────────────────────────────────────────────────
test("brand voice block is injected into the system prompt when present, omitted when absent", async () => {
  assert.equal(buildBrandVoiceBlock(null), "");
  const bv = { tone: "dry", sentenceStructure: "short", punctuationStyle: "minimal", perspective: "first person", voiceFingerprint: "fp", uniquePatterns: ["p1", "p2"] };
  assert.match(buildBrandVoiceBlock(bv), /Unique patterns: p1, p2/);
  let system = "";
  const { deps } = makeDeps({ getBrandVoiceProfile: async () => bv, generateJson: async (s) => { system = s; return JSON.stringify(good); } });
  await run(createAdCopyHandler(deps), validBody);
  assert.match(system, /BRAND VOICE/);
  assert.match(system, /Tone: dry/);
  assert.doesNotMatch(buildAdCopyPrompts({ product: "p", audience: "a", goal: "g" }, "").system, /BRAND VOICE/);
});

test("brand voice lookup failure does not block generation", async () => {
  const { deps } = makeDeps({ getBrandVoiceProfile: async () => { throw new Error("db down"); } });
  const r = await run(createAdCopyHandler(deps), validBody);
  assert.equal(r.status, 200);
});

// ── no-deduction path ─────────────────────────────────────────────────────
test("default (charge 0): deductCredits and refundCredits are never called, for user, admin and failures", async () => {
  const { deps, calls } = makeDeps();
  const handler = createAdCopyHandler(deps);
  await run(handler, validBody);
  await run(handler, validBody, { id: "a1", plan: "free", role: "admin" });
  await run(handler, validBody, { id: "u2", plan: "free", role: "user" });
  const failing = makeDeps({ generateJson: async () => { throw new Error("groq down"); } });
  const r = await run(createAdCopyHandler(failing.deps), validBody);
  assert.equal(r.status, 500);
  assert.equal(calls.deduct, 0);
  assert.equal(calls.refund, 0);
  assert.equal(failing.calls.deduct, 0);
  assert.equal(failing.calls.refund, 0);
});

test("balance untouched: a stateful fake wallet is unchanged after generation at default charge", async () => {
  const wallet = { balance: 10 };
  const { deps } = makeDeps({
    deductCredits: async (_u, amount) => { wallet.balance -= amount; return { success: true, balance: {} as any }; },
  });
  await run(createAdCopyHandler(deps), validBody);
  assert.equal(wallet.balance, 10);
});

// ── wiring for the future flip (not live; injected value only) ─────────────
test("wiring check: with an injected charge of 2 the deduction uses the 402 shape and refunds on failure", async () => {
  const insufficient = makeDeps({ deductCredits: async () => ({ success: false, balance: { monthlyCredits: 0 } as any, message: "Not enough credits." }) });
  const r402 = await run(createAdCopyHandler(insufficient.deps, 2), validBody);
  assert.equal(r402.status, 402);
  assert.equal(r402.json.insufficientCredits, true);

  const failing = makeDeps({ generateJson: async () => { throw new Error("groq down"); } });
  await run(createAdCopyHandler(failing.deps, 2), validBody);
  assert.equal(failing.calls.deduct, 1);
  assert.equal(failing.calls.refund, 1);
});

// ── daily cap ─────────────────────────────────────────────────────────────
test("daily cap constant is 20", () => {
  assert.equal(AD_COPY_DAILY_CAP, 20);
});

test("under the cap: 20 requests succeed, the 21st gets 429 with a clear message and Retry-After", async () => {
  const { deps, calls } = makeDeps();
  const handler = createAdCopyHandler(deps);
  for (let i = 0; i < AD_COPY_DAILY_CAP; i++) assert.equal((await run(handler, validBody)).status, 200);
  const r = await run(handler, validBody);
  assert.equal(r.status, 429);
  assert.match(r.json.message, /Daily limit reached/);
  assert.equal(r.json.dailyLimitReached, true);
  assert.ok(Number(r.headers["Retry-After"]) > 0);
  assert.equal(calls.deduct, 0); // still no deduction when capped
});

test("cap is per user", async () => {
  const { deps } = makeDeps();
  const handler = createAdCopyHandler(deps);
  for (let i = 0; i < AD_COPY_DAILY_CAP; i++) await run(handler, validBody);
  assert.equal((await run(handler, validBody)).status, 429);
  assert.equal((await run(handler, validBody, { id: "u2", plan: "pro", role: "user" })).status, 200);
});

test("admins follow the same cap", async () => {
  const { deps } = makeDeps();
  const handler = createAdCopyHandler(deps);
  const admin = { id: "a1", plan: "elite", role: "admin" };
  for (let i = 0; i < AD_COPY_DAILY_CAP; i++) await run(handler, validBody, admin);
  assert.equal((await run(handler, validBody, admin)).status, 429);
});

test("failed generations (500, 502) and invalid requests (400) do not count", async () => {
  let mode: "throw" | "bad" | "ok" = "throw";
  const { deps } = makeDeps({ generateJson: async () => { if (mode === "throw") throw new Error("down"); return mode === "bad" ? "{}" : JSON.stringify(good); } });
  const handler = createAdCopyHandler(deps);
  for (let i = 0; i < 15; i++) assert.equal((await run(handler, validBody)).status, 500);
  mode = "bad";
  for (let i = 0; i < 15; i++) assert.equal((await run(handler, validBody)).status, 502);
  for (let i = 0; i < 15; i++) assert.equal((await run(handler, { product: "x" })).status, 400);
  mode = "ok";
  for (let i = 0; i < AD_COPY_DAILY_CAP; i++) assert.equal((await run(handler, validBody)).status, 200);
  assert.equal((await run(handler, validBody)).status, 429);
});

test("concurrent requests cannot exceed the cap", async () => {
  const { deps } = makeDeps({ generateJson: async () => { await new Promise((r) => setTimeout(r, 5)); return JSON.stringify(good); } });
  const handler = createAdCopyHandler(deps);
  const rs = await Promise.all(Array.from({ length: AD_COPY_DAILY_CAP + 5 }, () => run(handler, validBody)));
  assert.equal(rs.filter((r) => r.status === 200).length, AD_COPY_DAILY_CAP);
  assert.equal(rs.filter((r) => r.status === 429).length, 5);
});

test("day rollover (UTC) resets the counter", async () => {
  let t = new Date("2026-12-08T23:59:00Z");
  const { deps } = makeDeps({ dailyCap: createDailyCap(AD_COPY_DAILY_CAP, () => t) });
  const handler = createAdCopyHandler(deps);
  for (let i = 0; i < AD_COPY_DAILY_CAP; i++) await run(handler, validBody);
  const capped = await run(handler, validBody);
  assert.equal(capped.status, 429);
  assert.equal(capped.headers["Retry-After"], "60");
  t = new Date("2026-12-09T00:00:01Z");
  assert.equal((await run(handler, validBody)).status, 200);
});

test("a release after rollover does not reduce the new day's count", () => {
  let t = new Date("2026-12-08T23:59:59Z");
  const cap = createDailyCap(2, () => t);
  assert.equal(cap.tryReserve("u"), true);
  t = new Date("2026-12-09T00:00:01Z");
  assert.equal(cap.tryReserve("u"), true); // new day: 1
  cap.release("u"); // 0 for the new day
  cap.release("u"); // no-op below zero
  assert.equal(cap.tryReserve("u"), true);
  assert.equal(cap.tryReserve("u"), true);
  assert.equal(cap.tryReserve("u"), false);
});
