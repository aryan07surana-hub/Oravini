import test from "node:test";
import assert from "node:assert/strict";
import nodeCrypto from "node:crypto";
import { pool } from "../server/storage";
import {
  computeWindow, parseDrafts, isUnqualified, registerDmSetterRoutes, __setAiGenerator, trainingStats, isEdited, INTENTS,
  bucketFor, classifyAutomation, validateAutomationLevel, summarizeLeadStatuses, summarizeSuggestions, summarizeConversations,
} from "../server/routes/dmSetter";

const NOW = new Date("2026-12-08T12:00:00Z");
const hoursAgo = (h: number, extraMin = 0) => new Date(NOW.getTime() - h * 3600_000 - extraMin * 60_000);

test("24h window: 23h59 inside, 24h01 outside, missing/invalid = outside", () => {
  assert.equal(computeWindow(new Date(NOW.getTime() - (24 * 60 - 1) * 60_000), NOW).inside, true);
  assert.equal(computeWindow(new Date(NOW.getTime() - (24 * 60 + 1) * 60_000), NOW).inside, false);
  assert.equal(computeWindow(null, NOW).inside, false);
  assert.equal(computeWindow(undefined, NOW).inside, false);
  assert.equal(computeWindow("not a date", NOW).inside, false);
  assert.equal(computeWindow(new Date(NOW.getTime() + 60_000), NOW).inside, false); // future timestamp = untrusted
  assert.equal(computeWindow(null, NOW).lastInboundAt, null);
});

test("parseDrafts: strict intent enum, max 3, length cap, tolerates fences", () => {
  const raw = "```json\n" + JSON.stringify({ drafts: [
    { intent: "qualify", label: "Qualify", text: "what's your goal?" },
    { intent: "BOOK_CALL", label: "", text: "x".repeat(900) },
    { intent: "sell_hard", label: "Bad", text: "dropped: not in enum" },
    { intent: "engage", label: "Engaging", text: "" },
    { intent: "follow_up", label: "Follow-up", text: "still there?" },
    { intent: "answer_question", label: "Question", text: "fourth valid is cut" },
  ] }) + "\n```";
  const d = parseDrafts(raw);
  assert.equal(d.length, 3);
  assert.deepEqual(d.map(x => x.intent), ["qualify", "book_call", "follow_up"]);
  assert.ok(d.every(x => (INTENTS as readonly string[]).includes(x.intent)));
  assert.equal(d[1].text.length, 400);
  assert.deepEqual(parseDrafts("garbage"), []);
  assert.equal(parseDrafts('[{"intent":"engage","label":"E","text":"hey"}]').length, 1); // bare array
});

test("isUnqualified is case-insensitive and exact", () => {
  assert.ok(isUnqualified("Unqualified")); assert.ok(isUnqualified(" unqualified "));
  assert.ok(!isUnqualified("qualified")); assert.ok(!isUnqualified(null));
});

test("trainingStats + isEdited", () => {
  assert.equal(isEdited("hi", "hi "), false); assert.equal(isEdited("hi", "hello"), true); assert.equal(isEdited("hi", null), false);
  const s = trainingStats([
    { sent: true, edited: false, verdict: "correct" }, { sent: true, edited: true, verdict: "partial" },
    { sent: false, edited: false, verdict: null }, { sent: true, edited: false, verdict: "incorrect" },
  ]);
  assert.equal(s.acceptRate, 67); assert.equal(s.editRate, 33); assert.deepEqual(s.verdicts, { correct: 1, incorrect: 1, partial: 1 });
  assert.equal(trainingStats([]).acceptRate, null);
});

// ── Route tests against an in-memory fake DB ────────────────────────────────

function encrypt(plain: string) {
  const key = nodeCrypto.createHash("sha256").update(process.env.AI_KEY_ENCRYPTION_SECRET || "oravini-fallback-key-change-in-prod!!").digest();
  const iv = nodeCrypto.randomBytes(12); const c = nodeCrypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv.toString("hex"), c.getAuthTag().toString("hex"), enc.toString("hex")].join(".");
}

function setup(opts: { lastDm?: Date | null; lead?: any; brain?: boolean; inbox?: any[]; dash?: Record<string, any>; failBookings?: boolean } = {}) {
  const db = {
    suggestions: [] as any[], state: new Map<string, any>(),
    lastDm: opts.lastDm === undefined ? hoursAgo(1) : opts.lastDm, lead: opts.lead ?? null,
    aiCalls: 0, lastPrompt: null as any, levels: new Map<string, number>(), sqlLog: [] as string[],
  };
  (pool as any).query = async (sql: string, p: any[] = []) => {
    db.sqlLog.push(sql);
    if (/^\s*(CREATE|ALTER)/.test(sql)) return { rows: [] };
    const D = opts.dash?.[p[0]] ?? {};
    if (sql.includes("LOWER(TRIM(status)) AS status")) return { rows: D.statuses ?? [] };
    if (sql.includes("COUNT(DISTINCT sender_id)")) return { rows: [{ inbound: D.inbound ?? 0, senders: D.senders ?? 0 }] };
    if (sql.includes("FROM (SELECT DISTINCT ON")) return { rows: D.conv ?? [] };
    if (sql.includes("SELECT chosen_index, edited_text, sent, drafts")) return { rows: D.sug ?? [] };
    if (sql.includes("sender_id = ANY")) return { rows: D.stateRows ?? [] };
    if (sql.includes("AS handle")) return { rows: D.leadRows ?? [] };
    if (sql.includes("COALESCE(TRIM(email)") && sql.includes("COUNT(*)::int AS n FROM dm_leads")) return { rows: [{ n: D.emailLeads ?? 0 }] };
    if (sql.includes("FROM scheduled_bookings")) { if (opts.failBookings) throw new Error('relation "scheduled_bookings" does not exist'); return { rows: [{ n: D.bookings ?? 0 }] }; }
    if (sql.includes("SELECT automation_level")) return { rows: db.levels.has(p[0]) ? [{ automation_level: db.levels.get(p[0]) }] : [] };
    if (sql.includes("INSERT INTO dm_setter_playbooks (user_id, automation_level")) { db.levels.set(p[0], p[1]); return { rows: [] }; }
    if (sql.includes("DISTINCT ON")) return { rows: opts.inbox ?? [] };
    if (sql.includes("SELECT sender_id, ai_enabled")) return { rows: [...db.state.entries()].map(([sender_id, v]) => ({ sender_id, ...v })) };
    if (sql.includes("MAX(received_at)")) return { rows: [{ last_at: db.lastDm }] };
    if (sql.includes("FROM dm_webhook_events") && sql.includes("sender_username")) return { rows: [{ sender_username: "alex.fit" }] };
    if (sql.includes("FROM dm_leads")) return { rows: db.lead ? [db.lead] : [] };
    if (sql.includes("FROM dm_ai_configs")) return { rows: opts.brain === false ? [] : [{ provider: "claude", api_key_encrypted: encrypt("sk-test"), system_prompt: "Be brief.", voice_description: "casual", example_conversations: [{ userMsg: "hi", aiReply: "hey! what's up" }] }] };
    if (sql.includes("FROM dm_setter_playbooks")) return { rows: [{ offer: "Coaching", price_range: "$3k+", conversation_goal: "book_call", qualify_rules: ["has budget"], disqualify_rules: [] }] };
    if (sql.includes("FROM dm_setter_state")) { const s = db.state.get(p[1]); return { rows: s ? [s] : [] }; }
    if (sql.includes("INSERT INTO dm_setter_state")) {
      const [, sender, enabled, takeover] = p;
      db.state.set(sender, { ai_enabled: enabled, human_takeover_at: takeover ? new Date() : enabled ? null : db.state.get(sender)?.human_takeover_at ?? null });
      return { rows: [] };
    }
    if (sql.includes("INSERT INTO dm_setter_suggestions")) { const row = { id: "s" + (db.suggestions.length + 1), user_id: p[0], sender_id: p[1], drafts: JSON.parse(p[4]), chosen_index: null, edited_text: null, sent: false, verdict: null, verdict_note: null }; db.suggestions.push(row); return { rows: [{ id: row.id }] }; }
    if (sql.includes("UPDATE dm_setter_suggestions SET chosen_index")) { const r = db.suggestions.find(x => x.id === p[0] && x.user_id === p[1]); if (!r) return { rows: [] }; Object.assign(r, { chosen_index: p[2], edited_text: p[3], sent: p[4] }); return { rows: [{ drafts: r.drafts }] }; }
    if (sql.includes("UPDATE dm_setter_suggestions SET verdict")) { const r = db.suggestions.find(x => x.id === p[0] && x.user_id === p[1]); if (!r) return { rows: [] }; Object.assign(r, { verdict: p[2], verdict_note: p[3] }); return { rows: [{ id: r.id }] }; }
    if (sql.includes("FROM dm_setter_suggestions")) return { rows: db.suggestions.map(r => ({ ...r, created_at: new Date() })) };
    throw new Error("unexpected SQL: " + sql.slice(0, 80));
  };
  __setAiGenerator(async ({ system, messages }) => {
    db.aiCalls++; db.lastPrompt = { system, messages };
    return JSON.stringify({ drafts: [{ intent: "qualify", label: "Qualify", text: "What are you trying to hit?" }, { intent: "book_call", label: "Book call", text: "Want to hop on a quick call?" }] });
  });
  const routes: Record<string, any> = {};
  const reg = (m: string) => (p: string, _a: any, h: any) => { routes[`${m} ${p}`] = h; };
  registerDmSetterRoutes({ get: reg("GET"), post: reg("POST") } as any, (_q, _s, n) => n());
  const call = async (key: string, body: any = {}, params: any = {}, query: any = {}, user: any = { id: "u1", role: "user" }) => {
    let out: any, code = 200;
    const res: any = { json: (b: any) => { out = b; return res; }, status: (c: number) => { code = c; return res; } };
    await routes[key]({ user, body, params, query } as any, res);
    return { code, body: out };
  };
  return { db, call };
}

const convo = [{ role: "user", content: "How much is it?" }];

test("suggest: returns validated drafts, persists a row, includes window + prompt pieces", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { db, call } = setup();
  const r = await call("POST /api/dm/setter/suggest", { senderId: "ig1", conversation: convo });
  assert.equal(r.code, 200);
  assert.equal(r.body.drafts.length, 2);
  assert.equal(r.body.suggestionId, "s1");
  assert.equal(r.body.window.inside, true);
  assert.equal(r.body.aiEnabled, true);
  assert.equal(db.suggestions[0].sender_id, "ig1"); // logged for later rate limiting
  assert.match(db.lastPrompt.system, /Be brief\./); assert.match(db.lastPrompt.system, /casual/);
  assert.match(db.lastPrompt.system, /Coaching/); assert.match(db.lastPrompt.system, /Never mention being an AI/);
  assert.equal(db.lastPrompt.messages[0].content, "hi"); // few-shot first
  assert.equal(db.lastPrompt.messages.at(-1).content, "How much is it?");
});

test("suggest: missing last-inbound = outside window (still suggests, flagged)", async () => {
  const { call } = setup({ lastDm: null });
  const r = await call("POST /api/dm/setter/suggest", { senderId: "ig1", conversation: convo });
  assert.equal(r.body.window.inside, false); assert.equal(r.body.drafts.length, 2);
});

test("suggest: Unqualified lead is blocked, no model call, nothing persisted", async () => {
  const { db, call } = setup({ lead: { name: "Alex", status: "Unqualified", is_opted_out: false } });
  const r = await call("POST /api/dm/setter/suggest", { senderId: "ig1", conversation: convo });
  assert.equal(r.body.blocked, true); assert.equal(r.body.reason, "unqualified"); assert.deepEqual(r.body.drafts, []);
  assert.equal(db.aiCalls, 0); assert.equal(db.suggestions.length, 0);
});

test("suggest: requires AI Brain config and a trailing lead message", async () => {
  assert.equal((await setup({ brain: false }).call("POST /api/dm/setter/suggest", { senderId: "ig1", conversation: convo })).code, 400);
  const { call } = setup();
  assert.equal((await call("POST /api/dm/setter/suggest", { senderId: "ig1", conversation: [{ role: "assistant", content: "hi" }] })).code, 400);
  assert.equal((await call("POST /api/dm/setter/suggest", { senderId: "", conversation: convo })).code, 400);
});

test("suggest: bad model output -> 502, nothing persisted", async () => {
  const { db, call } = setup(); __setAiGenerator(async () => "sorry I can't");
  const r = await call("POST /api/dm/setter/suggest", { senderId: "ig1", conversation: convo });
  assert.equal(r.code, 502); assert.equal(db.suggestions.length, 0);
});

test("choose + verdict persist the final text, sent flag, and verdict; reject bad input", async () => {
  const { db, call } = setup();
  const s = await call("POST /api/dm/setter/suggest", { senderId: "ig1", conversation: convo });
  const c = await call("POST /api/dm/setter/suggest/:id/choose", { chosenIndex: 1, editedText: "Want to jump on a call this week?", sent: true }, { id: s.body.suggestionId });
  assert.equal(c.body.edited, true);
  assert.deepEqual([db.suggestions[0].chosen_index, db.suggestions[0].edited_text, db.suggestions[0].sent], [1, "Want to jump on a call this week?", true]);
  assert.equal((await call("POST /api/dm/setter/suggest/:id/choose", { chosenIndex: 9 }, { id: "s1" })).code, 400);
  assert.equal((await call("POST /api/dm/setter/suggest/:id/choose", { chosenIndex: 0 }, { id: "nope" })).code, 404);
  const v = await call("POST /api/dm/setter/suggest/:id/verdict", { verdict: "partial", note: "tone off" }, { id: "s1" });
  assert.equal(v.body.ok, true); assert.equal(db.suggestions[0].verdict, "partial"); assert.equal(db.suggestions[0].verdict_note, "tone off");
  assert.equal((await call("POST /api/dm/setter/suggest/:id/verdict", { verdict: "great" }, { id: "s1" })).code, 400);
  const t = await call("GET /api/dm/setter/training");
  assert.equal(t.body.stats.editRate, 100); assert.equal(t.body.stats.verdicts.partial, 1); assert.equal(t.body.items[0].edited, true);
});

test("takeover on manual send: state pauses the AI, suggest then shows paused (no model call); re-enable clears it", async () => {
  const { db, call } = setup();
  await call("POST /api/dm/setter/state", { senderId: "ig1", takeover: true });
  const st = await call("GET /api/dm/setter/state", {}, {}, { senderId: "ig1" });
  assert.equal(st.body.aiEnabled, false); assert.ok(st.body.humanTakeoverAt);
  const r = await call("POST /api/dm/setter/suggest", { senderId: "ig1", conversation: convo });
  assert.equal(r.body.reason, "takeover"); assert.equal(r.body.message, "AI paused - you took over"); assert.equal(db.aiCalls, 0);
  await call("POST /api/dm/setter/state", { senderId: "ig1", aiEnabled: true });
  const st2 = await call("GET /api/dm/setter/state", {}, {}, { senderId: "ig1" });
  assert.equal(st2.body.aiEnabled, true); assert.equal(st2.body.humanTakeoverAt, null);
  assert.equal((await call("POST /api/dm/setter/suggest", { senderId: "ig1", conversation: convo })).body.drafts.length, 2);
});

test("playground returns a labeled simulation and persists nothing", async () => {
  const { db, call } = setup(); __setAiGenerator(async () => "hey! tell me more about your goals");
  const r = await call("POST /api/dm/setter/playground", { messages: [{ role: "user", content: "hi" }] });
  assert.equal(r.body.simulation, true); assert.match(r.body.reply, /goals/); assert.equal(db.suggestions.length, 0);
});

// ── Automation level (classification only) ──────────────────────────────────

const OK = { takeover: false, unqualified: false, optedOut: false, windowInside: true };
const ids = Array.from({ length: 400 }, (_, i) => `ig${i}`);

test("bucket is deterministic, in 0-99, and spread across buckets", () => {
  assert.equal(bucketFor("u1", "ig7"), bucketFor("u1", "ig7"));
  const b = ids.map(i => bucketFor("u1", i));
  assert.ok(b.every(x => Number.isInteger(x) && x >= 0 && x <= 99));
  assert.ok(new Set(b).size > 50); // not degenerate
  assert.notEqual(ids.map(i => bucketFor("u1", i)).join(), ids.map(i => bucketFor("u2", i)).join()); // user-scoped
});

test("no flipping at an unchanged level; raising only adds; lowering only removes", () => {
  const at = (lvl: number) => new Set(ids.filter(i => classifyAutomation("u1", i, lvl, OK).eligible));
  assert.deepEqual([...at(30)], [...at(30)]);
  let prev = at(0);
  for (let lvl = 10; lvl <= 100; lvl += 10) {
    const cur = at(lvl);
    for (const i of prev) assert.ok(cur.has(i), `${i} dropped when raising to ${lvl}`);
    assert.ok(cur.size >= prev.size); prev = cur;
  }
  const hi = at(60), lo = at(30);
  for (const i of lo) assert.ok(hi.has(i)); // lowering 60 -> 30 only removes
});

test("0% = none eligible, 100% = every conversation that passes guardrails", () => {
  assert.equal(ids.filter(i => classifyAutomation("u1", i, 0, OK).eligible).length, 0);
  assert.equal(ids.filter(i => classifyAutomation("u1", i, 100, OK).eligible).length, ids.length);
  const share = ids.filter(i => classifyAutomation("u1", i, 50, OK).eligible).length / ids.length;
  assert.ok(share > 0.4 && share < 0.6, `share ${share}`);
});

test("guardrails override the level (takeover, unqualified, opted out, outside 24h)", () => {
  for (const g of [{ ...OK, takeover: true }, { ...OK, unqualified: true }, { ...OK, optedOut: true }, { ...OK, windowInside: false }]) {
    for (const i of ids.slice(0, 50)) assert.equal(classifyAutomation("u1", i, 100, g).eligible, false);
  }
  assert.equal(classifyAutomation("u1", "ig1", 100, { ...OK, windowInside: false }).reason, "outside_window");
});

test("level validation: integers 0-100 in steps of 10 only", () => {
  for (const ok of [0, 10, 50, 100, "30"]) assert.notEqual(validateAutomationLevel(ok), null);
  for (const bad of [-10, 5, 15, 110, 1.5, NaN, null, undefined, "", "abc", {}, [], true]) assert.equal(validateAutomationLevel(bad), null);
});

test("automation endpoints: default 0, validated save, owner scoped, admin clientId only", async () => {
  const { db, call } = setup();
  assert.equal((await call("GET /api/dm/setter/automation")).body.level, 0);
  assert.equal((await call("POST /api/dm/setter/automation", { level: 35 })).code, 400);
  assert.equal((await call("POST /api/dm/setter/automation", { level: 40 })).body.level, 40);
  assert.equal(db.levels.get("u1"), 40);
  // a normal user passing someone else's clientId still only touches their own row
  await call("POST /api/dm/setter/automation", { level: 70 }, {}, { clientId: "u2" });
  assert.equal(db.levels.get("u1"), 70); assert.equal(db.levels.has("u2"), false);
  // an admin may act on a client
  await call("POST /api/dm/setter/automation", { level: 20 }, {}, { clientId: "u2" }, { id: "admin1", role: "admin" });
  assert.equal(db.levels.get("u2"), 20); assert.equal(db.levels.has("admin1"), false);
  assert.equal((await call("GET /api/dm/setter/automation", {}, {}, {}, { id: "u3", role: "user" })).body.level, 0); // other user unaffected
});

test("inbox + suggest carry the eligibility flag; guardrails win; auto-send stays off", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const now = new Date();
  const rows = ids.slice(0, 40).map(i => ({ sender_id: i, sender_username: "n" + i, text_preview: "hi", received_at: now }));
  const { db, call } = setup({ inbox: rows });
  db.levels.set("u1", 100);
  const all = await call("GET /api/dm/setter/inbox");
  assert.equal(all.body.autoSendEnabled, false);
  assert.ok(all.body.items.every((x: any) => x.autoEligible === true));
  db.state.set("ig3", { ai_enabled: false, human_takeover_at: new Date() }); // taken over
  const after = await call("GET /api/dm/setter/inbox");
  const taken = after.body.items.find((x: any) => x.senderId === "ig3");
  assert.equal(taken.autoEligible, false); assert.equal(taken.autoReason, "takeover");
  db.levels.set("u1", 0);
  assert.ok((await call("GET /api/dm/setter/inbox")).body.items.every((x: any) => !x.autoEligible)); // 0% = none
  // suggest response also carries it
  db.levels.set("u1", 100); db.state.clear();
  const sug = await call("POST /api/dm/setter/suggest", { senderId: "ig1", conversation: [{ role: "user", content: "hi" }] });
  assert.equal(sug.body.autoEligible, true);
  db.lastDm = hoursAgo(30); // outside window beats 100%
  assert.equal((await call("POST /api/dm/setter/suggest", { senderId: "ig1", conversation: [{ role: "user", content: "hi" }] })).body.autoEligible, false);
});

test("no send function is reachable from the AI Setter server module or its client components", async () => {
  const fs = await import("node:fs"); const path = await import("node:path");
  const server = fs.readFileSync(path.resolve("server/routes/dmSetter.ts"), "utf8");
  const code = server.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  // imports: only express types, node crypto and the pg pool. No meta/send module.
  const imports = [...code.matchAll(/from\s+"([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(imports.sort(), ["../storage", "crypto", "express"]);
  assert.ok(!/sendInstagramDM|sendInstagramDMForUser|send-dm|graph\.facebook|metaGet|metaPost|axios|\bfetch\s*\(|https?:\/\//.test(code), "network/send call found");
  const mod = await import("../server/routes/dmSetter");
  assert.deepEqual(Object.keys(mod).filter(k => /send(?!er)/i.test(k)), []); // nothing send-like is exported
  assert.equal(typeof (mod as any).sendInstagramDM, "undefined");
  // client: the setter components never call the send endpoint; only the existing composer does
  const dir = path.resolve("client/src/components/dm/setter");
  for (const f of fs.readdirSync(dir)) assert.ok(!/instagram\/send-dm|sendInstagramDM/.test(fs.readFileSync(path.join(dir, f), "utf8")), `${f} references the send endpoint`);
  // the flag is advertised as off
  assert.equal((await setup().call("GET /api/dm/setter/automation")).body.autoSendEnabled, false);
});

// ── Dashboard (counted from stored rows only) ───────────────────────────────

test("lead statuses: real values map to themselves, everything else is 'other' and is listed", () => {
  const r = summarizeLeadStatuses([
    { status: "new", n: 4 }, { status: " Hot ", n: 2 }, { status: "WARM", n: 3 }, { status: "cold", n: 1 },
    { status: "converted", n: 5 }, { status: "lost", n: 2 }, { status: "unqualified", n: 3 }, { status: "", n: 1 }, { status: null, n: 1 },
  ]);
  const by = Object.fromEntries(r.segments.map(x => [x.key, x.count]));
  assert.deepEqual(by, { new: 4, hot: 2, warm: 3, cold: 1, converted: 5, lost: 2, other: 5 });
  assert.equal(r.total, 22);
  assert.deepEqual(r.other, [{ status: "unqualified", count: 3 }, { status: "(empty)", count: 2 }]);
  assert.equal(r.segments.reduce((a, x) => a + x.count, 0), r.total); // segments add up, nothing invented
});

test("suggestions: used = sent with a chosen draft; as-is vs edited from the sent text", () => {
  const drafts = [{ intent: "engage", label: "E", text: "hello there" }, { intent: "qualify", label: "Q", text: "what's your goal?" }];
  const r = summarizeSuggestions([
    { chosen_index: 0, edited_text: "hello there", sent: true, drafts },        // as drafted
    { chosen_index: 1, edited_text: "what is your goal?", sent: true, drafts }, // edited
    { chosen_index: 0, edited_text: "hello there ", sent: true, drafts },       // whitespace only = as drafted
    { chosen_index: 0, edited_text: "x", sent: false, drafts },                 // loaded but never sent
    { chosen_index: null, edited_text: null, sent: false, drafts },             // generated only
  ]);
  assert.deepEqual(r, { generated: 5, used: 3, usedAsIs: 2, usedEdited: 1 });
});

test("open conversations: 7-day boundary, taken over and lost excluded, future timestamps ignored", () => {
  const ago = (h: number) => new Date(NOW.getTime() - h * 3600_000);
  const rows = [
    { sender_id: "a", sender_username: "in", text_preview: "x", received_at: ago(7 * 24 - 1) },   // 6d23h open
    { sender_id: "b", sender_username: "out", text_preview: "x", received_at: ago(7 * 24 + 1) },  // 7d1h not open
    { sender_id: "c", sender_username: "taken", text_preview: "x", received_at: ago(2) },
    { sender_id: "d", sender_username: "gone", text_preview: "x", received_at: ago(2) },
    { sender_id: "e", sender_username: "future", text_preview: "x", received_at: new Date(NOW.getTime() + 3600_000) },
    { sender_id: "f", sender_username: "nolead", text_preview: "x", received_at: ago(1) },
  ];
  const r = summarizeConversations(rows, NOW, { takenOver: new Set(["c"]), leadStatusByHandle: new Map([["gone", "Lost"], ["in", "warm"]]), level: 100, userId: "u1" });
  assert.equal(r.openCount, 2); // a (6d23h) and f
  assert.deepEqual(r.items.filter(i => i.open).map(i => i.senderId), ["a", "f"]);
  assert.equal(r.items.find(i => i.senderId === "c")!.takenOver, true);
  assert.equal(r.items.find(i => i.senderId === "c")!.autoEligible, false); // guardrail
  assert.equal(r.items.find(i => i.senderId === "b")!.autoEligible, false); // outside 24h
});

const DASH_U1 = {
  statuses: [{ status: "new", n: 3 }, { status: "hot", n: 2 }, { status: "converted", n: 1 }, { status: "unqualified", n: 1 }],
  inbound: 41, senders: 12,
  conv: [
    { sender_id: "s1", sender_username: "alex.fit", text_preview: "How much?", received_at: hoursAgo(2) },
    { sender_id: "s2", sender_username: "mia.coach", text_preview: "Later maybe", received_at: hoursAgo(24 * 3) },
    { sender_id: "s3", sender_username: "old.one", text_preview: "hi", received_at: hoursAgo(24 * 20) },
  ],
  stateRows: [{ sender_id: "s2", ai_enabled: false, human_takeover_at: hoursAgo(1) }],
  leadRows: [{ handle: "alex.fit", status: "hot", is_opted_out: false }],
  sug: [
    { chosen_index: 0, edited_text: "Quick one first", sent: true, drafts: [{ intent: "qualify", label: "Q", text: "Quick one first" }] },
    { chosen_index: 0, edited_text: "changed", sent: true, drafts: [{ intent: "qualify", label: "Q", text: "original" }] },
    { chosen_index: null, edited_text: null, sent: false, drafts: [] },
  ],
  emailLeads: 4, bookings: 2,
};
const DASH_U2 = { statuses: [{ status: "cold", n: 9 }], inbound: 1, senders: 1, conv: [{ sender_id: "z1", sender_username: "other.user", text_preview: "secret", received_at: hoursAgo(1) }], sug: [], emailLeads: 0 };

test("dashboard: every number is counted from fixture rows and carries a 'based on' label", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { db, call } = setup({ dash: { u1: DASH_U1, u2: DASH_U2 } });
  db.levels.set("u1", 100);
  const r = (await call("GET /api/dm/setter/dashboard")).body;
  assert.deepEqual(Object.fromEntries(r.leads.segments.map((x: any) => [x.key, x.count])), { new: 3, hot: 2, warm: 0, cold: 0, converted: 1, lost: 0, other: 1 });
  assert.equal(r.leads.total, 7); assert.match(r.leads.basedOn, /DM leads/);
  assert.equal(r.conversations.openCount, 1); // s1 only: s2 taken over, s3 older than 7d
  assert.equal(r.conversations.inboundMessages, 41); assert.equal(r.conversations.sendersWithInbound, 12);
  assert.equal(r.conversations.takenOver, 1);
  assert.match(r.conversations.basedOn.inbound, /last 30 days/); assert.match(r.conversations.basedOn.open, /last 7 days/);
  assert.deepEqual(r.suggestions, { ...r.suggestions, generated: 3, used: 2, usedAsIs: 1, usedEdited: 1 });
  assert.match(r.suggestions.basedOn.used, /actually sent/);
  const alex = r.conversations.items.find((i: any) => i.senderUsername === "alex.fit");
  assert.equal(alex.leadStatus, "hot"); assert.equal(alex.window.inside, true); assert.equal(alex.autoEligible, true); assert.equal(alex.takenOver, false);
  assert.equal(r.conversations.items.find((i: any) => i.senderUsername === "mia.coach").takenOver, true);
  assert.deepEqual(r.callsBooked, { tracked: true, count: 2, reason: null, basedOn: r.callsBooked.basedOn });
  assert.match(r.callsBooked.basedOn, /email matches/);
  assert.equal(r.autoSendEnabled, false);
});

test("dashboard: empty account returns zeros/empty list and 'Not tracked yet' for calls, not a zero", async () => {
  const { call } = setup({ dash: {} });
  const r = (await call("GET /api/dm/setter/dashboard")).body;
  assert.equal(r.leads.total, 0); assert.ok(r.leads.segments.every((x: any) => x.count === 0)); assert.deepEqual(r.leads.other, []);
  assert.equal(r.conversations.openCount, 0); assert.deepEqual(r.conversations.items, []);
  assert.deepEqual([r.suggestions.generated, r.suggestions.used, r.suggestions.usedAsIs, r.suggestions.usedEdited], [0, 0, 0, 0]);
  assert.equal(r.callsBooked.tracked, false); assert.equal(r.callsBooked.count, null); assert.equal(r.callsBooked.basedOn, "Not tracked yet"); assert.ok(r.callsBooked.reason);
  // nothing invented: no rate/score/revenue style fields appear
  const keys = JSON.stringify(Object.keys(r)) + JSON.stringify(Object.keys(r.suggestions)) + JSON.stringify(Object.keys(r.conversations));
  assert.ok(!/Rate|[Ss]core|[Rr]evenue|[Rr]eplied|[Rr]esponse/.test(keys), keys);
});

test("dashboard: calls booked is 'Not tracked yet' when booking data cannot be read; 0 only when emails exist and none matched", async () => {
  const broken = setup({ dash: { u1: DASH_U1 }, failBookings: true });
  const b = (await broken.call("GET /api/dm/setter/dashboard")).body.callsBooked;
  assert.equal(b.tracked, false); assert.equal(b.count, null);
  const none = setup({ dash: { u1: { ...DASH_U1, bookings: 0 } } });
  const z = (await none.call("GET /api/dm/setter/dashboard")).body.callsBooked;
  assert.equal(z.tracked, true); assert.equal(z.count, 0);
});

test("dashboard: owner scoped (clientId ignored for users, honoured for admins) and read-only", async () => {
  const { db, call } = setup({ dash: { u1: DASH_U1, u2: DASH_U2 } });
  const mine = (await call("GET /api/dm/setter/dashboard")).body;
  assert.equal(mine.leads.total, 7);
  const sneaky = (await call("GET /api/dm/setter/dashboard", {}, {}, { clientId: "u2" })).body; // normal user asking for u2
  assert.equal(sneaky.leads.total, 7); assert.ok(!JSON.stringify(sneaky).includes("secret"));
  const admin = (await call("GET /api/dm/setter/dashboard", {}, {}, { clientId: "u2" }, { id: "admin1", role: "admin" })).body;
  assert.equal(admin.leads.total, 9); assert.equal(admin.conversations.items[0].senderUsername, "other.user");
  assert.ok(db.sqlLog.every(q => !/^\s*(INSERT|UPDATE|DELETE)/i.test(q)), "dashboard wrote to the database");
  assert.ok(db.sqlLog.filter(q => /dm_webhook_events|dm_setter_suggestions|dm_leads/.test(q)).every(q => /LIMIT|COUNT\(/i.test(q)), "unbounded query"); // every read is bounded
});
