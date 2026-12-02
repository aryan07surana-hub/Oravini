import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "../server/storage";
import { applyPayments, matchRegistration, resetWebinarPurchaseThrottle } from "../server/webinarPurchaseSync";
import { syncWebinarLeadsToCrm, loadWebinarLeads } from "../server/webinarLeadIntel";

/** In-memory stand-in for the handful of tables the sync touches. No network, no payment processor. */
function makeDb() {
  resetWebinarPurchaseThrottle();
  const db: any = {
    regs: [
      { rid: "regA", webinar_id: "wA", name: "Ana", email: "ana@x.com", phone: null, created_at: new Date("2026-11-01T10:00:00Z"), title: "Webinar A" },
      { rid: "regB", webinar_id: "wB", name: "Ana", email: "ana@x.com", phone: null, created_at: new Date("2026-11-05T10:00:00Z"), title: "Webinar B" },
    ] as any[],
    watch: { regA: 600, regB: 3000 } as Record<string, number>, // B is the live prospect
    contacts: [{ id: "c1", owner_id: "o1", email: "ana@x.com", status: "lead", tags: [], custom_fields: {}, score: 0 }] as any[],
    opps: [
      { id: "oppA", contact_id: "c1", status: "open", stage: "New", is_won: false, wid: "wA", pipeline_id: "p1" },
      { id: "oppB", contact_id: "c1", status: "open", stage: "New", is_won: false, wid: "wB", pipeline_id: "p1" },
    ] as any[],
    purchases: [] as any[],
    ownPayments: [] as any[],
  };
  const q = async (sql: string, params: any[] = []) => {
    const s = sql.replace(/\s+/g, " ");
    if (/^(CREATE TABLE|ALTER TABLE)/.test(s)) return { rows: [] };
    if (/SELECT provider, secret_ciphertext/.test(s)) return { rows: [] };
    if (/FROM whop_platform_payments/.test(s)) return { rows: db.ownPayments };
    if (/SELECT payment_id FROM webinar_purchases/.test(s)) return { rows: db.purchases.filter((p: any) => params[0].includes(p.payment_id)) };
    if (/SELECT r\.id, r\.webinar_id, r\.name, r\.phone/.test(s)) return { rows: db.regs.map((r: any) => ({ id: r.rid, webinar_id: r.webinar_id, name: r.name, phone: r.phone, created_at: r.created_at, email: r.email })) };
    if (/SELECT r\.id AS rid/.test(s)) return { rows: db.regs.map((r: any) => ({ rid: r.rid, webinar_id: r.webinar_id, name: r.name, email: r.email, phone: r.phone, created_at: r.created_at, title: r.title, owner_id: "o1", dur: 3600, ws: db.watch[r.rid] || 0, last_seen: null, cta: 0 })) };
    if (/SELECT id, owner_id, lower\(email\) AS email, status FROM crm_contacts/.test(s)) return { rows: db.contacts };
    if (/FROM crm_opportunities o JOIN crm_pipeline_stages s ON s\.id = o\.stage_id WHERE o\.contact_id = ANY/.test(s)) return { rows: db.opps.map((o: any) => ({ ...o })) };
    if (/SELECT DISTINCT registration_id FROM webinar_purchases/.test(s)) return { rows: db.purchases.filter((p: any) => p.classification === "verified" && params[0].includes(p.registration_id) && (params[1] || p.payment_id.startsWith("manual:"))) };
    if (/^INSERT INTO webinar_purchases/.test(s)) {
      const id = params[0];
      if (db.purchases.some((p: any) => p.payment_id === id)) return { rows: [], rowCount: 0 };
      const manual = /'manual'/.test(s);
      db.purchases.push(manual ? { payment_id: id, registration_id: params[3], webinar_id: params[5], classification: "verified" } : { payment_id: id, registration_id: params[7], webinar_id: params[9], classification: "verified" });
      return { rows: [], rowCount: 1 };
    }
    if (/^UPDATE crm_contacts SET status = 'customer'::crm_contact_status/.test(s)) { db.contacts.find((c: any) => c.id === params[0]).status = "customer"; return { rows: [] }; }
    if (/SELECT tags, custom_fields, score, status FROM crm_contacts/.test(s)) { const c = db.contacts.find((x: any) => x.id === params[0]); return { rows: [c] }; }
    if (/^UPDATE crm_contacts SET score = /.test(s)) { const c = db.contacts.find((x: any) => x.id === params[0]); c.score = params[1]; c.tags = JSON.parse(params[2]); c.custom_fields = { ...c.custom_fields, ...JSON.parse(params[3]) }; if (params[4]) c.status = "customer"; return { rows: [] }; }
    if (/INSERT INTO crm_tags/.test(s)) return { rows: [] };
    if (/SELECT 1 FROM crm_activities/.test(s)) return { rows: [] };
    if (/INSERT INTO crm_activities/.test(s)) return { rows: [{ id: "act" }] };
    if (/SELECT o\.id, o\.pipeline_id FROM crm_opportunities/.test(s)) return { rows: db.opps.filter((o: any) => o.contact_id === params[0] && o.status === "open" && o.wid === params[1]) };
    if (/SELECT id FROM crm_pipeline_stages/.test(s)) return { rows: [{ id: "won-stage" }] };
    if (/^UPDATE crm_opportunities SET stage_id/.test(s)) { const o = db.opps.find((x: any) => x.id === params[1]); o.status = "won"; o.is_won = true; o.stage = "Won"; return { rows: [] }; }
    throw new Error("unexpected SQL in fixture: " + s.slice(0, 80));
  };
  (pool as any).query = q;
  (pool as any).connect = async () => ({ query: async (sql: string, params: any[] = []) => {
    if (/SELECT id FROM crm_contacts|FOR UPDATE|pg_advisory/.test(sql)) return { rows: db.contacts.filter((c: any) => c.email === params[1] || c.email === params[0]).map((c: any) => ({ id: c.id })) };
    return { rows: [] };
  }, release() {} });
  return db;
}

const reg = (db: any, id: string) => { const r = db.regs.find((x: any) => x.rid === id); return { id: r.rid, webinar_id: r.webinar_id, name: r.name, phone: null, created_at: r.created_at, email: r.email }; };
const pay = (over: any = {}) => ({ id: "stripe:ch_1", provider: "stripe", email: "ana@x.com", paidAt: new Date("2026-11-10T10:00:00Z"), amountCents: 9700, currency: "usd", ...over });

test("an unrelated charge on the same email is unclassified: nothing changes", async () => {
  const db = makeDb();
  const r = await applyPayments("o1", [pay()], db.regs.map((x: any) => reg(db, x.rid)));
  assert.deepEqual(r, { verified: 0, unclassified: 1 });
  assert.equal(db.purchases.length, 0);
  assert.equal(db.contacts[0].status, "lead");
  await syncWebinarLeadsToCrm("o1", false);
  assert.ok(db.opps.every((o: any) => o.status === "open"));
  const leads = await loadWebinarLeads("o1", false);
  assert.ok(leads.every(l => !l.bought));
});

test("verified purchase for webinar A moves only A's deal; B stays an open hot prospect", async () => {
  const db = makeDb();
  db.ownPayments = [{ whop_payment_id: "pay_A", amount_cents: 9700, currency: "usd", created_at: new Date("2026-11-10T10:00:00Z"), registration_id: "regA", email: "ana@x.com", webinar_funnel_id: "wA" }];
  await syncWebinarLeadsToCrm("o1", false); // runs the real purchase sync via the own-checkout path
  assert.equal(db.opps.find((o: any) => o.id === "oppA").status, "won");
  assert.equal(db.opps.find((o: any) => o.id === "oppB").status, "open");
  const leads = await loadWebinarLeads("o1", false);
  assert.equal(leads.find(l => l.webinarId === "wA")!.bought, true);
  const b = leads.find(l => l.webinarId === "wB")!;
  assert.equal(b.bought, false);
  assert.equal(b.segment, "hot");
  assert.ok(db.contacts[0].tags.includes("hot-lead") && db.contacts[0].tags.includes("webinar-buyer"));
});

test("two webinars on one email: a payment is never attached to the first eligible registration", () => {
  const db = makeDb();
  const regs = db.regs.map((x: any) => reg(db, x.rid));
  assert.equal(matchRegistration(pay(), regs), null); // email only
  assert.equal(matchRegistration(pay({ registrationId: "regB" }), regs)!.webinar_id, "wB");
  assert.equal(matchRegistration(pay({ registrationId: "regB", checkoutWebinarId: "wA" }), regs), null); // checkout is for the other webinar
  assert.equal(matchRegistration(pay({ registrationId: "regB", paidAt: new Date("2026-11-02T00:00:00Z") }), regs), null); // paid before registering
  assert.equal(matchRegistration(pay({ registrationId: "unknown" }), regs), null);
});

test("replay: the same payment twice is applied once and changes nothing the second time", async () => {
  const db = makeDb();
  const regs = db.regs.map((x: any) => reg(db, x.rid));
  const p = pay({ id: "stripe:ch_9", registrationId: "regA" });
  assert.equal((await applyPayments("o1", [p], regs)).verified, 1);
  assert.equal((await applyPayments("o1", [p], regs)).verified, 0);
  assert.equal(db.purchases.length, 1);
  await syncWebinarLeadsToCrm("o1", false);
  assert.equal(db.opps.find((o: any) => o.id === "oppA").status, "won");
  const before = JSON.stringify(db.opps);
  resetWebinarPurchaseThrottle();
  await syncWebinarLeadsToCrm("o1", false);
  assert.equal(JSON.stringify(db.opps), before);
  assert.equal(db.opps.find((o: any) => o.id === "oppB").status, "open");
});

test("a globally marked Customer does not make other webinar rows Bought", async () => {
  const db = makeDb();
  db.contacts[0].status = "customer";
  const leads = await loadWebinarLeads("o1", false);
  assert.ok(leads.every(l => !l.bought));
  await syncWebinarLeadsToCrm("o1", false);
  assert.ok(db.opps.every((o: any) => o.status === "open"));
});

test("kill switch: WEBINAR_AUTO_PURCHASE_CLASSIFIER=off ignores automatic purchases", async () => {
  const db = makeDb();
  db.ownPayments = [{ whop_payment_id: "pay_A", amount_cents: 9700, currency: "usd", created_at: new Date("2026-11-10T10:00:00Z"), registration_id: "regA", email: "ana@x.com", webinar_funnel_id: "wA" }];
  process.env.WEBINAR_AUTO_PURCHASE_CLASSIFIER = "off";
  try {
    await syncWebinarLeadsToCrm("o1", false);
    assert.ok(db.opps.every((o: any) => o.status === "open"));
    assert.equal(db.purchases.length, 0);
    assert.equal((await loadWebinarLeads("o1", false)).filter(l => l.bought).length, 0);
  } finally { delete process.env.WEBINAR_AUTO_PURCHASE_CLASSIFIER; }
});
