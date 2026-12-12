import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "../server/storage";
import {
  decideCloserStep,
  runWebinarCloserTick,
  sendApprovedCloserDrafts,
  recordWebinarUnsubscribe,
  sanitizeCloserCopy,
  renderCloserEmail,
  inQuietHours,
  closerHooks,
  __resetCloserHooks,
} from "../server/webinarCloser";

const NOW = new Date("2026-12-12T10:00:00Z"); // inside the 06:00-20:00 UTC send window
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);

/** In-memory stand-in for the tables the closer touches. No network, no AI, no mail. */
function makeDb() {
  const db: any = {
    funnels: [
      {
        id: "w1", user_id: "u1", slug: "demo", title: "Demo Webinar", host_name: "Jordan",
        cta_url: "https://buy.example.com", cta_text: "Claim the offer", offer_text: "Coaching", offer_price: "$500",
        offer_expires_at: null, replay_url: null, dur_min: 60, ended_at: hoursAgo(30), // nudge_24h due, deadline_48h not due
      },
    ],
    regs: [
      { id: "rWatch", webinar_id: "w1", name: "Alex Rivera", email: "alex@x.com", phone: null },
      { id: "rClick", webinar_id: "w1", name: "Sam Chen", email: "sam@x.com", phone: "+15551234567" },
      { id: "rBuyer", webinar_id: "w1", name: "Morgan Reed", email: "morgan@x.com", phone: null },
      { id: "rOpted", webinar_id: "w1", name: "Casey Patel", email: "casey@x.com", phone: null },
      { id: "rLow", webinar_id: "w1", name: "Taylor Brooks", email: "taylor@x.com", phone: null },
    ],
    watch: { rWatch: 2736, rClick: 864, rBuyer: 3200, rOpted: 2268, rLow: 1152 } as Record<string, number>, // 76%, 24%, 89%, 63%, 32% of 3600s
    clicks: new Set(["rClick", "rBuyer", "rOpted"]),
    purchases: new Set(["rBuyer"]),
    unsubs: new Set(["w1:casey@x.com"]),
    drafts: [] as any[],
    nextDraftId: 1,
    sentMail: [] as any[],
    sentSms: [] as any[],
  };
  const reg = (id: string) => db.regs.find((r: any) => r.id === id);
  const funnel = (id: string) => db.funnels.find((f: any) => f.id === id);
  const purchased = (rid: string) => db.purchases.has(rid);
  const unsubbed = (wid: string, email: string) => db.unsubs.has(`${wid}:${email.trim().toLowerCase()}`);

  const q = async (sql: string, params: any[] = []): Promise<any> => {
    const s = sql.replace(/\s+/g, " ");
    if (/^\s*(CREATE TABLE|CREATE INDEX|CREATE UNIQUE INDEX|ALTER TABLE)/.test(s)) return { rows: [] };
    // Due funnels
    if (/FROM webinar_funnels f WHERE f\.status IN \('published', 'ended'\)/.test(s)) {
      return { rows: db.funnels.filter((f: any) => !params[0] || f.id === params[0]) };
    }
    // Candidates
    if (/FROM webinar_funnel_registrations r WHERE r\.webinar_id = \$1/.test(s)) {
      return {
        rows: db.regs.filter((r: any) => r.webinar_id === params[0]).map((r: any) => ({
          registration_id: r.id, name: r.name, email: r.email, phone: r.phone,
          email_norm: r.email.toLowerCase(),
          watch_seconds: db.watch[r.id] || 0,
          clicked: db.clicks.has(r.id),
          purchased: purchased(r.id),
          unsubscribed: unsubbed(r.webinar_id, r.email),
        })),
      };
    }
    // Existing steps for a funnel
    if (/SELECT registration_id, step, status FROM webinar_closer_drafts WHERE webinar_id = \$1/.test(s)) {
      return { rows: db.drafts.filter((d: any) => d.webinar_id === params[0]).map((d: any) => ({ registration_id: d.registration_id, step: d.step, status: d.status })) };
    }
    // Claim a step
    if (/^INSERT INTO webinar_closer_drafts/.test(s)) {
      const [webinar_id, registration_id, step, email_norm, watched_pct, clicked] = params;
      if (db.drafts.some((d: any) => d.webinar_id === webinar_id && d.registration_id === registration_id && d.step === step)) {
        return { rows: [], rowCount: 0 };
      }
      const id = db.nextDraftId++;
      db.drafts.push({ id, webinar_id, registration_id, step, status: "generating", email_norm, watched_pct, clicked, subject: null, body: null, sms: null, error: null, sent_at: null });
      return { rows: [{ id }], rowCount: 1 };
    }
    // Row load for generation
    if (/FROM webinar_closer_drafts d JOIN webinar_funnel_registrations r ON r\.id = d\.registration_id JOIN webinar_funnels f ON f\.id = d\.webinar_id WHERE d\.id = \$1/.test(s)) {
      const d = db.drafts.find((x: any) => x.id === params[0]);
      if (!d) return { rows: [] };
      const r = reg(d.registration_id); const f = funnel(d.webinar_id);
      return { rows: [{ ...d, name: r.name, title: f.title, host_name: f.host_name, cta_url: f.cta_url, cta_text: f.cta_text, offer_text: f.offer_text, offer_price: f.offer_price, offer_expires_at: f.offer_expires_at, replay_url: f.replay_url, slug: f.slug }] };
    }
    if (/SET status = 'draft', subject = \$2/.test(s)) {
      const d = db.drafts.find((x: any) => x.id === params[0]);
      Object.assign(d, { status: "draft", subject: params[1], body: params[2], sms: params[3], model: params[4] });
      return { rows: [] };
    }
    if (/SET status = 'error', error = \$2/.test(s)) {
      const d = db.drafts.find((x: any) => x.id === params[0]);
      Object.assign(d, { status: "error", error: params[1] });
      return { rows: [] };
    }
    // Ineligibility cleanup
    if (/^DELETE FROM webinar_closer_drafts d USING webinar_funnel_registrations r/.test(s)) {
      const before = db.drafts.length;
      db.drafts = db.drafts.filter((d: any) => {
        const r = reg(d.registration_id);
        const ineligible = purchased(d.registration_id) || unsubbed(d.webinar_id, r.email);
        return !(d.webinar_id === params[0] && ["generating", "draft", "error"].includes(d.status) && ineligible);
      });
      return { rows: [], rowCount: before - db.drafts.length };
    }
    if (/^UPDATE webinar_closer_drafts d SET status = 'cancelled', updated_at = NOW\(\) FROM webinar_funnel_registrations r/.test(s)) {
      let n = 0;
      for (const d of db.drafts) {
        const r = reg(d.registration_id);
        if (d.webinar_id === params[0] && ["approved", "failed"].includes(d.status) && (purchased(d.registration_id) || unsubbed(d.webinar_id, r.email))) {
          d.status = "cancelled"; n++;
        }
      }
      return { rows: [], rowCount: n };
    }
    // Sender: daily count, approved list, claim, outcome
    if (/SELECT COUNT\(\*\)::int AS n FROM webinar_closer_drafts WHERE status = 'sent'/.test(s)) {
      return { rows: [{ n: db.drafts.filter((d: any) => d.status === "sent").length }] };
    }
    if (/FROM webinar_closer_drafts d JOIN webinar_funnel_registrations r ON r\.id = d\.registration_id JOIN webinar_funnels f ON f\.id = d\.webinar_id WHERE d\.status = 'approved'/.test(s)) {
      return {
        rows: db.drafts.filter((d: any) => d.status === "approved").map((d: any) => {
          const r = reg(d.registration_id); const f = funnel(d.webinar_id);
          return {
            id: d.id, registration_id: d.registration_id, step: d.step, subject: d.subject, body: d.body, sms: d.sms,
            name: r.name, email: r.email, phone: r.phone,
            title: f.title, host_name: f.host_name, slug: f.slug, cta_url: f.cta_url, cta_text: f.cta_text,
            purchased: purchased(d.registration_id), unsubscribed: unsubbed(d.webinar_id, r.email),
          };
        }),
      };
    }
    if (/SET status = 'sending', updated_at = NOW\(\) WHERE id = \$1 AND status = 'approved' RETURNING id/.test(s)) {
      const d = db.drafts.find((x: any) => x.id === params[0] && x.status === "approved");
      if (!d) return { rows: [] };
      d.status = "sending";
      return { rows: [{ id: d.id }] };
    }
    if (/SET status = 'sent', sent_at = NOW\(\)/.test(s)) {
      const d = db.drafts.find((x: any) => x.id === params[0]);
      Object.assign(d, { status: "sent", sent_at: NOW, error: params[1] });
      return { rows: [] };
    }
    if (/SET status = 'failed', error = \$2/.test(s)) {
      const d = db.drafts.find((x: any) => x.id === params[0]);
      Object.assign(d, { status: "failed", error: params[1] });
      return { rows: [] };
    }
    // Unsubscribe
    if (/SELECT id, email FROM webinar_funnel_registrations WHERE id = \$1 AND webinar_id = \$2/.test(s)) {
      const r = db.regs.find((x: any) => x.id === params[0] && x.webinar_id === params[1]);
      return { rows: r ? [{ id: r.id, email: r.email }] : [] };
    }
    if (/^INSERT INTO webinar_unsubscribes/.test(s)) {
      db.unsubs.add(`${params[0]}:${params[1]}`);
      return { rows: [], rowCount: 1 };
    }
    if (/UPDATE webinar_closer_drafts SET status = 'cancelled', updated_at = NOW\(\) WHERE webinar_id = \$1 AND registration_id = \$2/.test(s)) {
      let n = 0;
      for (const d of db.drafts) {
        if (d.webinar_id === params[0] && d.registration_id === params[1] && ["generating", "draft", "error", "approved", "failed"].includes(d.status)) {
          d.status = "cancelled"; n++;
        }
      }
      return { rows: [], rowCount: n };
    }
    if (/^UPDATE webinar_closer_drafts SET status = 'cancelled', updated_at = NOW\(\) WHERE id = \$1 AND status = 'approved'$/.test(s)) {
      const d = db.drafts.find((x: any) => x.id === params[0]);
      if (d) d.status = "cancelled";
      return { rows: [] };
    }
    throw new Error("unexpected SQL in fixture: " + s.slice(0, 120));
  };
  (pool as any).query = q;
  return db;
}

function stubHooks() {
  __resetCloserHooks();
  const drafted: any[] = [];
  closerHooks.drafter = async (ctx) => {
    drafted.push(ctx);
    return { subject: `Re: ${ctx.webinarTitle}`, body: `Hi ${ctx.firstName}, following up.`, sms: `Hi ${ctx.firstName}, quick follow-up.` };
  };
  return drafted;
}

// ── Pure decision rules ─────────────────────────────────────────────────────
test("decideCloserStep: eligibility and exclusions", () => {
  const endedAt = hoursAgo(30);
  const base = { endedAt, now: NOW, clicked: false, watchedPct: 0, purchased: false, optedOut: false, doneSteps: [] as any[] };
  assert.deepEqual(decideCloserStep({ ...base, watchedPct: 0.76 }), { step: "nudge_24h" });
  assert.deepEqual(decideCloserStep({ ...base, clicked: true, watchedPct: 0.24 }), { step: "nudge_24h" });
  assert.deepEqual(decideCloserStep({ ...base, watchedPct: 0.32 }), { skip: "not_interested" });
  assert.deepEqual(decideCloserStep({ ...base, clicked: true, purchased: true }), { skip: "purchased" });
  assert.deepEqual(decideCloserStep({ ...base, clicked: true, optedOut: true }), { skip: "opted_out" });
  // buyer check wins even when both flags are set
  assert.deepEqual(decideCloserStep({ ...base, clicked: true, purchased: true, optedOut: true }), { skip: "purchased" });
});

test("decideCloserStep: timing, step order, staleness", () => {
  const base = { now: NOW, clicked: true, watchedPct: 0, purchased: false, optedOut: false };
  assert.deepEqual(decideCloserStep({ ...base, endedAt: hoursAgo(10), doneSteps: [] }), { skip: "not_due" });
  assert.deepEqual(decideCloserStep({ ...base, endedAt: hoursAgo(30), doneSteps: ["nudge_24h"] }), { skip: "not_due" });
  assert.deepEqual(decideCloserStep({ ...base, endedAt: hoursAgo(50), doneSteps: ["nudge_24h"] }), { step: "deadline_48h" });
  assert.deepEqual(decideCloserStep({ ...base, endedAt: hoursAgo(70), doneSteps: ["nudge_24h"] }), { skip: "stale" });
  assert.deepEqual(decideCloserStep({ ...base, endedAt: hoursAgo(50), doneSteps: ["nudge_24h", "deadline_48h"] }), { skip: "complete" });
});

// ── Draft generation with fake DB ───────────────────────────────────────────
test("tick drafts only engaged non-buyers, each step claimed once", async () => {
  const db = makeDb();
  const drafted = stubHooks();
  const r1 = await runWebinarCloserTick(NOW);
  assert.deepEqual(r1, { drafted: 2, failed: 0, removed: 0 });
  const byReg = new Map(db.drafts.map((d: any) => [d.registration_id, d]));
  assert.equal(byReg.get("rWatch").status, "draft");
  assert.equal(byReg.get("rWatch").step, "nudge_24h");
  assert.equal(byReg.get("rWatch").watched_pct, 76);
  assert.equal(byReg.get("rClick").status, "draft");
  assert.equal(byReg.get("rClick").clicked, true);
  assert.equal(byReg.has("rBuyer"), false);
  assert.equal(byReg.has("rOpted"), false);
  assert.equal(byReg.has("rLow"), false);
  assert.equal(drafted.length, 2);
  // Second tick: no duplicates, no new AI calls.
  const r2 = await runWebinarCloserTick(NOW);
  assert.deepEqual(r2, { drafted: 0, failed: 0, removed: 0 });
  assert.equal(db.drafts.length, 2);
  assert.equal(drafted.length, 2);
});

test("tick drafts the 48h step once it is due, never before", async () => {
  const db = makeDb();
  stubHooks();
  await runWebinarCloserTick(NOW);
  const later = new Date(NOW.getTime() + 20 * 3600_000); // ended 50h ago
  const r = await runWebinarCloserTick(later);
  assert.equal(r.drafted, 2);
  assert.ok(db.drafts.every((d: any) => d.step === "deadline_48h" || d.step === "nudge_24h"));
  assert.equal(db.drafts.filter((d: any) => d.step === "deadline_48h").length, 2);
});

test("a purchase removes the unreviewed draft; an approved one is cancelled", async () => {
  const db = makeDb();
  stubHooks();
  await runWebinarCloserTick(NOW);
  db.drafts.find((d: any) => d.registration_id === "rClick").status = "approved";
  db.purchases.add("rWatch");
  db.purchases.add("rClick");
  const r = await runWebinarCloserTick(NOW);
  assert.equal(r.removed, 2); // 1 deleted + 1 cancelled
  assert.equal(db.drafts.some((d: any) => d.registration_id === "rWatch"), false);
  assert.equal(db.drafts.find((d: any) => d.registration_id === "rClick").status, "cancelled");
});

test("unsubscribe records the opt-out and cancels anything unsent", async () => {
  const db = makeDb();
  stubHooks();
  await runWebinarCloserTick(NOW);
  const res = await recordWebinarUnsubscribe("w1", "rWatch");
  assert.equal(res?.email, "alex@x.com");
  assert.ok(db.unsubs.has("w1:alex@x.com"));
  assert.equal(db.drafts.find((d: any) => d.registration_id === "rWatch").status, "cancelled");
  // Nothing is drafted again for an unsubscribed address.
  const r = await runWebinarCloserTick(NOW);
  assert.equal(r.drafted, 0);
  // Unknown registration is a clean miss, not an error.
  assert.equal(await recordWebinarUnsubscribe("w1", "nope"), null);
});

// ── Sending ─────────────────────────────────────────────────────────────────
test("sender emails approved drafts only, re-checking buyers at send time", async () => {
  const db = makeDb();
  stubHooks();
  const mailed: any[] = [];
  const smsed: any[] = [];
  closerHooks.sendMail = async (o: any) => { mailed.push(o); };
  closerHooks.sendSms = async (to: string, body: string) => { smsed.push({ to, body }); return true; };
  await runWebinarCloserTick(NOW);
  for (const d of db.drafts) d.status = "approved";
  db.purchases.add("rWatch"); // bought after approval
  const r = await sendApprovedCloserDrafts(NOW);
  assert.deepEqual(r, { sent: 1, failed: 0, cancelled: 1 });
  assert.equal(mailed.length, 1);
  assert.equal(mailed[0].to, "sam@x.com");
  assert.match(mailed[0].html, /Unsubscribe/);
  assert.match(mailed[0].html, /buy\.example\.com/);
  assert.equal(smsed.length, 1); // rClick has a phone
  assert.match(smsed[0].body, /STOP/);
  assert.equal(db.drafts.find((d: any) => d.registration_id === "rClick").status, "sent");
  assert.equal(db.drafts.find((d: any) => d.registration_id === "rWatch").status, "cancelled");
  // Approved rows that were sent stay sent: a second pass sends nothing.
  const r2 = await sendApprovedCloserDrafts(NOW);
  assert.deepEqual(r2, { sent: 0, failed: 0, cancelled: 0 });
  assert.equal(mailed.length, 1);
});

test("sender holds drafts during quiet hours", async () => {
  const db = makeDb();
  stubHooks();
  const mailed: any[] = [];
  closerHooks.sendMail = async (o: any) => { mailed.push(o); };
  await runWebinarCloserTick(NOW);
  for (const d of db.drafts) d.status = "approved";
  const night = new Date("2026-12-12T02:00:00Z");
  assert.equal(inQuietHours(night), true);
  const r = await sendApprovedCloserDrafts(night);
  assert.deepEqual(r, { sent: 0, failed: 0, cancelled: 0 });
  assert.equal(mailed.length, 0);
});

// ── Copy handling ───────────────────────────────────────────────────────────
test("sanitizeCloserCopy clamps, falls back and rejects empties", () => {
  const c = sanitizeCloserCopy({ subject: "  Hi   there  ", body: "Line one.\n\n\n\nLine two.", sms: "" });
  assert.equal(c.subject, "Hi there");
  assert.equal(c.body, "Line one.\n\nLine two.");
  assert.equal(c.sms, "Line one.");
  assert.equal(sanitizeCloserCopy({ subject: "x".repeat(200), body: "b" }).subject.length, 140);
  assert.throws(() => sanitizeCloserCopy({ subject: "", body: "" }));
});

test("renderCloserEmail escapes markup and appends the unsubscribe link", () => {
  const { html, text } = renderCloserEmail({
    body: "Hi <b>Alex</b>,\n\nSecond para.",
    ctaUrl: "https://buy.example.com", ctaText: "Claim the offer",
    unsubscribeUrl: "https://oravini.com/w/demo/unsubscribe/r1", hostName: "Jordan",
  });
  assert.match(html, /&lt;b&gt;Alex&lt;\/b&gt;/);
  assert.match(html, /https:\/\/oravini\.com\/w\/demo\/unsubscribe\/r1/);
  assert.match(html, /Claim the offer/);
  assert.match(text, /Unsubscribe: https:\/\/oravini\.com\/w\/demo\/unsubscribe\/r1/);
});
