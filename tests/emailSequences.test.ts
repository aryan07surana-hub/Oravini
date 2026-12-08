import test, { after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import { registerEmailSequenceRoutes } from "../server/routes/emailSequences";
import { processEmSequences, nextDue, _resetRunnerErrors, getSequenceError } from "../server/emailSequences/runner";
import { setTransportFactory, isDisallowedHostLiteral } from "../server/emailSequences/smtp";
import { createMemoryStore } from "./helpers/emMemoryStore";

// No test here opens a network connection to an SMTP server: the transport is a stub that records messages.
const outbox: any[] = [];
let failWith: any = null;
setTransportFactory(async () => ({ async sendMail(m: any) { if (failWith) throw failWith; outbox.push(m); return {}; } }));

const servers: http.Server[] = [];
after(() => { for (const s of servers) { s.closeAllConnections(); s.close(); } }); // also on failure, so a red test cannot hang the run

async function boot() {
  const mem = createMemoryStore();
  const app = express();
  app.use(express.json());
  // header x-test-user stands in for the session; no header = unauthenticated
  const requireAuth = (req: any, res: any, next: any) => { const u = req.headers["x-test-user"]; if (!u) return res.status(401).json({ message: "Unauthorized" }); req.user = { id: u, role: String(u).startsWith("admin") ? "admin" : "user" }; next(); };
  registerEmailSequenceRoutes(app as any, requireAuth, mem.store);
  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port;
  const call = async (user: string | null, method: string, path: string, body?: any) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}) }, body: body && method !== "GET" ? JSON.stringify(body) : undefined });
    const text = await r.text(); let json: any; try { json = JSON.parse(text); } catch { json = text; }
    return { status: r.status, body: json };
  };
  return { mem, call, close: () => { server.closeAllConnections(); server.close(); } };
}
const SMTP = { provider: "custom", host: "smtp.example.test", port: 587, secure: false, username: "me@example.test", password: "hunter2", fromName: "Me", fromEmail: "me@example.test" };
const STEP = (o: any = {}) => ({ subject: "Hi {{firstName}}", bodyHtml: "<p>Hello {{firstName}}</p>", delayDays: 0, ...o });
async function verifiedUser(t: any, user: string) {
  assert.equal((await t.call(user, "PUT", "/api/email-sequences/smtp", SMTP)).status, 200);
  assert.equal((await t.call(user, "POST", "/api/email-sequences/smtp/test", { to: "me@example.test" })).status, 200);
}

test("unauthenticated requests are rejected on every route", async () => {
  const t = await boot();
  for (const [m, p] of [["GET", "/api/email-sequences"], ["POST", "/api/email-sequences"], ["GET", "/api/email-sequences/smtp"], ["PUT", "/api/email-sequences/smtp"], ["POST", "/api/email-sequences/smtp/test"], ["GET", "/api/email-sequences/x"], ["POST", "/api/email-sequences/x/enroll"], ["GET", "/api/email-sequences/contacts"]]) {
    assert.equal((await t.call(null, m, p, {})).status, 401, `${m} ${p}`);
  }
  t.close();
});

test("CRUD is owner-scoped: another user (even admin) cannot read, change or delete", async () => {
  const t = await boot();
  const a = (await t.call("userA", "POST", "/api/email-sequences", { name: "Welcome", fromEmail: "a@example.test" })).body;
  assert.equal(a.status, "draft");
  const step = (await t.call("userA", "POST", `/api/email-sequences/${a.id}/steps`, STEP())).body;
  for (const who of ["userB", "admin1"]) {
    assert.equal((await t.call(who, "GET", `/api/email-sequences/${a.id}`)).status, 404);
    assert.equal((await t.call(who, "PATCH", `/api/email-sequences/${a.id}`, { name: "x" })).status, 404);
    assert.equal((await t.call(who, "DELETE", `/api/email-sequences/${a.id}`)).status, 404);
    assert.equal((await t.call(who, "POST", `/api/email-sequences/${a.id}/steps`, STEP())).status, 404);
    assert.equal((await t.call(who, "PATCH", `/api/email-sequences/${a.id}/steps/${step.id}`, { subject: "hax" })).status, 404);
    assert.equal((await t.call(who, "DELETE", `/api/email-sequences/${a.id}/steps/${step.id}`)).status, 404);
    assert.equal((await t.call(who, "GET", `/api/email-sequences/${a.id}/enrollments`)).status, 404);
    assert.equal((await t.call(who, "GET", "/api/email-sequences")).body.length, 0);
  }
  // a userId in the body is ignored: ownership always comes from the session
  const c = (await t.call("userB", "POST", "/api/email-sequences", { name: "Mine", userId: "userA" })).body;
  assert.equal(c.userId, "userB");
  assert.equal((await t.call("userA", "GET", "/api/email-sequences")).body.length, 1);
  assert.equal((await t.call("userA", "GET", `/api/email-sequences/${a.id}`)).body.steps[0].subject, "Hi {{firstName}}");
  assert.equal((await t.call("userA", "PATCH", `/api/email-sequences/${a.id}`, { name: "Renamed" })).body.name, "Renamed");
  assert.equal((await t.call("userA", "POST", "/api/email-sequences", { name: "  " })).status, 400);
  assert.equal((await t.call("userA", "DELETE", `/api/email-sequences/${a.id}`)).status, 200);
  t.close();
});

test("step ordering: appended in order, reorder validates, delete renumbers", async () => {
  const t = await boot();
  const s = (await t.call("u1", "POST", "/api/email-sequences", { name: "S" })).body;
  const ids: string[] = [];
  for (const subj of ["one", "two", "three"]) ids.push((await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps`, STEP({ subject: subj }))).body.id);
  let seq = (await t.call("u1", "GET", `/api/email-sequences/${s.id}`)).body;
  assert.deepEqual(seq.steps.map((x: any) => [x.subject, x.stepNumber]), [["one", 1], ["two", 2], ["three", 3]]);
  const rev = [ids[2], ids[0], ids[1]];
  assert.equal((await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps/reorder`, { stepIds: rev })).status, 200);
  seq = (await t.call("u1", "GET", `/api/email-sequences/${s.id}`)).body;
  assert.deepEqual(seq.steps.map((x: any) => x.subject), ["three", "one", "two"]);
  // partial, duplicate, or foreign ids are rejected
  assert.equal((await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps/reorder`, { stepIds: [ids[0]] })).status, 400);
  assert.equal((await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps/reorder`, { stepIds: [ids[0], ids[0], ids[1]] })).status, 400);
  assert.equal((await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps/reorder`, { stepIds: [ids[0], ids[1], "nope"] })).status, 400);
  await t.call("u1", "DELETE", `/api/email-sequences/${s.id}/steps/${ids[0]}`);
  seq = (await t.call("u1", "GET", `/api/email-sequences/${s.id}`)).body;
  assert.deepEqual(seq.steps.map((x: any) => [x.subject, x.stepNumber]), [["three", 1], ["two", 2]]);
  // step validation
  assert.equal((await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps`, { subject: "", bodyHtml: "x" })).status, 400);
  assert.equal((await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps`, STEP({ delayDays: -1 }))).status, 400);
  assert.equal((await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps`, STEP({ delayHours: 30 }))).status, 400);
  t.close();
});

test("SMTP gate: no config, unverified, and verified states; activation is blocked until verified", async () => {
  const t = await boot();
  assert.deepEqual((await t.call("u1", "GET", "/api/email-sequences/smtp")).body, { configured: false, verified: false });
  const s = (await t.call("u1", "POST", "/api/email-sequences", { name: "S" })).body;
  await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps`, STEP());
  let r = await t.call("u1", "PATCH", `/api/email-sequences/${s.id}`, { status: "active" });
  assert.equal(r.status, 409); assert.equal(r.body.code, "smtp_required");
  assert.equal((await t.call("u1", "POST", "/api/email-sequences/smtp/test", { to: "me@example.test" })).status, 409);

  const saved = await t.call("u1", "PUT", "/api/email-sequences/smtp", SMTP);
  assert.equal(saved.body.configured, true); assert.equal(saved.body.verified, false);
  assert.equal(saved.body.hasPassword, true); assert.equal(JSON.stringify(saved.body).includes("hunter2"), false, "password never returned");
  assert.equal((await t.mem.store.getSmtp("u1"))!.password !== undefined, true);
  r = await t.call("u1", "PATCH", `/api/email-sequences/${s.id}`, { status: "active" });
  assert.equal(r.status, 409); assert.equal(r.body.code, "smtp_unverified");

  outbox.length = 0;
  assert.equal((await t.call("u1", "POST", "/api/email-sequences/smtp/test", { to: "not-an-email" })).status, 400);
  assert.equal((await t.call("u1", "POST", "/api/email-sequences/smtp/test", { to: "me@example.test" })).status, 200);
  assert.equal(outbox.length, 1); // went to the stub, not a network
  assert.equal((await t.call("u1", "GET", "/api/email-sequences/smtp")).body.verified, true);
  assert.equal((await t.call("u1", "PATCH", `/api/email-sequences/${s.id}`, { status: "active" })).body.status, "active");

  // editing connection details un-verifies; editing only the From name keeps it; omitted password keeps the old one
  await t.call("u1", "PUT", "/api/email-sequences/smtp", { ...SMTP, password: undefined, fromName: "New Name" });
  assert.equal((await t.call("u1", "GET", "/api/email-sequences/smtp")).body.verified, true);
  await t.call("u1", "PUT", "/api/email-sequences/smtp", { ...SMTP, password: undefined, host: "smtp2.example.test" });
  assert.equal((await t.call("u1", "GET", "/api/email-sequences/smtp")).body.verified, false);

  // a failing test send leaves it unverified and reports the error
  failWith = new Error("connect ECONNREFUSED");
  const bad = await t.call("u1", "POST", "/api/email-sequences/smtp/test", { to: "me@example.test" });
  failWith = null;
  assert.equal(bad.status, 502); assert.match(bad.body.message, /ECONNREFUSED/);
  // private / loopback hosts are refused
  for (const host of ["localhost", "127.0.0.1", "10.0.0.5", "192.168.1.1", "169.254.169.254", "db.internal"]) {
    assert.equal(isDisallowedHostLiteral(host), true, host);
    assert.equal((await t.call("u1", "PUT", "/api/email-sequences/smtp", { ...SMTP, host })).status, 400, host);
  }
  assert.equal((await t.call("u1", "PUT", "/api/email-sequences/smtp", { ...SMTP, password: undefined, port: 99999 })).status, 400);
  // another user sees none of this
  assert.equal((await t.call("u2", "GET", "/api/email-sequences/smtp")).body.configured, false);
  // a sequence with no steps cannot activate
  const empty = (await t.call("u1", "POST", "/api/email-sequences", { name: "E" })).body;
  await verifiedUser(t, "u1");
  assert.equal((await t.call("u1", "PATCH", `/api/email-sequences/${empty.id}`, { status: "active" })).body.code, "no_steps");
  t.close();
});

test("enrollment validation: ownership, CRM eligibility, duplicates, limits", async () => {
  const t = await boot();
  const { data } = t.mem;
  data.crm.push(
    { id: "c1", ownerId: "u1", email: "Ann@Example.test", firstName: "Ann", lastName: "A", doNotContact: false, archivedAt: null },
    { id: "c2", ownerId: "u1", email: "", doNotContact: false, archivedAt: null },
    { id: "c3", ownerId: "u1", email: "bad-email", doNotContact: false, archivedAt: null },
    { id: "c4", ownerId: "u1", email: "dnc@example.test", doNotContact: true, archivedAt: null },
    { id: "c5", ownerId: "u1", email: "arch@example.test", doNotContact: false, archivedAt: new Date() },
    { id: "c6", ownerId: "u2", email: "other@example.test", doNotContact: false, archivedAt: null },
    { id: "c7", ownerId: "u1", email: "ann@example.test", doNotContact: false, archivedAt: null }, // same email as c1
  );
  data.emContacts.push({ id: "e1", userId: "u1", email: "em1@example.test", subscribed: true }, { id: "e2", userId: "u1", email: "unsub@example.test", subscribed: false }, { id: "e3", userId: "u2", email: "x@example.test", subscribed: true });
  const s = (await t.call("u1", "POST", "/api/email-sequences", { name: "S" })).body;
  const url = `/api/email-sequences/${s.id}/enroll`;

  assert.equal((await t.call("u1", "POST", url, { source: "crm", contactIds: ["c1"] })).status, 409, "needs a step first");
  await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps`, STEP());
  await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps`, STEP({ delayDays: 2 }));

  assert.equal((await t.call("u1", "POST", url, { source: "crm", contactIds: [] })).status, 400);
  assert.equal((await t.call("u1", "POST", url, { source: "nope", contactIds: ["c1"] })).status, 400);
  assert.equal((await t.call("u1", "POST", url, { source: "crm", contactIds: Array.from({ length: 501 }, (_, i) => `c${i}`) })).status, 400);
  assert.equal((await t.call("u2", "POST", url, { source: "crm", contactIds: ["c6"] })).status, 404, "other user's sequence");

  const r = (await t.call("u1", "POST", url, { source: "crm", contactIds: ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "ghost"] })).body;
  assert.equal(r.enrolled, 1);
  const reasons = Object.fromEntries(r.skipped.map((x: any) => [x.id, x.reason]));
  assert.deepEqual(reasons, { c2: "no_email", c3: "invalid_email", c4: "do_not_contact", c5: "archived", c6: "not_found", c7: "already_enrolled", ghost: "not_found" });
  // CRM contact was copied into em_contacts (what the runner reads), and gets one pending send per step
  const em = data.emContacts.find((e: any) => e.email === "Ann@Example.test");
  assert.ok(em); assert.equal(em.source, "crm");
  assert.equal(data.sends.filter((x: any) => x.contactId === em.id).length, 2);

  // re-enrolling the same CRM contact is a no-op; so is an em contact
  assert.deepEqual((await t.call("u1", "POST", url, { source: "crm", contactIds: ["c1"] })).body, { enrolled: 0, skipped: [{ id: "c1", reason: "already_enrolled" }] });
  const e = (await t.call("u1", "POST", url, { source: "em", contactIds: ["e1", "e2", "e3", "e1"] })).body;
  assert.equal(e.enrolled, 1);
  assert.deepEqual(Object.fromEntries(e.skipped.map((x: any) => [x.id, x.reason])), { e2: "unsubscribed", e3: "not_found" });

  // picker marks eligibility and never lists other owners' contacts
  const pick = (await t.call("u1", "GET", `/api/email-sequences/contacts?source=crm&sequenceId=${s.id}`)).body.contacts;
  assert.equal(pick.find((c: any) => c.id === "c1").reason, "already_enrolled");
  assert.equal(pick.find((c: any) => c.id === "c4").eligible, false);
  assert.equal(pick.some((c: any) => c.id === "c6"), false);
  const enr = (await t.call("u1", "GET", `/api/email-sequences/${s.id}/enrollments`)).body;
  assert.equal(enr.length, 2); assert.equal(enr[0].total, 2);
  t.close();
});

test("runner: sends through the (stub) transport only when active+verified, honours delays, order, unsubscribe and daily cap", async () => {
  _resetRunnerErrors(); outbox.length = 0; failWith = null;
  const t = await boot();
  const { data } = t.mem;
  data.emContacts.push({ id: "e1", userId: "u1", email: "ann@example.test", firstName: "Ann", subscribed: true });
  const s = (await t.call("u1", "POST", "/api/email-sequences", { name: "S" })).body;
  await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps`, STEP({ subject: "Hi {{firstName}}" }));
  await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps`, STEP({ subject: "Second", delayDays: 2 }));
  await t.call("u1", "POST", `/api/email-sequences/${s.id}/enroll`, { source: "em", contactIds: ["e1"] });

  // draft + no SMTP: nothing goes out
  assert.deepEqual(await processEmSequences({ store: t.mem.store }), { sent: 0, failed: 0, skipped: 0 });
  await verifiedUser(t, "u1"); outbox.length = 0;
  // still draft: nothing
  assert.equal((await processEmSequences({ store: t.mem.store })).sent, 0);
  await t.call("u1", "PATCH", `/api/email-sequences/${s.id}`, { status: "active" });

  const t0 = new Date();
  assert.equal((await processEmSequences({ store: t.mem.store, now: t0 })).sent, 1);
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].subject, "Hi Ann"); assert.equal(outbox[0].to, "ann@example.test");
  assert.match(outbox[0].html, /api\/em\/unsubscribe\//); assert.ok(outbox[0].headers["List-Unsubscribe"]);
  // step 2 is 2 days after step 1: not due after 1 day, due after 2
  assert.equal((await processEmSequences({ store: t.mem.store, now: new Date(t0.getTime() + 86400_000) })).sent, 0);
  assert.equal((await processEmSequences({ store: t.mem.store, now: new Date(t0.getTime() + 2 * 86400_000 + 60_000) })).sent, 1);
  assert.equal(outbox[1].subject, "Second");
  assert.equal((await processEmSequences({ store: t.mem.store, now: new Date(t0.getTime() + 9 * 86400_000) })).sent, 0, "nothing left");
  assert.equal(data.seqs[0].totalSent, 2);

  // unsubscribe via the public link stops pending sends
  data.emContacts.push({ id: "e2", userId: "u1", email: "bob@example.test", subscribed: true });
  await t.call("u1", "POST", `/api/email-sequences/${s.id}/enroll`, { source: "em", contactIds: ["e2"] });
  const track = data.sends.find((x: any) => x.contactId === "e2").trackingId;
  assert.equal((await t.call(null, "GET", `/api/em/unsubscribe/${track}`)).status, 200);
  assert.equal((await t.call(null, "GET", `/api/em/unsubscribe/nope`)).status, 404);
  outbox.length = 0;
  await processEmSequences({ store: t.mem.store, now: new Date(Date.now() + 30 * 86400_000) });
  assert.equal(outbox.length, 0);

  // daily cap
  data.smtp[0].dailySendLimit = 1;
  for (const id of ["e3", "e4"]) data.emContacts.push({ id, userId: "u1", email: `${id}@example.test`, subscribed: true });
  await t.call("u1", "POST", `/api/email-sequences/${s.id}/enroll`, { source: "em", contactIds: ["e3", "e4"] });
  const r = await processEmSequences({ store: t.mem.store, now: new Date(Date.now() + 40 * 86400_000) });
  assert.equal(r.sent, 1);
  t.close();
});

test("runner errors are surfaced per sequence; auth errors un-verify the SMTP; retry works", async () => {
  _resetRunnerErrors(); outbox.length = 0;
  const t = await boot();
  const { data } = t.mem;
  data.emContacts.push({ id: "e1", userId: "u1", email: "ann@example.test", subscribed: true });
  await verifiedUser(t, "u1");
  const s = (await t.call("u1", "POST", "/api/email-sequences", { name: "S" })).body;
  await t.call("u1", "POST", `/api/email-sequences/${s.id}/steps`, STEP());
  await t.call("u1", "POST", `/api/email-sequences/${s.id}/enroll`, { source: "em", contactIds: ["e1"] });
  await t.call("u1", "PATCH", `/api/email-sequences/${s.id}`, { status: "active" });

  failWith = Object.assign(new Error("550 mailbox unavailable"), { responseCode: 550 });
  const r = await processEmSequences({ store: t.mem.store });
  assert.equal(r.failed, 1);
  assert.match(getSequenceError(s.id)!.message, /550/);
  const list = (await t.call("u1", "GET", "/api/email-sequences")).body[0];
  assert.equal(list.stats.failed, 1); assert.match(list.lastError.message, /550/);
  assert.equal((await t.call("u2", "GET", "/api/email-sequences")).body.length, 0);

  failWith = null;
  assert.equal((await processEmSequences({ store: t.mem.store })).sent, 0, "failed sends are not retried automatically");
  assert.equal((await t.call("u1", "POST", `/api/email-sequences/${s.id}/retry-failed`)).body.retried, 1);
  assert.equal((await processEmSequences({ store: t.mem.store })).sent, 1);
  assert.equal(getSequenceError(s.id), null);

  // auth failure: send stays pending, SMTP becomes unverified so nothing else goes out until re-verified
  data.emContacts.push({ id: "e2", userId: "u1", email: "bob@example.test", subscribed: true });
  await t.call("u1", "POST", `/api/email-sequences/${s.id}/enroll`, { source: "em", contactIds: ["e2"] });
  failWith = Object.assign(new Error("Invalid login"), { code: "EAUTH", responseCode: 535 });
  await processEmSequences({ store: t.mem.store });
  failWith = null;
  assert.equal((await t.call("u1", "GET", "/api/email-sequences/smtp")).body.verified, false);
  assert.match(getSequenceError(s.id)!.message, /Re-verify/);
  assert.equal((await processEmSequences({ store: t.mem.store })).sent, 0);
  assert.equal(data.sends.filter((x: any) => x.contactId === "e2")[0].status, "pending");
  t.close();
});

test("nextDue: a failed earlier step blocks later steps", () => {
  const now = new Date();
  const mk = (status: string, n: number) => ({ send: { id: `s${n}`, status, createdAt: new Date(now.getTime() - 9 * 86400_000), sentAt: null } as any, step: { stepNumber: n, delayDays: 0, delayHours: 0 } as any });
  assert.equal(nextDue({ items: [mk("failed", 1), mk("pending", 2)] } as any, now), null);
  assert.equal(nextDue({ items: [mk("sent", 1), mk("pending", 2)] } as any, now)!.send.id, "s2");
});
