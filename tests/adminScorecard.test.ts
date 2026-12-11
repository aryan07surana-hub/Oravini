/** Run: npm test. PGlite with fictional rows, no network and no live data. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildScorecard } from "../server/routes/adminScorecard";

async function mk(opts: { billing?: boolean; crm?: boolean } = {}) {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  const query = async (t: string, v?: any[]) => { const r = await db.query(t, v || []); return { rows: r.rows as any[] }; };
  await db.exec(`CREATE TABLE users (id varchar PRIMARY KEY, name text, email text, role text NOT NULL DEFAULT 'client', survey_completed boolean NOT NULL DEFAULT false, created_at timestamp)`);
  if (opts.billing !== false) await db.exec(`CREATE TABLE billing_payments_v2 (whop_payment_id text PRIMARY KEY, user_id varchar NOT NULL, amount_cents int NOT NULL, currency text NOT NULL, paid_at timestamptz NOT NULL, status text NOT NULL, review_reason text)`);
  if (opts.crm !== false) await db.exec(`CREATE TABLE crm_contacts (id varchar PRIMARY KEY, first_name text, last_name text, email text, do_not_contact boolean NOT NULL DEFAULT false, archived_at timestamp);
    CREATE TABLE crm_tasks (id varchar PRIMARY KEY, contact_id varchar, title text NOT NULL, status text NOT NULL DEFAULT 'open', priority text NOT NULL DEFAULT 'normal', due_at timestamp)`);
  return { db, query };
}
const NOW = new Date("2026-12-10T10:00:00Z"); // Dubai (UTC+4): local today = 2026-12-10

test("windows are the last 7 complete local days vs the 7 before, client accounts only", async () => {
  const { db, query } = await mk();
  await db.exec(`INSERT INTO users(id,role,survey_completed,created_at) VALUES
    ('in-late-utc-date','client',true,'2026-12-02 20:30:00'),  -- Dec 3 00:30 Dubai: current window although the UTC date is Dec 2
    ('last-second','client',false,'2026-12-09 19:59:59'),       -- Dec 9 23:59:59 Dubai: last included instant
    ('today','client',true,'2026-12-09 20:00:00'),              -- Dec 10 00:00 Dubai: today is incomplete, excluded
    ('prev-1','client',true,'2026-12-02 19:59:59'),             -- Dec 2 23:59:59 Dubai: previous window
    ('prev-2','client',false,'2026-11-25 20:00:00'),            -- Nov 26 00:00 Dubai: first previous instant
    ('too-old','client',true,'2026-11-25 19:59:59'),
    ('staff','admin',true,'2026-12-05 10:00:00')`);
  const r: any = await buildScorecard(query, "Asia/Dubai", NOW);
  assert.deepEqual(r.windows, { current: { start: "2026-12-03", end: "2026-12-09" }, previous: { start: "2026-11-26", end: "2026-12-02" }, month: "2026-12" });
  assert.deepEqual(r.scorecard.signups.signups, { current: 2, previous: 2 });
  assert.deepEqual(r.scorecard.signups.onboardingComplete, { current: 1, previous: 1 });
  assert.deepEqual(r.activation, { available: false, reason: "No proven activation event is recorded, so none is shown." });
  const utc: any = await buildScorecard(query, "UTC", NOW); // other zone, other boundaries
  assert.equal(utc.windows.current.end, "2026-12-09"); assert.deepEqual(utc.scorecard.signups.signups, { current: 2, previous: 2 }); assert.deepEqual(utc.scorecard.signups.onboardingComplete, { current: 1, previous: 2 });
});

test("verified-charge cohort counts clients with a real charge as of now; tombstones do not count", async () => {
  const { db, query } = await mk();
  await db.exec(`INSERT INTO users(id,role,created_at) VALUES ('paid','client','2026-12-05 10:00:00'),('refunded-later','client','2026-12-05 11:00:00'),('review','client','2026-12-06 11:00:00'),
    ('tomb-only','client','2026-12-06 12:00:00'),('none','client','2026-12-06 13:00:00'),('prev-paid','client','2026-11-28 10:00:00')`);
  await db.exec(`INSERT INTO billing_payments_v2 VALUES
    ('p1','paid',4900,'usd','2026-12-08T10:00:00Z','fulfilled',null),
    ('p2','refunded-later',9900,'usd','2026-12-06T10:00:00Z','refunded',null),
    ('p3','review',4900,'USD','2026-12-09T10:00:00Z','needs_review','amount mismatch'),
    ('p4','tomb-only',9900,'usd','2026-12-07T10:00:00Z','refunded','reversal-before-fulfillment:refund'),
    ('p5','prev-paid',19900,'eur','2026-11-29T10:00:00Z','fulfilled',null),
    ('p6','paid',1000,'usd','2026-12-10T08:00:00Z','fulfilled',null)`); // today: outside both windows
  const r: any = await buildScorecard(query, "Asia/Dubai", NOW);
  assert.deepEqual(r.scorecard.signups.verifiedCharge, { available: true, current: 3, previous: 1 });
  const usd = r.scorecard.revenue.byCurrency.find((c: any) => c.currency === "usd"), eur = r.scorecard.revenue.byCurrency.find((c: any) => c.currency === "eur");
  assert.deepEqual(usd.current, { grossCents: 4900 + 9900 + 4900, payments: 3 }, "refunded original charge stays, tombstone and today's charge do not, USD/usd merge");
  assert.deepEqual(eur, { currency: "eur", current: { grossCents: 0, payments: 0 }, previous: { grossCents: 19900, payments: 1 } });
  assert.equal(r.scorecard.revenue.byCurrency.length, 2, "currencies are never summed together");
});

test("needs attention: this month's needs_review payments and overdue open tasks on active contacts only", async () => {
  const { db, query } = await mk();
  await db.exec(`INSERT INTO users(id,name,email,role,created_at) VALUES ('u1','Ann','ann@test.com','client','2026-12-01 00:00:00'),('u2','Bo','bo@test.com','client','2026-12-01 00:00:00')`);
  await db.exec(`INSERT INTO billing_payments_v2 VALUES
    ('r1','u1',4900,'usd','2026-12-03T10:00:00Z','needs_review','plan mismatch'),
    ('r2','u2',4900,'usd','2026-11-30T10:00:00Z','needs_review','last month'),
    ('r3','u2',4900,'usd','2026-12-04T10:00:00Z','fulfilled',null),
    ('r4','u2',4900,'usd','2026-12-05T10:00:00Z','needs_review','reversal-before-fulfillment:x')`);
  await db.exec(`INSERT INTO crm_contacts(id,first_name,last_name,do_not_contact,archived_at) VALUES ('c-ok','Cy','Lee',false,null),('c-arch','Ar','Chived',false,'2026-12-01'),('c-dnc','Do','Not',true,null);
    INSERT INTO crm_tasks(id,contact_id,title,status,due_at) VALUES
    ('t-ok','c-ok','Call Cy','open','2026-12-09 09:00:00'),
    ('t-future','c-ok','Later','open','2026-12-11 09:00:00'),
    ('t-done','c-ok','Done','done','2026-12-01 09:00:00'),
    ('t-snooze','c-ok','Snoozed','snoozed','2026-12-01 09:00:00'),
    ('t-arch','c-arch','Archived contact','open','2026-12-01 09:00:00'),
    ('t-dnc','c-dnc','No contact','open','2026-12-01 09:00:00'),
    ('t-orphan',NULL,'No contact link','open','2026-12-01 09:00:00'),
    ('t-nodue','c-ok','No due date','open',NULL)`);
  const r: any = await buildScorecard(query, "Asia/Dubai", NOW);
  assert.equal(r.attention.needsReview.total, 1); assert.equal(r.attention.needsReview.items[0].id, "r1"); assert.equal(r.attention.needsReview.items[0].name, "Ann");
  assert.equal(r.attention.overdueTasks.total, 1); assert.deepEqual(r.attention.overdueTasks.items.map((t: any) => [t.id, t.contact]), [["t-ok", "Cy Lee"]]);
});

test("unavailable is reported separately from zero", async () => {
  const empty = await mk();
  const z: any = await buildScorecard(empty.query, "UTC", NOW);
  assert.equal(z.scorecard.revenue.available, true); assert.deepEqual(z.scorecard.revenue.byCurrency, []);
  assert.equal(z.attention.needsReview.available, true); assert.equal(z.attention.needsReview.total, 0);
  assert.equal(z.attention.overdueTasks.available, true); assert.equal(z.attention.overdueTasks.total, 0);
  assert.deepEqual(z.scorecard.signups.signups, { current: 0, previous: 0 });

  const noBilling = await mk({ billing: false });
  const a: any = await buildScorecard(noBilling.query, "UTC", NOW);
  assert.equal(a.scorecard.revenue.available, false); assert.equal(a.attention.needsReview.available, false);
  assert.equal(a.scorecard.signups.available, true); assert.equal(a.scorecard.signups.verifiedCharge.available, false);
  assert.equal(a.attention.overdueTasks.available, true);

  const noCrm = await mk({ crm: false });
  const b: any = await buildScorecard(noCrm.query, "UTC", NOW);
  assert.equal(b.attention.overdueTasks.available, false); assert.equal(b.attention.needsReview.available, true); assert.equal(b.scorecard.revenue.available, true);
});
