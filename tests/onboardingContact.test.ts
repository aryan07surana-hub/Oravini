import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveOnboardingContact } from "../server/onboardingContact";

test("phone is required: from the form or already on the account", () => {
  assert.deepEqual(resolveOnboardingContact({ contactName: "  Ann   Lee ", contactPhone: "+1 (415) 555-0100" }), { ok: true, phone: "+14155550100", name: "Ann Lee" });
  const none: any = resolveOnboardingContact({ contactName: "Ann" }); assert.equal(none.ok, false); assert.match(none.message, /phone/i);
  assert.equal((resolveOnboardingContact({}, "+91 98235 37205") as any).phone, "+919823537205");
});
test("an invalid phone is rejected even if the account has one", () => {
  const r: any = resolveOnboardingContact({ contactPhone: "12" }, "+14155550100"); assert.equal(r.ok, false); assert.match(r.message, /valid phone/);
  assert.equal((resolveOnboardingContact({ contactPhone: "abc" }) as any).ok, false);
});
test("name is trimmed and capped; missing name is allowed (account name is kept)", () => {
  assert.equal((resolveOnboardingContact({ contactPhone: "+14155550100", contactName: "x".repeat(300) }) as any).name.length, 100);
  assert.equal((resolveOnboardingContact({ contactPhone: "+14155550100" }) as any).name, "");
});
