import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNTRIES, flagOf, splitPhone, joinPhone } from "../client/src/lib/countries";
import { normalizePhone } from "../server/auditFlow/content";

test("country list: unique ISO codes, numeric dial codes, flags built from ISO", () => {
  const iso = COUNTRIES.map(c => c[0]); assert.equal(new Set(iso).size, iso.length);
  assert.ok(COUNTRIES.length >= 225);
  for (const c of COUNTRIES) { assert.match(c[0], /^[A-Z]{2}$/); assert.match(c[2], /^\d{1,4}$/); }
  assert.equal(flagOf("IN"), "\u{1F1EE}\u{1F1F3}");
});
test("join: strips formatting and a leading 0, empty stays empty", () => {
  assert.equal(joinPhone("IN", "98235 37205"), "+919823537205");
  assert.equal(joinPhone("GB", "07700 900123"), "+447700900123");
  assert.equal(joinPhone("US", "(415) 555-0100"), "+14155550100");
  assert.equal(joinPhone("US", ""), "");
});
test("split: longest dial code wins and round-trips", () => {
  assert.deepEqual(splitPhone("+919823537205"), { iso: "IN", national: "9823537205" });
  assert.deepEqual(splitPhone("+14155550100"), { iso: "US", national: "4155550100" });
  assert.equal(splitPhone("+16841234567")?.iso, "AS");
  assert.equal(splitPhone("9823537205"), null);
  for (const n of ["+447700900123", "+971501234567", "+61412345678"]) { const p = splitPhone(n)!; assert.equal(joinPhone(p.iso, p.national), n); }
});
test("output passes the server phone check; too short is rejected", () => {
  assert.equal(normalizePhone(joinPhone("IN", "9823537205")), "+919823537205");
  assert.equal(normalizePhone(joinPhone("IN", "12")), null);
});
