import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "../server/storage";
import { captureLeadToCrm, webinarContactSource } from "../server/crmLeadCapture";

test("webinar contact source names the webinar", () => {
  assert.equal(webinarContactSource("  Launch   Day "), "Webinar: Launch Day");
  assert.equal(webinarContactSource(""), "webinar");
  assert.ok(webinarContactSource("x".repeat(300)).length <= 120);
});

function fakeClient(existing: string | null) {
  const calls: { sql: string; params: any[] }[] = [];
  return {
    calls,
    client: {
      query: async (sql: string, params: any[] = []) => {
        calls.push({ sql, params });
        if (/SELECT id FROM crm_contacts/.test(sql)) return { rows: existing ? [{ id: existing }] : [] };
        if (/INSERT INTO crm_contacts/.test(sql)) return { rows: [{ id: "new-contact" }] };
        if (/INSERT INTO crm_activities/.test(sql)) return { rows: [{ id: "act1" }] };
        return { rows: [] };
      },
      release() {},
    },
  };
}

test("a webinar signup creates a CRM contact with the webinar as source, and logs an activity", async () => {
  const f = fakeClient(null);
  (pool as any).connect = async () => f.client;
  const r = await captureLeadToCrm({ userId: "owner1", email: "Ana@Example.com", name: "Ana Lee", source: webinarContactSource("Launch Day"), tags: ["webinar-registrant", "webinar:launch"], activityTitle: 'Registered for webinar "Launch Day"' });
  assert.deepEqual(r, { contactId: "new-contact", created: true });
  const ins = f.calls.find(c => /INSERT INTO crm_contacts/.test(c.sql))!;
  assert.equal(ins.params[0], "owner1"); assert.equal(ins.params[3], "ana@example.com"); assert.equal(ins.params[5], "Webinar: Launch Day");
  assert.ok(f.calls.some(c => /INSERT INTO crm_activities/.test(c.sql)));
});

test("a repeat signup updates the existing contact (tags merged) instead of duplicating", async () => {
  const f = fakeClient("c-9");
  (pool as any).connect = async () => f.client;
  const r = await captureLeadToCrm({ userId: "owner1", email: "ana@example.com", source: webinarContactSource("Launch Day"), tags: ["webinar:launch"], activityTitle: "Registered again" });
  assert.deepEqual(r, { contactId: "c-9", created: false });
  assert.ok(f.calls.some(c => /UPDATE crm_contacts/.test(c.sql)));
  assert.ok(!f.calls.some(c => /INSERT INTO crm_contacts/.test(c.sql)));
});
