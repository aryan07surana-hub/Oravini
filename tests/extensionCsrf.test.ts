import test from "node:test";
import assert from "node:assert/strict";
import { isExtensionRequestAllowed as ok } from "../server/security";

const ext = "chrome-extension://abcdefghijklmnop";
test("token sign-in from an extension origin is allowed", () => assert.equal(ok(ext, "/api/extension/token"), true));
test("Bearer request without cookies from an extension origin is allowed", () => assert.equal(ok(ext, "/api/screen-recordings/draft", "Bearer abc.def"), true));
test("extension origin with no Bearer is rejected", () => assert.equal(ok(ext, "/api/screen-recordings/draft"), false));
test("extension origin with cookies is rejected, even with Bearer", () => {
  assert.equal(ok(ext, "/api/screen-recordings/draft", "Bearer abc.def", "connect.sid=x"), false);
  assert.equal(ok(ext, "/api/extension/token", undefined, "connect.sid=x"), false);
});
test("other origins are not affected", () => {
  assert.equal(ok("https://evil.example", "/api/extension/token"), false);
  assert.equal(ok(undefined, "/api/extension/token"), false);
});
