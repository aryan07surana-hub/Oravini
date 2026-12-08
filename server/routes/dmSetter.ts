/**
 * AI Setter (stages 1 + 2) — suggestion-first DM assistant.
 *
 * HARD RULE: nothing in this module sends a DM. It only generates drafts for a human to
 * review. The single send path stays the existing manual "Send DM" composer.
 *
 * Runs on the user's own AI Brain key (dm_ai_configs, BYOK). Uses the same provider/model
 * constants as /api/dm/ai-generate. Does not touch billing, credits, auth, webhooks or env.
 *
 * Tables are created with CREATE TABLE IF NOT EXISTS (same pattern as dmOnboarding.ts).
 */
import type { Express, Request, Response } from "express";
import nodeCrypto from "crypto";
import { pool } from "../storage";

const LOG = "[dm-setter]";

export const WINDOW_MS = 24 * 60 * 60 * 1000;
export const MAX_TURNS = 12;
export const MAX_DRAFTS = 3;
export const MAX_DRAFT_CHARS = 400;
export const INTENTS = ["answer_question", "engage", "qualify", "handle_objection", "book_call", "follow_up"] as const;
export type SetterIntent = typeof INTENTS[number];
export const VERDICTS = ["correct", "incorrect", "partial"] as const;
export const CONVERSATION_GOALS = ["book_call", "close_in_dm"] as const;

// Same models as the existing AI Brain endpoints (/api/dm/ai-test, /api/dm/ai-generate).
const CLAUDE_MODEL = "claude-opus-4-8";
const GEMINI_MODEL = "gemini-1.5-flash";

export interface Draft { intent: SetterIntent; label: string; text: string }
export interface ChatTurn { role: "user" | "assistant"; content: string }

// ── Pure helpers (unit-tested) ───────────────────────────────────────────────

/** Window is "inside" only when we KNOW the last inbound DM was < 24h ago. Unknown = outside. */
export function computeWindow(lastInboundAt: Date | string | null | undefined, now: Date = new Date()): { inside: boolean; lastInboundAt: string | null } {
  if (!lastInboundAt) return { inside: false, lastInboundAt: null };
  const d = lastInboundAt instanceof Date ? lastInboundAt : new Date(lastInboundAt);
  if (isNaN(d.getTime())) return { inside: false, lastInboundAt: null };
  const age = now.getTime() - d.getTime();
  return { inside: age >= 0 && age < WINDOW_MS, lastInboundAt: d.toISOString() };
}

// ── Automation level (classification only: NOTHING here sends a DM) ─────────

export const AUTOMATION_STEP = 10;
/** Stable bucket 0-99 for a conversation. Same inputs always give the same bucket. */
export function bucketFor(userId: string, senderId: string): number {
  const h = nodeCrypto.createHash("sha256").update(`${userId}:${senderId}`).digest("hex");
  return parseInt(h.slice(0, 8), 16) % 100;
}

/** Level must be an integer 0-100 in steps of 10. Returns null when invalid. */
export function validateAutomationLevel(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 100 || n % AUTOMATION_STEP !== 0) return null;
  return n;
}

export interface AutoGuards { takeover: boolean; unqualified: boolean; optedOut: boolean; windowInside: boolean }
export type AutoReason = "eligible" | "suggestion_only" | "takeover" | "unqualified" | "opted_out" | "outside_window";

/**
 * Would this conversation be handled automatically ONCE auto-send is allowed?
 * Guardrails always win. Otherwise eligible when bucket < level, so raising the level only adds
 * conversations and lowering only removes. This is a flag for the UI; no code sends because of it.
 */
export function classifyAutomation(userId: string, senderId: string, level: number, g: AutoGuards): { eligible: boolean; reason: AutoReason } {
  if (g.takeover) return { eligible: false, reason: "takeover" };
  if (g.unqualified) return { eligible: false, reason: "unqualified" };
  if (g.optedOut) return { eligible: false, reason: "opted_out" };
  if (!g.windowInside) return { eligible: false, reason: "outside_window" };
  return bucketFor(userId, senderId) < level ? { eligible: true, reason: "eligible" } : { eligible: false, reason: "suggestion_only" };
}

// ── Dashboard summaries (pure; every number comes from rows we actually stored) ──

export const OPEN_CONVERSATION_DAYS = 7;
export const DASHBOARD_EVENT_DAYS = 30;
export const DASHBOARD_SENDER_LIMIT = 500;
export const DASHBOARD_SUGGESTION_LIMIT = 1000;
export const DASHBOARD_LIST_LIMIT = 50;
/** The statuses dm_leads actually uses (see STATUS_CONFIG in DMAutomation.tsx). Anything else is "other". */
export const LEAD_STATUS_KEYS = ["new", "hot", "warm", "cold", "converted", "lost"] as const;

export function summarizeLeadStatuses(rows: { status: string | null; n: number }[]) {
  const counts: Record<string, number> = Object.fromEntries(LEAD_STATUS_KEYS.map(k => [k, 0]));
  const other = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    const key = (r.status ?? "").trim().toLowerCase();
    const n = Number(r.n) || 0;
    total += n;
    if ((LEAD_STATUS_KEYS as readonly string[]).includes(key)) counts[key] += n;
    else other.set(key || "(empty)", (other.get(key || "(empty)") ?? 0) + n);
  }
  const otherCount = [...other.values()].reduce((a, b) => a + b, 0);
  return {
    total,
    segments: [...LEAD_STATUS_KEYS.map(k => ({ key: k as string, count: counts[k] })), { key: "other", count: otherCount }],
    other: [...other.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count).slice(0, 5),
  };
}

export function summarizeSuggestions(rows: { chosen_index: number | null; edited_text: string | null; sent: boolean; drafts: any }[]) {
  let used = 0, asIs = 0;
  for (const r of rows) {
    if (!r.sent || r.chosen_index == null) continue;
    used++;
    const draft = Array.isArray(r.drafts) ? (r.drafts[r.chosen_index] as Draft | undefined) : undefined;
    if (!isEdited(draft?.text, r.edited_text)) asIs++;
  }
  return { generated: rows.length, used, usedAsIs: asIs, usedEdited: used - asIs };
}

export interface ConvRow { sender_id: string; sender_username: string | null; text_preview: string | null; received_at: Date | string }
export function summarizeConversations(
  rows: ConvRow[], now: Date,
  ctx: { takenOver: Set<string>; leadStatusByHandle: Map<string, string>; optedOutHandles?: Set<string>; level: number; userId: string },
) {
  const openCutoff = now.getTime() - OPEN_CONVERSATION_DAYS * 86400_000;
  const handle = (u: string | null) => (u ?? "").replace(/^@/, "").toLowerCase();
  let open = 0;
  const items = rows.map(r => {
    const at = new Date(r.received_at).getTime();
    const leadStatus = ctx.leadStatusByHandle.get(handle(r.sender_username)) ?? null;
    const taken = ctx.takenOver.has(r.sender_id);
    const lost = (leadStatus ?? "").trim().toLowerCase() === "lost";
    const isOpen = at >= openCutoff && at <= now.getTime() && !taken && !lost;
    if (isOpen) open++;
    const window = computeWindow(r.received_at, now);
    const auto = classifyAutomation(ctx.userId, r.sender_id, ctx.level, {
      takeover: taken, unqualified: isUnqualified(leadStatus), optedOut: !!ctx.optedOutHandles?.has(handle(r.sender_username)), windowInside: window.inside,
    });
    return { senderId: r.sender_id, senderUsername: r.sender_username, preview: r.text_preview, window, leadStatus, takenOver: taken, open: isOpen, autoEligible: auto.eligible };
  });
  return { openCount: open, items };
}

export function isUnqualified(status: unknown): boolean {
  return typeof status === "string" && status.trim().toLowerCase() === "unqualified";
}

/** Strip code fences / prose and parse the first JSON value. Returns null on failure. */
export function extractJson(raw: string): any | null {
  if (!raw) return null;
  let s = raw.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  try { return JSON.parse(s); } catch { /* fall through */ }
  const start = Math.min(...["{", "["].map(c => { const i = s.indexOf(c); return i < 0 ? Infinity : i; }));
  const end = Math.max(s.lastIndexOf("}"), s.lastIndexOf("]"));
  if (!isFinite(start) || end <= start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch { return null; }
}

/** Validate model output into at most 3 drafts with an allowed intent and bounded length. */
export function parseDrafts(raw: string): Draft[] {
  const parsed = extractJson(raw);
  const list: any[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.drafts) ? parsed.drafts : [];
  const out: Draft[] = [];
  for (const d of list) {
    if (out.length >= MAX_DRAFTS) break;
    const intent = typeof d?.intent === "string" ? d.intent.trim().toLowerCase() : "";
    const text = typeof d?.text === "string" ? d.text.trim() : "";
    if (!(INTENTS as readonly string[]).includes(intent) || !text) continue;
    const label = (typeof d?.label === "string" && d.label.trim()) || intent.replace(/_/g, " ");
    out.push({ intent: intent as SetterIntent, label: label.slice(0, 40), text: text.slice(0, MAX_DRAFT_CHARS) });
  }
  return out;
}

export function sanitizeConversation(input: unknown): ChatTurn[] {
  if (!Array.isArray(input)) return [];
  const turns: ChatTurn[] = [];
  for (const m of input) {
    const content = typeof m?.content === "string" ? m.content.trim().slice(0, 1500) : "";
    if (!content) continue;
    turns.push({ role: m?.role === "assistant" ? "assistant" : "user", content });
  }
  return turns.slice(-MAX_TURNS);
}

export interface Playbook {
  businessIdentity: string; offer: string; priceRange: string; audience: string;
  conversationGoal: typeof CONVERSATION_GOALS[number]; personality: string;
  qualifyRules: string[]; disqualifyRules: string[]; bookingLink: string; paymentLink: string;
}

export function emptyPlaybook(): Playbook {
  return { businessIdentity: "", offer: "", priceRange: "", audience: "", conversationGoal: "book_call", personality: "", qualifyRules: [], disqualifyRules: [], bookingLink: "", paymentLink: "" };
}

const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const strList = (v: unknown) => (Array.isArray(v) ? v.map(x => str(x, 300)).filter(Boolean).slice(0, 20) : []);

export function normalizePlaybook(b: any): Playbook {
  return {
    businessIdentity: str(b?.businessIdentity), offer: str(b?.offer), priceRange: str(b?.priceRange, 200), audience: str(b?.audience),
    conversationGoal: b?.conversationGoal === "close_in_dm" ? "close_in_dm" : "book_call",
    personality: str(b?.personality), qualifyRules: strList(b?.qualifyRules), disqualifyRules: strList(b?.disqualifyRules),
    bookingLink: str(b?.bookingLink, 500), paymentLink: str(b?.paymentLink, 500),
  };
}

function rowToPlaybook(r: any): Playbook {
  if (!r) return emptyPlaybook();
  return normalizePlaybook({
    businessIdentity: r.business_identity, offer: r.offer, priceRange: r.price_range, audience: r.audience,
    conversationGoal: r.conversation_goal, personality: r.personality, qualifyRules: r.qualify_rules,
    disqualifyRules: r.disqualify_rules, bookingLink: r.booking_link, paymentLink: r.payment_link,
  });
}

export function playbookToPrompt(p: Playbook): string {
  const lines: string[] = [];
  if (p.businessIdentity) lines.push(`Business: ${p.businessIdentity}`);
  if (p.offer) lines.push(`Offer: ${p.offer}`);
  if (p.priceRange) lines.push(`Price range: ${p.priceRange}`);
  if (p.audience) lines.push(`Ideal audience: ${p.audience}`);
  lines.push(`Conversation goal: ${p.conversationGoal === "close_in_dm" ? "close the sale inside the DM" : "get the lead to book a call"}`);
  if (p.personality) lines.push(`Personality: ${p.personality}`);
  if (p.qualifyRules.length) lines.push(`Qualify when: ${p.qualifyRules.join("; ")}`);
  if (p.disqualifyRules.length) lines.push(`Disqualify when: ${p.disqualifyRules.join("; ")}`);
  if (p.bookingLink) lines.push(`Booking link (only share when the lead is ready): ${p.bookingLink}`);
  if (p.paymentLink) lines.push(`Payment link (only share when closing in DM and the lead is ready): ${p.paymentLink}`);
  return lines.join("\n");
}

interface BrainCfg { provider: string; apiKeyEncrypted: string; systemPrompt: string; voiceDescription: string; examples: { userMsg: string; aiReply: string }[] }

export function fewShotFromExamples(examples: BrainCfg["examples"]): ChatTurn[] {
  return (examples || []).filter(e => e?.userMsg && e?.aiReply).slice(0, 8).flatMap(e => [
    { role: "user" as const, content: String(e.userMsg) },
    { role: "assistant" as const, content: String(e.aiReply) },
  ]);
}

export function buildSuggestSystemPrompt(cfg: Pick<BrainCfg, "systemPrompt" | "voiceDescription">, playbook: Playbook, lead?: { name?: string; status?: string } | null): string {
  const parts = [
    cfg.systemPrompt || "You are a helpful DM setter.",
    cfg.voiceDescription ? `Voice: ${cfg.voiceDescription}` : "",
    `--- Playbook ---\n${playbookToPrompt(playbook)}`,
    lead ? `Lead info: Name=${lead.name || "Unknown"}, Status=${lead.status || "new"}.` : "",
    "--- Task ---",
    `You are drafting Instagram DM replies for a HUMAN to review and send. Write like the user's example conversations. Never mention being an AI or an assistant.`,
    `Return ONLY JSON: {"drafts":[{"intent":"<one of ${INTENTS.join("|")}>","label":"<2-3 word chip label>","text":"<the DM>"}]}`,
    `Give 2 to ${MAX_DRAFTS} drafts with different intents, each under ${MAX_DRAFT_CHARS} characters. No markdown, no extra keys, no text outside the JSON.`,
  ];
  return parts.filter(Boolean).join("\n\n");
}

export function buildPlaygroundSystemPrompt(cfg: Pick<BrainCfg, "systemPrompt" | "voiceDescription">, playbook: Playbook): string {
  return [
    cfg.systemPrompt || "You are a helpful DM setter.",
    cfg.voiceDescription ? `Voice: ${cfg.voiceDescription}` : "",
    `--- Playbook ---\n${playbookToPrompt(playbook)}`,
    `--- Task ---\nThis is a SIMULATION. The user is playing the lead; you play the setter. Reply with ONE DM under ${MAX_DRAFT_CHARS} characters, in the user's voice. Never mention being an AI. Output only the message text.`,
  ].filter(Boolean).join("\n\n");
}

/** A draft counts as "edited" when the text actually sent differs from the chosen draft. */
export function isEdited(draftText: string | undefined, editedText: string | null | undefined): boolean {
  if (editedText == null || draftText == null) return false;
  return editedText.trim() !== draftText.trim();
}

export function trainingStats(rows: { sent: boolean; edited: boolean; verdict: string | null }[]) {
  const sent = rows.filter(r => r.sent);
  const edited = sent.filter(r => r.edited).length;
  const v = { correct: 0, incorrect: 0, partial: 0 };
  for (const r of rows) if (r.verdict && r.verdict in v) (v as any)[r.verdict]++;
  return {
    total: rows.length,
    sent: sent.length,
    acceptRate: sent.length ? Math.round(((sent.length - edited) / sent.length) * 100) : null,
    editRate: sent.length ? Math.round((edited / sent.length) * 100) : null,
    verdicts: v,
  };
}

// ── AI provider (injectable so tests/previews never need a real key) ─────────

export type AiGenerate = (args: { provider: string; apiKey: string; system: string; messages: ChatTurn[]; maxTokens: number }) => Promise<string>;

const realGenerate: AiGenerate = async ({ provider, apiKey, system, messages, maxTokens }) => {
  if (provider === "claude") {
    const Anthropic = (await import("@anthropic-ai/sdk")).default;
    const client = new Anthropic({ apiKey });
    const resp = await client.messages.create({ model: CLAUDE_MODEL, max_tokens: maxTokens, system, messages });
    return resp.content[0]?.type === "text" ? resp.content[0].text : "";
  }
  if (provider === "gemini") {
    const { GoogleGenerativeAI } = await import("@google/generative-ai");
    const model = new GoogleGenerativeAI(apiKey).getGenerativeModel({ model: GEMINI_MODEL });
    const history = messages.slice(0, -1).map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
    const chat = model.startChat({ history, systemInstruction: system });
    return (await chat.sendMessage(messages[messages.length - 1].content)).response.text();
  }
  throw new Error("Unknown provider");
};

let generateImpl: AiGenerate = realGenerate;
/** Test / preview hook: replace the model call. Pass null to restore. */
export function __setAiGenerator(fn: AiGenerate | null) { generateImpl = fn || realGenerate; }

// Same key derivation as the AI Brain endpoints in routes.ts (read-only use: decrypt).
function decryptKey(stored: string): string {
  const secret = process.env.AI_KEY_ENCRYPTION_SECRET || "oravini-fallback-key-change-in-prod!!";
  const key = nodeCrypto.createHash("sha256").update(secret).digest();
  const [ivHex, tagHex, encHex] = stored.split(".");
  const d = nodeCrypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  d.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([d.update(Buffer.from(encHex, "hex")), d.final()]).toString("utf8");
}

// ── Tables ───────────────────────────────────────────────────────────────────

let tablesReady: Promise<void> | null = null;

export function ensureDmSetterTables(): Promise<void> {
  if (!tablesReady) {
    tablesReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS dm_setter_suggestions (
          id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          sender_id TEXT NOT NULL,
          sender_username TEXT,
          conversation_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          drafts JSONB NOT NULL DEFAULT '[]'::jsonb,
          chosen_index INTEGER,
          edited_text TEXT,
          sent BOOLEAN NOT NULL DEFAULT FALSE,
          verdict TEXT,
          verdict_note TEXT,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`);
      await pool.query(`CREATE INDEX IF NOT EXISTS dm_setter_suggestions_user_time_idx ON dm_setter_suggestions(user_id, created_at DESC)`);
      await pool.query(`CREATE INDEX IF NOT EXISTS dm_setter_suggestions_sender_idx ON dm_setter_suggestions(user_id, sender_id, created_at DESC)`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS dm_setter_state (
          id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          sender_id TEXT NOT NULL,
          ai_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          human_takeover_at TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`);
      await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS dm_setter_state_user_sender_idx ON dm_setter_state(user_id, sender_id)`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS dm_setter_playbooks (
          user_id VARCHAR PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          business_identity TEXT NOT NULL DEFAULT '',
          offer TEXT NOT NULL DEFAULT '',
          price_range TEXT NOT NULL DEFAULT '',
          audience TEXT NOT NULL DEFAULT '',
          conversation_goal TEXT NOT NULL DEFAULT 'book_call',
          personality TEXT NOT NULL DEFAULT '',
          qualify_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
          disqualify_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
          booking_link TEXT NOT NULL DEFAULT '',
          payment_link TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`);
      // Per-account automation level (0 = everything suggestion-only). Classification only.
      await pool.query(`ALTER TABLE dm_setter_playbooks ADD COLUMN IF NOT EXISTS automation_level INTEGER NOT NULL DEFAULT 0`);
    })().catch(e => { tablesReady = null; throw e; });
  }
  return tablesReady;
}

// ── Data helpers ─────────────────────────────────────────────────────────────

async function lastInboundAt(userId: string, senderId: string): Promise<Date | string | null> {
  const r = await pool.query(
    `SELECT MAX(received_at) AS last_at FROM dm_webhook_events WHERE user_id = $1 AND sender_id = $2 AND event_type = 'dm'`,
    [userId, senderId]);
  return r.rows[0]?.last_at ?? null;
}

async function getState(userId: string, senderId: string) {
  const r = await pool.query(`SELECT ai_enabled, human_takeover_at FROM dm_setter_state WHERE user_id = $1 AND sender_id = $2`, [userId, senderId]);
  const row = r.rows[0];
  return { aiEnabled: row ? !!row.ai_enabled : true, humanTakeoverAt: row?.human_takeover_at ? new Date(row.human_takeover_at).toISOString() : null };
}

async function findLead(clientId: string, username: string | null) {
  if (!username) return null;
  const handle = username.replace(/^@/, "").toLowerCase();
  const r = await pool.query(
    `SELECT name, status, is_opted_out FROM dm_leads WHERE client_id = $1 AND LOWER(REPLACE(COALESCE(instagram_handle,''), '@', '')) = $2 ORDER BY updated_at DESC NULLS LAST LIMIT 1`,
    [clientId, handle]);
  return r.rows[0] ? { name: r.rows[0].name as string, status: r.rows[0].status as string, optedOut: !!r.rows[0].is_opted_out } : null;
}

async function senderUsername(userId: string, senderId: string): Promise<string | null> {
  const r = await pool.query(
    `SELECT sender_username FROM dm_webhook_events WHERE user_id = $1 AND sender_id = $2 AND sender_username IS NOT NULL ORDER BY received_at DESC LIMIT 1`,
    [userId, senderId]);
  return r.rows[0]?.sender_username ?? null;
}

async function loadBrain(targetId: string): Promise<BrainCfg | null> {
  const r = await pool.query(`SELECT provider, api_key_encrypted, system_prompt, voice_description, example_conversations FROM dm_ai_configs WHERE user_id = $1 LIMIT 1`, [targetId]);
  const c = r.rows[0];
  if (!c) return null;
  return { provider: c.provider, apiKeyEncrypted: c.api_key_encrypted, systemPrompt: c.system_prompt || "", voiceDescription: c.voice_description || "", examples: Array.isArray(c.example_conversations) ? c.example_conversations : [] };
}

async function getAutomationLevel(targetId: string): Promise<number> {
  const r = await pool.query(`SELECT automation_level FROM dm_setter_playbooks WHERE user_id = $1`, [targetId]);
  return validateAutomationLevel(r.rows[0]?.automation_level) ?? 0;
}

async function loadPlaybook(targetId: string): Promise<Playbook> {
  const r = await pool.query(`SELECT * FROM dm_setter_playbooks WHERE user_id = $1`, [targetId]);
  return rowToPlaybook(r.rows[0]);
}

// ── Routes ───────────────────────────────────────────────────────────────────

type Auth = (req: Request, res: Response, next: any) => any;

/** Target account: own id, or ?clientId only for admins (existing /api/dm routes trust any clientId; we don't). */
function targetOf(req: Request): { userId: string; targetId: string } {
  const u = req.user as any;
  const clientId = (req.query?.clientId as string | undefined) || undefined;
  return { userId: u.id, targetId: clientId && u.role === "admin" ? clientId : u.id };
}

export function registerDmSetterRoutes(app: Express, requireAuth: Auth) {
  ensureDmSetterTables().catch(e => console.error(`${LOG} table setup failed:`, e?.message ?? e));
  const fail = (res: Response, e: any) => { console.error(`${LOG}`, e?.message ?? e); res.status(500).json({ message: e?.message || "Server error" }); };

  // Recent inbound senders (from webhook events only — no full thread sync exists).
  app.get("/api/dm/setter/inbox", requireAuth, async (req: Request, res: Response) => {
    try {
      await ensureDmSetterTables();
      const { targetId } = targetOf(req);
      const r = await pool.query(
        `SELECT DISTINCT ON (e.sender_id) e.sender_id, e.sender_username, e.text_preview, e.received_at
           FROM dm_webhook_events e WHERE e.user_id = $1 AND e.event_type = 'dm' AND e.sender_id IS NOT NULL
          ORDER BY e.sender_id, e.received_at DESC`, [targetId]);
      const states = await pool.query(`SELECT sender_id, ai_enabled, human_takeover_at FROM dm_setter_state WHERE user_id = $1`, [targetId]);
      const byState = new Map<string, any>(states.rows.map((s: any) => [s.sender_id, s]));
      const level = await getAutomationLevel(targetId);
      const items = await Promise.all(r.rows.map(async (row: any) => {
        const st = byState.get(row.sender_id);
        const lead = await findLead(targetId, row.sender_username);
        const window = computeWindow(row.received_at);
        const auto = classifyAutomation(targetId, row.sender_id, level, {
          takeover: !!st && (!st.ai_enabled || !!st.human_takeover_at),
          unqualified: !!lead && isUnqualified(lead.status), optedOut: !!lead?.optedOut, windowInside: window.inside,
        });
        return {
          autoEligible: auto.eligible, autoReason: auto.reason,
          senderId: row.sender_id, senderUsername: row.sender_username, preview: row.text_preview,
          window: computeWindow(row.received_at),
          aiEnabled: st ? !!st.ai_enabled : true,
          humanTakeoverAt: st?.human_takeover_at ? new Date(st.human_takeover_at).toISOString() : null,
          leadStatus: lead?.status ?? null,
        };
      }));
      items.sort((a, b) => String(b.window.lastInboundAt).localeCompare(String(a.window.lastInboundAt)));
      // autoEligible is a label only: auto-send is switched off, nothing sends because of it.
      res.json({ items: items.slice(0, 50), automationLevel: level, autoSendEnabled: false });
    } catch (e) { fail(res, e); }
  });

  // Recent inbound events for one sender (context builder). Inbound only; our own replies are not stored.
  app.get("/api/dm/setter/thread", requireAuth, async (req: Request, res: Response) => {
    try {
      const { targetId } = targetOf(req);
      const senderId = String(req.query.senderId || "");
      if (!senderId) return res.status(400).json({ message: "senderId required" });
      const r = await pool.query(
        `SELECT text_preview, received_at FROM dm_webhook_events WHERE user_id = $1 AND sender_id = $2 AND event_type = 'dm' AND text_preview IS NOT NULL ORDER BY received_at DESC LIMIT ${MAX_TURNS}`,
        [targetId, senderId]);
      const messages = r.rows.reverse().map((x: any) => ({ role: "user" as const, content: x.text_preview as string, at: new Date(x.received_at).toISOString() }));
      res.json({ messages, window: computeWindow(await lastInboundAt(targetId, senderId)), note: "Only recent inbound events are available; your own replies are not synced. Paste the full thread for better drafts." });
    } catch (e) { fail(res, e); }
  });

  app.post("/api/dm/setter/suggest", requireAuth, async (req: Request, res: Response) => {
    try {
      await ensureDmSetterTables();
      const { targetId } = targetOf(req);
      const senderId = str(req.body?.senderId, 200);
      const conversation = sanitizeConversation(req.body?.conversation);
      if (!senderId) return res.status(400).json({ message: "senderId required" });
      if (!conversation.length) return res.status(400).json({ message: "conversation required" });
      // Meta-style alternation is not required, but the last turn must be the lead's.
      if (conversation[conversation.length - 1].role !== "user") return res.status(400).json({ message: "The last message must be from the lead" });

      const username = str(req.body?.leadContext?.username, 100) || (await senderUsername(targetId, senderId));
      const [window, state, lead] = await Promise.all([
        lastInboundAt(targetId, senderId).then(v => computeWindow(v)),
        getState(targetId, senderId),
        findLead(targetId, username),
      ]);

      if (lead && isUnqualified(lead.status)) {
        return res.json({ blocked: true, reason: "unqualified", message: "This lead is marked Unqualified, so no reply is suggested.", drafts: [], suggestionId: null, window, aiEnabled: state.aiEnabled, autoEligible: false, autoReason: "unqualified" });
      }
      if (lead?.optedOut) {
        return res.json({ blocked: true, reason: "opted_out", message: "This lead opted out of messages, so no reply is suggested.", drafts: [], suggestionId: null, window, aiEnabled: state.aiEnabled, autoEligible: false, autoReason: "opted_out" });
      }
      if (!state.aiEnabled || state.humanTakeoverAt) {
        return res.json({ blocked: true, reason: "takeover", message: "AI paused - you took over", drafts: [], suggestionId: null, window, aiEnabled: false, humanTakeoverAt: state.humanTakeoverAt, autoEligible: false, autoReason: "takeover" });
      }
      const auto = classifyAutomation(targetId, senderId, await getAutomationLevel(targetId), { takeover: false, unqualified: false, optedOut: false, windowInside: window.inside });

      const brain = await loadBrain(targetId);
      if (!brain) return res.status(400).json({ message: "Set up your AI key in the AI Brain tab first." });
      const playbook = await loadPlaybook(targetId);

      let apiKey: string;
      try { apiKey = decryptKey(brain.apiKeyEncrypted); } catch { return res.status(400).json({ message: "Your saved AI key could not be read. Re-save it in the AI Brain tab." }); }

      const raw = await generateImpl({
        provider: brain.provider, apiKey, maxTokens: 700,
        system: buildSuggestSystemPrompt(brain, playbook, lead ? { name: lead.name, status: lead.status } : req.body?.leadContext),
        messages: [...fewShotFromExamples(brain.examples), ...conversation],
      });
      const drafts = parseDrafts(raw);
      if (!drafts.length) return res.status(502).json({ message: "The AI returned no usable drafts. Try again." });

      const ins = await pool.query(
        `INSERT INTO dm_setter_suggestions (user_id, sender_id, sender_username, conversation_json, drafts) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb) RETURNING id`,
        [targetId, senderId, username, JSON.stringify(conversation), JSON.stringify(drafts)]);
      res.json({ drafts, suggestionId: ins.rows[0].id, window, aiEnabled: true, autoEligible: auto.eligible, autoReason: auto.reason });
    } catch (e) { fail(res, e); }
  });

  app.post("/api/dm/setter/suggest/:id/choose", requireAuth, async (req: Request, res: Response) => {
    try {
      const { targetId } = targetOf(req);
      const { chosenIndex, editedText, sent } = req.body || {};
      const idx = chosenIndex == null ? null : Number(chosenIndex);
      if (idx !== null && (!Number.isInteger(idx) || idx < 0 || idx >= MAX_DRAFTS)) return res.status(400).json({ message: "chosenIndex out of range" });
      const r = await pool.query(
        `UPDATE dm_setter_suggestions SET chosen_index = $3, edited_text = $4, sent = $5 WHERE id = $1 AND user_id = $2 RETURNING drafts`,
        [req.params.id, targetId, idx, typeof editedText === "string" ? editedText.slice(0, 2000) : null, !!sent]);
      if (!r.rows.length) return res.status(404).json({ message: "Suggestion not found" });
      const draft = idx !== null ? (r.rows[0].drafts as Draft[])[idx] : undefined;
      res.json({ ok: true, edited: isEdited(draft?.text, typeof editedText === "string" ? editedText : null) });
    } catch (e) { fail(res, e); }
  });

  app.post("/api/dm/setter/suggest/:id/verdict", requireAuth, async (req: Request, res: Response) => {
    try {
      const { targetId } = targetOf(req);
      const { verdict, note } = req.body || {};
      if (!(VERDICTS as readonly string[]).includes(verdict)) return res.status(400).json({ message: "verdict must be correct, incorrect or partial" });
      const r = await pool.query(
        `UPDATE dm_setter_suggestions SET verdict = $3, verdict_note = $4 WHERE id = $1 AND user_id = $2 RETURNING id`,
        [req.params.id, targetId, verdict, typeof note === "string" ? note.slice(0, 1000) : null]);
      if (!r.rows.length) return res.status(404).json({ message: "Suggestion not found" });
      res.json({ ok: true });
    } catch (e) { fail(res, e); }
  });

  app.get("/api/dm/setter/training", requireAuth, async (req: Request, res: Response) => {
    try {
      await ensureDmSetterTables();
      const { targetId } = targetOf(req);
      const r = await pool.query(
        `SELECT id, sender_id, sender_username, drafts, chosen_index, edited_text, sent, verdict, verdict_note, created_at
           FROM dm_setter_suggestions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`, [targetId]);
      const items = r.rows.map((x: any) => {
        const drafts: Draft[] = Array.isArray(x.drafts) ? x.drafts : [];
        const chosen = x.chosen_index != null ? drafts[x.chosen_index] : undefined;
        return {
          id: x.id, senderId: x.sender_id, senderUsername: x.sender_username, drafts,
          chosenIndex: x.chosen_index, draftText: chosen?.text ?? null, sentText: x.edited_text, sent: !!x.sent,
          edited: isEdited(chosen?.text, x.edited_text), verdict: x.verdict, verdictNote: x.verdict_note,
          createdAt: new Date(x.created_at).toISOString(),
        };
      });
      res.json({ items, stats: trainingStats(items) });
    } catch (e) { fail(res, e); }
  });

  // Automation level: which share of conversations are CLASSIFIED auto-eligible. Classification only;
  // auto-send is off and no route here sends anything.
  app.get("/api/dm/setter/automation", requireAuth, async (req: Request, res: Response) => {
    try {
      await ensureDmSetterTables();
      res.json({ level: await getAutomationLevel(targetOf(req).targetId), step: AUTOMATION_STEP, autoSendEnabled: false });
    } catch (e) { fail(res, e); }
  });

  app.post("/api/dm/setter/automation", requireAuth, async (req: Request, res: Response) => {
    try {
      await ensureDmSetterTables();
      const level = validateAutomationLevel(req.body?.level);
      if (level === null) return res.status(400).json({ message: "level must be a whole number from 0 to 100 in steps of 10" });
      const { targetId } = targetOf(req);
      await pool.query(
        `INSERT INTO dm_setter_playbooks (user_id, automation_level, updated_at) VALUES ($1,$2,NOW())
         ON CONFLICT (user_id) DO UPDATE SET automation_level = EXCLUDED.automation_level, updated_at = NOW()`,
        [targetId, level]);
      res.json({ ok: true, level, autoSendEnabled: false });
    } catch (e) { fail(res, e); }
  });

  // Read-only summary. Every number is counted from rows Oravini stored; nothing is estimated.
  app.get("/api/dm/setter/dashboard", requireAuth, async (req: Request, res: Response) => {
    try {
      await ensureDmSetterTables();
      const { targetId } = targetOf(req);
      const now = new Date();
      const since = new Date(now.getTime() - DASHBOARD_EVENT_DAYS * 86400_000);

      const [statusRows, evCount, convRows, sugRows, level] = await Promise.all([
        pool.query(`SELECT LOWER(TRIM(status)) AS status, COUNT(*)::int AS n FROM dm_leads WHERE client_id = $1 GROUP BY 1 ORDER BY n DESC LIMIT 50`, [targetId]),
        pool.query(`SELECT COUNT(*)::int AS inbound, COUNT(DISTINCT sender_id)::int AS senders FROM dm_webhook_events WHERE user_id = $1 AND event_type = 'dm' AND received_at >= $2`, [targetId, since]),
        pool.query(
          `SELECT * FROM (SELECT DISTINCT ON (sender_id) sender_id, sender_username, text_preview, received_at
             FROM dm_webhook_events WHERE user_id = $1 AND event_type = 'dm' AND sender_id IS NOT NULL AND received_at >= $2
            ORDER BY sender_id, received_at DESC) t ORDER BY received_at DESC LIMIT ${DASHBOARD_SENDER_LIMIT}`, [targetId, since]),
        pool.query(
          `SELECT chosen_index, edited_text, sent, drafts FROM dm_setter_suggestions WHERE user_id = $1 AND created_at >= $2 ORDER BY created_at DESC LIMIT ${DASHBOARD_SUGGESTION_LIMIT}`, [targetId, since]),
        getAutomationLevel(targetId),
      ]);

      const senderIds: string[] = convRows.rows.map((r: any) => r.sender_id);
      const handles = convRows.rows.map((r: any) => String(r.sender_username ?? "").replace(/^@/, "").toLowerCase()).filter(Boolean);
      const [stateRows, leadRows] = senderIds.length
        ? await Promise.all([
            pool.query(`SELECT sender_id, ai_enabled, human_takeover_at FROM dm_setter_state WHERE user_id = $1 AND sender_id = ANY($2::text[])`, [targetId, senderIds]),
            pool.query(`SELECT LOWER(REPLACE(COALESCE(instagram_handle,''), '@', '')) AS handle, status, is_opted_out FROM dm_leads WHERE client_id = $1 AND LOWER(REPLACE(COALESCE(instagram_handle,''), '@', '')) = ANY($2::text[]) LIMIT ${DASHBOARD_SENDER_LIMIT}`, [targetId, handles]),
          ])
        : [{ rows: [] as any[] }, { rows: [] as any[] }];
      const takenOver = new Set<string>(stateRows.rows.filter((x: any) => !x.ai_enabled || x.human_takeover_at).map((x: any) => x.sender_id));
      const leadStatusByHandle = new Map<string, string>(leadRows.rows.map((x: any) => [x.handle, x.status]));
      const optedOutHandles = new Set<string>(leadRows.rows.filter((x: any) => x.is_opted_out).map((x: any) => x.handle));

      const conv = summarizeConversations(convRows.rows, now, { takenOver, leadStatusByHandle, optedOutHandles, level, userId: targetId });
      const leads = summarizeLeadStatuses(statusRows.rows);
      const sug = summarizeSuggestions(sugRows.rows);

      // Calls booked: only real data. scheduled_bookings has no DM-lead link except the client's email,
      // so we count non-cancelled bookings whose email matches a DM lead's email. No emails = not tracked.
      let callsBooked: { tracked: boolean; count: number | null; reason: string | null; basedOn: string };
      try {
        const emails = await pool.query(`SELECT COUNT(*)::int AS n FROM dm_leads WHERE client_id = $1 AND COALESCE(TRIM(email),'') <> ''`, [targetId]);
        if (!(emails.rows[0]?.n > 0)) {
          callsBooked = { tracked: false, count: null, reason: "None of your DM leads have an email saved, and Oravini can only link a booking to a DM lead by email.", basedOn: "Not tracked yet" };
        } else {
          const b = await pool.query(
            `SELECT COUNT(*)::int AS n FROM scheduled_bookings b WHERE b.user_id = $1 AND b.status <> 'cancelled' AND b.created_at >= $2
               AND LOWER(TRIM(b.client_email)) IN (SELECT LOWER(TRIM(email)) FROM dm_leads WHERE client_id = $1 AND COALESCE(TRIM(email),'') <> '' LIMIT 5000)`, [targetId, since]);
          callsBooked = { tracked: true, count: Number(b.rows[0]?.n) || 0, reason: null, basedOn: `counted from your scheduled bookings (not cancelled, last ${DASHBOARD_EVENT_DAYS} days) whose email matches a DM lead's email` };
        }
      } catch {
        callsBooked = { tracked: false, count: null, reason: "Booking data could not be read.", basedOn: "Not tracked yet" };
      }

      res.json({
        generatedAt: now.toISOString(),
        windows: { openDays: OPEN_CONVERSATION_DAYS, eventDays: DASHBOARD_EVENT_DAYS },
        automationLevel: level, autoSendEnabled: false,
        leads: { ...leads, basedOn: "counted from DM leads (dm_leads)" },
        conversations: {
          openCount: conv.openCount,
          inboundMessages: Number(evCount.rows[0]?.inbound) || 0,
          sendersWithInbound: Number(evCount.rows[0]?.senders) || 0,
          takenOver: takenOver.size,
          truncated: convRows.rows.length >= DASHBOARD_SENDER_LIMIT,
          items: conv.items.slice(0, DASHBOARD_LIST_LIMIT),
          basedOn: {
            open: `senders with an inbound DM event in the last ${OPEN_CONVERSATION_DAYS} days, not taken over, not marked lost`,
            inbound: `counted from inbound DM webhook events in the last ${DASHBOARD_EVENT_DAYS} days`,
            takenOver: `among those senders: conversations where you sent a manual reply or paused the AI (from setter states)`,
          },
        },
        suggestions: {
          ...sug, windowDays: DASHBOARD_EVENT_DAYS, truncated: sugRows.rows.length >= DASHBOARD_SUGGESTION_LIMIT,
          basedOn: { generated: `counted from setter suggestions in the last ${DASHBOARD_EVENT_DAYS} days`, used: "from setter suggestions you actually sent (recorded when you press Send)", split: "as drafted vs changed before sending, from the text you sent" },
        },
        callsBooked,
      });
    } catch (e) { fail(res, e); }
  });

  app.get("/api/dm/setter/playbook", requireAuth, async (req: Request, res: Response) => {
    try { await ensureDmSetterTables(); res.json(await loadPlaybook(targetOf(req).targetId)); } catch (e) { fail(res, e); }
  });

  app.post("/api/dm/setter/playbook", requireAuth, async (req: Request, res: Response) => {
    try {
      await ensureDmSetterTables();
      const { targetId } = targetOf(req);
      const p = normalizePlaybook(req.body);
      await pool.query(
        `INSERT INTO dm_setter_playbooks (user_id, business_identity, offer, price_range, audience, conversation_goal, personality, qualify_rules, disqualify_rules, booking_link, payment_link, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,NOW())
         ON CONFLICT (user_id) DO UPDATE SET business_identity=EXCLUDED.business_identity, offer=EXCLUDED.offer, price_range=EXCLUDED.price_range, audience=EXCLUDED.audience,
           conversation_goal=EXCLUDED.conversation_goal, personality=EXCLUDED.personality, qualify_rules=EXCLUDED.qualify_rules, disqualify_rules=EXCLUDED.disqualify_rules,
           booking_link=EXCLUDED.booking_link, payment_link=EXCLUDED.payment_link, updated_at=NOW()`,
        [targetId, p.businessIdentity, p.offer, p.priceRange, p.audience, p.conversationGoal, p.personality, JSON.stringify(p.qualifyRules), JSON.stringify(p.disqualifyRules), p.bookingLink, p.paymentLink]);
      res.json({ ok: true, playbook: p });
    } catch (e) { fail(res, e); }
  });

  // Simulation only: the user plays the lead, the AI plays the setter. Nothing is stored or sent.
  app.post("/api/dm/setter/playground", requireAuth, async (req: Request, res: Response) => {
    try {
      const { targetId } = targetOf(req);
      const messages = sanitizeConversation(req.body?.messages);
      if (!messages.length || messages[messages.length - 1].role !== "user") return res.status(400).json({ message: "Send a lead message first" });
      const brain = await loadBrain(targetId);
      if (!brain) return res.status(400).json({ message: "Set up your AI key in the AI Brain tab first." });
      let apiKey: string;
      try { apiKey = decryptKey(brain.apiKeyEncrypted); } catch { return res.status(400).json({ message: "Your saved AI key could not be read. Re-save it in the AI Brain tab." }); }
      const playbook = await loadPlaybook(targetId);
      const reply = (await generateImpl({
        provider: brain.provider, apiKey, maxTokens: 300,
        system: buildPlaygroundSystemPrompt(brain, playbook),
        messages: [...fewShotFromExamples(brain.examples), ...messages],
      })).trim().slice(0, MAX_DRAFT_CHARS);
      if (!reply) return res.status(502).json({ message: "The AI returned an empty reply. Try again." });
      res.json({ reply, simulation: true });
    } catch (e) { fail(res, e); }
  });

  app.get("/api/dm/setter/state", requireAuth, async (req: Request, res: Response) => {
    try {
      await ensureDmSetterTables();
      const senderId = String(req.query.senderId || "");
      if (!senderId) return res.status(400).json({ message: "senderId required" });
      res.json(await getState(targetOf(req).targetId, senderId));
    } catch (e) { fail(res, e); }
  });

  // aiEnabled:true re-enables (clears takeover); aiEnabled:false pauses; takeover:true is set after a manual send.
  app.post("/api/dm/setter/state", requireAuth, async (req: Request, res: Response) => {
    try {
      await ensureDmSetterTables();
      const { targetId } = targetOf(req);
      const senderId = str(req.body?.senderId, 200);
      if (!senderId) return res.status(400).json({ message: "senderId required" });
      const takeover = req.body?.takeover === true;
      const aiEnabled = takeover ? false : req.body?.aiEnabled !== false;
      await pool.query(
        `INSERT INTO dm_setter_state (user_id, sender_id, ai_enabled, human_takeover_at, updated_at)
         VALUES ($1,$2,$3, CASE WHEN $4::boolean THEN NOW() ELSE NULL END, NOW())
         ON CONFLICT (user_id, sender_id) DO UPDATE SET ai_enabled = EXCLUDED.ai_enabled,
           human_takeover_at = CASE WHEN $4::boolean THEN NOW() WHEN EXCLUDED.ai_enabled THEN NULL ELSE dm_setter_state.human_takeover_at END, updated_at = NOW()`,
        [targetId, senderId, aiEnabled, takeover]);
      res.json(await getState(targetId, senderId));
    } catch (e) { fail(res, e); }
  });
}
