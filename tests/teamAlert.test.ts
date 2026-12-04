import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRecipients, buildApplicationAlert, notifyTeamOfApplication } from "../server/workWithUs/teamAlert";
import { resolvePhoneUpdate } from "../server/userPhone";

const app = { name: "Ann <b>Lee</b>", email: "ann@example.com", phone: "+14155550100", goal: "Reach 10K & sell", source: "audit_report" };

test("recipients: split on comma/space, drop junk, dedupe", () => {
  assert.deepEqual(parseRecipients("a@x.com, b@y.org;a@x.com  nope, <c@z.io>"), ["a@x.com", "b@y.org"]);
  assert.deepEqual(parseRecipients(undefined), []);
});
test("alert escapes applicant text and has no applicant-facing content", () => {
  const m = buildApplicationAlert(app, "https://x.test/admin/work-with-us");
  assert.match(m.subject, /^New Work with us application: Ann/);
  assert.ok(!m.html.includes("<b>Lee</b>")); assert.match(m.html, /&lt;b&gt;Lee/); assert.match(m.html, /10K &amp; sell/);
  assert.match(m.html, /admin\/work-with-us/);
});
test("subject cannot carry header newlines", () => {
  assert.ok(!/[\r\n]/.test(buildApplicationAlert({ ...app, name: "A\r\nBcc: evil@x.com" }).subject));
});
test("no recipients configured: nothing is sent", async () => {
  let n = 0; const r = await notifyTeamOfApplication(app, { recipients: [], send: async () => { n++; } });
  assert.deepEqual(r, { sent: 0, failed: 0, reason: "no_recipients" }); assert.equal(n, 0);
});
test("sends only to the configured team addresses, never the applicant; one failure does not stop the rest or throw", async () => {
  const to: string[] = [];
  const r = await notifyTeamOfApplication(app, { recipients: ["t1@team.com", "t2@team.com", "t3@team.com"], send: async m => { if (m.to === "t2@team.com") throw new Error("boom"); to.push(m.to); } });
  assert.deepEqual(to, ["t1@team.com", "t3@team.com"]); assert.deepEqual(r, { sent: 2, failed: 1 });
  assert.ok(!to.includes(app.email));
});
test("phone update: normalised, invalid rejected", () => {
  assert.deepEqual(resolvePhoneUpdate({ phone: " +1 (415) 555-0100 " }), { ok: true, phone: "+14155550100" });
  assert.equal(resolvePhoneUpdate({ phone: "12" }).ok, false); assert.equal(resolvePhoneUpdate({}).ok, false);
});
