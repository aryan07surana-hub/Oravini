import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync("client/src/pages/client/HookLibrary.tsx", "utf8");
const app = readFileSync("client/src/App.tsx", "utf8");
const routes = new Set([...app.matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]));

test("every internal link on the Hook Library page points to a registered route", () => {
  const links = [...page.matchAll(/(?:href|to)="(\/[^"]*)"/g)].map((m) => m[1]);
  assert.ok(links.length >= 1, "expected at least the empty-state link");
  for (const l of links) assert.ok(routes.has(l), `${l} is not a route in App.tsx`);
});
test("empty-state link goes to the Competitor Study page", () => {
  assert.ok(page.includes('href="/tracking/competitor"'));
  assert.ok(!page.includes('href="/competitor-study"'));
});
