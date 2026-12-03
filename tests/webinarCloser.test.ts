/** Run: npm test. Decision logic is pure; the dry-run tick runs against PGlite (real Postgres in WASM). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { decideStep, draftMessage } from "../server/webinarCloser/decide";
import { runCloserDryRun } from "../server/webinarCloser/dryRun";
import { WEBINAR_OUTBOUND_DISABLED } from "../server/webinarOutboundDisabled";
import { readFileSync } from "node:fs";

const ended = new Date("2026-12-01T12:00:00Z");
const base = { endedAt: ended, clicked: true, purchased: false, optedOut: false, doneSteps: [] as any[], dailyCapReached: false };
const at = (h: number) => new Date(ended.getTime() + h * 3600_000);

test("buyers are never nudged (checked first)", () => {
  assert.deepEqual(decideStep({ ...base, now: at(24), purchased: true, optedOut: true }), { skip: "purchased" });
});
test("only clickers; opted-out skipped", () => {
  assert.deepEqual(decideStep({ ...base, now: at(24), clicked: false }), { skip: "not_interested" });
  assert.deepEqual(decideStep({ ...base, now: at(24), optedOut: true }), { skip: "opted_out" });
});
test("watch share: 50%+ qualifies without a click, 49% does not", () => {
  assert.deepEqual(decideStep({ ...base, clicked: false, watchedPct: 0.5, now: at(24) }), { step: "nudge_24h" });
  assert.deepEqual(decideStep({ ...base, clicked: false, watchedPct: 0.49, now: at(24) }), { skip: "not_interested" });
  assert.deepEqual(decideStep({ ...base, clicked: false, watchedPct: 0.9, purchased: true, now: at(24) }), { skip: "purchased" });
});
test("step timing: due, not due, stale, then second step", () => {
  const noon = (d: number) => new Date(Date.UTC(2026, 11, 1 + d, 12, 0)); // 12:00 UTC each day, ended 12:00 Dec 1
  assert.deepEqual(decideStep({ ...base, now: at(20) }), { skip: "not_due" });
  assert.deepEqual(decideStep({ ...base, now: noon(1) }), { step: "nudge_24h" });
  assert.deepEqual(decideStep({ ...base, now: at(24 + 13) }), { skip: "stale" });
  assert.deepEqual(decideStep({ ...base, now: noon(2), doneSteps: ["nudge_24h"] }), { step: "deadline_48h" });
  assert.deepEqual(decideStep({ ...base, now: noon(2), doneSteps: ["nudge_24h", "deadline_48h"] }), { skip: "complete" });
});
test("quiet hours and daily cap", () => {
  assert.deepEqual(decideStep({ ...base, now: new Date("2026-12-02T22:00:00Z"), endedAt: new Date("2026-12-01T22:00:00Z") }), { skip: "quiet_hours" });
  assert.deepEqual(decideStep({ ...base, now: at(24), dailyCapReached: true }), { skip: "daily_cap" });
});
test("drafts only include http(s) cta links and the host name", () => {
  const d = draftMessage("nudge_24h", { name: "Sam Lee", webinarTitle: "Scale", hostName: "Aryan", ctaUrl: "javascript:alert(1)" });
  assert.ok(!d.text.includes("javascript:")); assert.match(d.text, /Hi Sam,/); assert.match(d.text, /Aryan/);
  assert.match(draftMessage("deadline_48h", { name: "x", webinarTitle: "S", ctaUrl: "https://x.co/o" }).text, /https:\/\/x\.co\/o/);
});

async function db() {
  const { PGlite } = await import("@electric-sql/pglite");
  const d = new PGlite();
  await d.exec(`
    CREATE TABLE webinar_funnels (id VARCHAR PRIMARY KEY, title TEXT, host_name TEXT, cta_url TEXT, scheduled_at TIMESTAMP NOT NULL,
      duration_minutes INT DEFAULT 60, status TEXT, reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE);
    CREATE TABLE webinar_funnel_registrations (id VARCHAR PRIMARY KEY, webinar_id VARCHAR, name TEXT, email TEXT);
    CREATE TABLE webinar_cta_clicks (id SERIAL PRIMARY KEY, webinar_id VARCHAR, email TEXT, registration_id VARCHAR);
    CREATE TABLE webinar_attendance (id SERIAL PRIMARY KEY, webinar_id VARCHAR, registration_id VARCHAR, watch_seconds INT);
    CREATE TABLE webinar_purchases (payment_id TEXT PRIMARY KEY, email TEXT, registration_id VARCHAR, webinar_id VARCHAR);
    INSERT INTO webinar_funnels VALUES ('w1','Scale Webinar','Aryan','https://pay.example/o','2026-12-01 11:00',60,'ended',TRUE);
    INSERT INTO webinar_funnel_registrations VALUES ('r1','w1','Click NoBuy','a@x.com'),('r2','w1','Click Buyer','b@x.com'),('r3','w1','No Click','c@x.com'),('r4','w1','Watcher','d@x.com'),('r5','w1','Brief','e@x.com'),('r6','w1','Watcher Buyer','f@x.com');
    INSERT INTO webinar_cta_clicks(webinar_id,email,registration_id) VALUES ('w1','a@x.com','r1'),('w1','B@X.com',NULL);
    INSERT INTO webinar_attendance(webinar_id,registration_id,watch_seconds) VALUES ('w1','r4',2400),('w1','r5',600),('w1','r6',3000);
    INSERT INTO webinar_purchases VALUES ('p1','b@x.com','r2','w1'),('p3','f@x.com','r6','w1');`);
  const query = async (t: string, v?: any[]) => { if (!v) { await d.exec(t); return { rows: [] as any[], rowCount: 0 }; } const r = await d.query(t, v); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; };
  return { query };
}
const NOW = new Date("2026-12-02T12:30:00Z"); // 24.5h after the 12:00 UTC end

test("dry-run drafts only the un-bought clicker, is idempotent, and never sends", async () => {
  const { query } = await db();
  const noop = async () => {};
  const s1 = await runCloserDryRun(query, NOW, undefined, noop);
  assert.equal(s1.drafted, 2); assert.equal(s1.sent, 0); assert.equal(s1.outboundDisabled, true);
  assert.equal(s1.skipped.purchased, 2); assert.equal(s1.skipped.not_interested, 2); // c (no click, no watch) and e (10 of 60 min)
  const rows = (await query(`SELECT registration_id, step, mode, draft_subject FROM webinar_closer_log`, [])).rows;
  assert.deepEqual(rows.map(r => [r.registration_id, r.step, r.mode]).sort(), [["r1", "nudge_24h", "dry_run"], ["r4", "nudge_24h", "dry_run"]]);
  assert.match(rows.find(r => r.registration_id === "r4").draft_subject, /Scale Webinar/);
  const s2 = await runCloserDryRun(query, NOW, undefined, noop);
  assert.equal(s2.drafted, 0, "second tick must not re-claim"); 
  const n = (await query(`SELECT COUNT(*)::int n FROM webinar_closer_log`, [])).rows[0].n;
  assert.equal(n, 2);
});
test("a purchase recorded between ticks stops the next step", async () => {
  const { query } = await db();
  await runCloserDryRun(query, NOW, undefined, async () => {});
  await query(`INSERT INTO webinar_purchases VALUES ($1,$2,$3,$4)`, ["p2", "a@x.com", "r1", "w1"]);
  const s = await runCloserDryRun(query, new Date("2026-12-03T12:30:00Z"), undefined, async () => {});
  assert.equal(s.drafted, 1, "only the watcher still gets the 48h step; the clicker who bought is stopped"); assert.equal(s.skipped.purchased, 3);
});
test("safety: outbound stays disabled and the closer module has no send path", () => {
  assert.equal(WEBINAR_OUTBOUND_DISABLED, true);
  for (const f of ["decide.ts", "dryRun.ts"]) {
    const src = readFileSync(new URL(`../server/webinarCloser/${f}`, import.meta.url), "utf8");
    assert.ok(!/sendMail|getTransport|nodemailer|fetch\(/.test(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), `${f} must not send`);
  }
});
