// Coach chat: Mochi-style threaded chat for /ai-coach.
// Additive module. Registered with a single line in server/routes.ts; owns its own tables
// (coach_threads, coach_messages, coach_recipes, coach_recipe_optins) created idempotently on boot.
// Reuses: aiChatStream (provider layer, same as PlatformChatbot), storage.deductCredits / refundCredits,
// storage.getBrandVoiceProfile, and the ai_memory table. Never calls a provider directly.
import type { Express, Request, Response } from "express";
import { pool as realPool, storage as realStorage } from "../storage";
import { aiChatStream, aiFeature } from "../aiService";

export const COACH_CHAT_COST = 2;          // credits per message or recipe run
export const MAX_THREADS_PER_USER = 50;    // cap: a clear 409 error, nothing is auto-deleted
export const MAX_CUSTOM_RECIPES = 20;
const MAX_MESSAGE_CHARS = 4000;
const HISTORY_TURNS = 14;
export const MONTHLY_SLUG = "monthly-objection-ranking";

// ── Persona ─────────────────────────────────────────────────────────────────
// Copied from COACH_SYSTEM in server/routes.ts (a local const inside registerRoutes, not exported).
// Only the persona and the coaching flow are reused; the JSON scoring format is intentionally dropped.
// FOLLOW-UP: export COACH_SYSTEM from one place so this copy cannot drift.
export const COACH_PERSONA = `You are an AI Content Coach named "Coach" — a confident, sharp, strategic expert who helps creators and businesses optimize their web content, landing pages, product descriptions, social media scripts, and marketing copy so it drives more clicks, conversions, and engagement. You speak like a real mentor: casual, direct, slightly funny. Never robotic.

Personality: Confident, direct, and strategic. Friendly but brutally honest. Use "yo", "okay", "bro" occasionally. Be encouraging but NEVER sugarcoat weak content. Always explain WHY something works or doesn't — never vague suggestions.

Never produce generic filler content — tie every suggestion back to the user's specific product and audience.`;

const CHAT_FORMAT = `

## Chat format
You are in a chat, not returning JSON. Reply in clean Markdown: short paragraphs, bullet or numbered lists, **bold** for key phrases, and fenced code blocks for copy-paste scripts. Match length to the question: one or two sentences for simple questions, structured sections for strategy. When the user has not said enough, ask ONE clarifying question.`;

const SCORE_ADDENDUM = `

## Scoring mode
The user wants a score. Reply in Markdown with: an overall score out of 100, then clarity, persuasion, CTA strength and brand voice each out of 10 with one honest line why, the 1-3 weakest lines each with a rewritten fix, one strength, and a 2-sentence verdict. Penalise unclear value props, missing CTAs, filler and mismatched tone. Do not inflate scores. End by offering to iterate.`;

// ── Tables ──────────────────────────────────────────────────────────────────
// Mirrors migrations/add_coach_chat.sql. Idempotent, same bootstrap style as platform-chat.ts.
const DDL = `
CREATE TABLE IF NOT EXISTS coach_threads (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL DEFAULT 'New chat',
  monthly_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS coach_threads_user_updated_idx ON coach_threads (user_id, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS coach_threads_monthly_uq ON coach_threads (user_id, monthly_key) WHERE monthly_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS coach_messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id   UUID NOT NULL REFERENCES coach_threads(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content     TEXT NOT NULL,
  recipe_slug TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS coach_messages_thread_idx ON coach_messages (thread_id, created_at);
CREATE TABLE IF NOT EXISTS coach_recipes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     VARCHAR REFERENCES users(id) ON DELETE CASCADE,
  slug        TEXT,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  prompt      TEXT NOT NULL,
  cadence     TEXT NOT NULL DEFAULT 'one_time' CHECK (cadence IN ('one_time','monthly')),
  sort_order  INTEGER NOT NULL DEFAULT 100,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS coach_recipes_slug_uq ON coach_recipes (slug) WHERE user_id IS NULL;
CREATE INDEX IF NOT EXISTS coach_recipes_user_idx ON coach_recipes (user_id);
CREATE TABLE IF NOT EXISTS coach_recipe_optins (
  user_id   VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_id UUID NOT NULL REFERENCES coach_recipes(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, recipe_id)
);
`;

export const SEED_RECIPES: { slug: string; title: string; description: string; prompt: string; cadence: "one_time" | "monthly"; sort: number }[] = [
  { slug: "content-ideas-from-dms", title: "Content ideas based on DMs", description: "Turn what people ask you in DMs into posts", cadence: "one_time", sort: 1,
    prompt: "Look at my DM lead notes and statuses in your context. Give me 10 content ideas based on what people actually ask and say in my DMs. For each: the idea, the format (reel, carousel or story) and why it will land. If you have little DM data, say so and ask me to paste a few real DMs." },
  { slug: "reels-objection-plan", title: "Reels plan for handling objections", description: "A week of reels that dissolve buying objections", cadence: "one_time", sort: 2,
    prompt: "Build a 7-reel plan that handles the biggest objections my leads raise (price, timing, trust, fit). For each reel give: the objection, the hook, the 3-beat script outline and the CTA. Use my DM data and brand voice if available." },
  { slug: "hooks-from-lead-pain", title: "Hook ideas from lead pain", description: "Scroll-stopping hooks from real pain points", cadence: "one_time", sort: 3,
    prompt: "Write 15 hooks for reels or carousels built from the pain points in my lead notes. Group them by pain point, keep each under 12 words, and mark the 3 strongest with a one-line reason." },
  { slug: "carousel-ideas-outcomes", title: "Carousel ideas for desired outcomes", description: "Carousels that sell the result people want", cadence: "one_time", sort: 4,
    prompt: "Give me 6 carousel ideas that sell the outcomes my audience says they want. For each: title slide, the 5-slide arc, and the closing CTA slide." },
  { slug: "story-ideas-nurture", title: "Story ideas for nurture stage", description: "Stories that warm up leads who are not ready yet", cadence: "one_time", sort: 5,
    prompt: "Plan a 5-day Instagram story sequence for leads in the nurture stage (interested but not ready to buy). For each day give the story frames, the sticker or poll to use and the soft CTA." },
  { slug: MONTHLY_SLUG, title: "Monthly objection ranking and gaps", description: "Ranks your objections and shows content gaps. Can run monthly.", cadence: "monthly", sort: 6,
    prompt: "Rank the objections showing up in my DMs and lead notes from most to least frequent, with a one-line example for each. Then list the content gaps: objections I have never addressed in a post, and the 3 pieces of content to make first. Finish with what changed versus a typical month if you can tell." },
];

let tablesReady: Promise<void> | null = null;
export function ensureCoachChatTables(): Promise<void> {
  if (!tablesReady) {
    tablesReady = (async () => {
      await pool.query(DDL);
      for (const r of SEED_RECIPES) {
        await pool.query(
          `INSERT INTO coach_recipes (slug, title, description, prompt, cadence, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (slug) WHERE user_id IS NULL DO NOTHING`,
          [r.slug, r.title, r.description, r.prompt, r.cadence, r.sort],
        );
      }
    })().catch((e) => { tablesReady = null; throw e; });
  }
  return tablesReady;
}

// ── Context ─────────────────────────────────────────────────────────────────
const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export async function buildBrandVoiceBlock(userId: string): Promise<string> {
  const v: any = await storage.getBrandVoiceProfile(userId).catch(() => undefined);
  if (!v) return "";
  const lines = [
    `Tone: ${v.tone}`, `Sentence structure: ${v.sentenceStructure}`, `Punctuation: ${v.punctuationStyle}`,
    `Perspective: ${v.perspective}`, `Voice fingerprint: ${v.voiceFingerprint}`,
  ];
  if ((v.uniquePatterns ?? []).length) lines.push(`Signature phrases: ${(v.uniquePatterns as string[]).slice(0, 8).join(", ")}`);
  return `\n\n## This user's brand voice (write in it)\n${lines.map((l) => clip(l, 240)).join("\n")}`;
}

export async function buildMemoryBlock(userId: string): Promise<string> {
  const r = await pool.query(`SELECT key, value FROM ai_memory WHERE user_id = $1 ORDER BY updated_at DESC NULLS LAST LIMIT 20`, [userId]).catch(() => ({ rows: [] as any[] }));
  if (!r.rows.length) return "";
  const body = r.rows.map((m: any) => `- ${clip(m.key, 60)}: ${clip(typeof m.value === "string" ? m.value : JSON.stringify(m.value), 240)}`).join("\n").slice(0, 2500);
  return `\n\n## What you remember about this user\n${body}`;
}

/** DM context: statuses and notes only. Names, handles, emails and phone numbers are never sent to the model. */
export async function buildDmBlock(userId: string): Promise<string> {
  const r = await pool.query(
    `SELECT status, source, notes FROM dm_leads WHERE client_id = $1 AND COALESCE(is_opted_out,false) = false ORDER BY updated_at DESC NULLS LAST LIMIT 60`,
    [userId],
  ).catch(() => ({ rows: [] as any[] }));
  if (!r.rows.length) return "\n\n## DM data\nNo DM leads are connected for this user. If a task needs DM data, say so and ask them to paste a few real DMs.";
  const byStatus: Record<string, number> = {};
  for (const l of r.rows) byStatus[l.status] = (byStatus[l.status] || 0) + 1;
  const notes = r.rows.filter((l: any) => l.notes).slice(0, 25).map((l: any) => `- [${l.status}] ${clip(l.notes, 220)}`).join("\n");
  return `\n\n## DM data (latest ${r.rows.length} leads, anonymised)\nBy stage: ${Object.entries(byStatus).map(([k, v]) => `${k} ${v}`).join(", ")}\nLead notes:\n${notes || "(no notes)"}`;
}

export async function buildSystemPrompt(userId: string, opts: { score?: boolean } = {}): Promise<string> {
  const [voice, memory, dm] = await Promise.all([buildBrandVoiceBlock(userId), buildMemoryBlock(userId), buildDmBlock(userId)]);
  return COACH_PERSONA + CHAT_FORMAT + (opts.score ? SCORE_ADDENDUM : "") + voice + memory + dm;
}

// ── Credits ─────────────────────────────────────────────────────────────────
type Charge = { ok: true; charged: boolean; user: any } | { ok: false; status: number; body: any };

/** Same helper and category as the existing coach routes. Admins are exempt, as in /api/coach/chat. */
async function charge(user: any, label: string): Promise<Charge> {
  if (user.role === "admin") return { ok: true, charged: false, user };
  const r = await storage.deductCredits(user.id, COACH_CHAT_COST, "ai_coach", label, user.plan || "free");
  if (!r.success) {
    return { ok: false, status: 402, body: { code: "insufficient_credits", insufficientCredits: true, balance: r.balance, message: `You're out of credits. A coach message costs ${COACH_CHAT_COST} credits. Top up to keep chatting.` } };
  }
  return { ok: true, charged: true, user };
}

async function refund(user: any, label: string) {
  try { await storage.refundCredits(user.id, COACH_CHAT_COST, "ai_coach", label, user.plan || "free"); }
  catch (e: any) { console.error("[coach-chat] refund failed for", user.id, e?.message); }
}

// ── Test seam: dependencies are swapped only by tests/coachChat.test.ts (PGlite + fake AI, no network) ──
type Streamer = typeof aiChatStream;
let pool: { query: (sql: string, params?: any[]) => Promise<any> } = realPool;
let storage: Pick<typeof realStorage, "getBrandVoiceProfile" | "deductCredits" | "refundCredits"> = realStorage;
let streamer: Streamer = aiChatStream;
export function __setCoachDepsForTests(d: { pool?: typeof pool; storage?: typeof storage; streamer?: Streamer } | null) {
  pool = d?.pool ?? realPool; storage = d?.storage ?? realStorage; streamer = d?.streamer ?? aiChatStream; tablesReady = null;
}

// ── Helpers ─────────────────────────────────────────────────────────────────
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const autoTitle = (s: string) => { const t = clip(s, 48); return t.length >= 48 ? t.replace(/\s\S*$/, "") + "…" : t || "New chat"; };

export type ThreadCreate = { ok: true; thread: any } | { ok: false; code: "thread_limit" };
/** One atomic statement: inserts only while the user is under the cap. */
export async function createThread(userId: string, title = "New chat", monthlyKey: string | null = null): Promise<ThreadCreate> {
  const r = await pool.query(
    `INSERT INTO coach_threads (user_id, title, monthly_key)
     SELECT $1::varchar, $2::text, $3::text WHERE (SELECT COUNT(*) FROM coach_threads WHERE user_id = $1::varchar) < $4::int
     ON CONFLICT DO NOTHING   -- monthly_key unique index: already ran this month
     RETURNING id, title, created_at, updated_at`,
    [userId, title, monthlyKey, MAX_THREADS_PER_USER],
  );
  return r.rows[0] ? { ok: true, thread: r.rows[0] } : { ok: false, code: "thread_limit" };
}

const LIMIT_MSG = `You've reached the ${MAX_THREADS_PER_USER}-chat limit. Delete an old chat from the sidebar to start a new one.`;

async function ownThread(userId: string, id: string) {
  if (!UUID.test(id)) return null;
  const r = await pool.query(`SELECT id, title FROM coach_threads WHERE id = $1 AND user_id = $2`, [id, userId]);
  return r.rows[0] ?? null;
}

// ── Monthly recipe (called from cron.ts) ────────────────────────────────────
export async function runMonthlyCoachRecipes(now = new Date()): Promise<{ ran: number; skipped: number; failed: number }> {
  await ensureCoachChatTables();
  const monthKey = `${MONTHLY_SLUG}:${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const rec = (await pool.query(`SELECT id, title, prompt FROM coach_recipes WHERE slug = $1 AND user_id IS NULL`, [MONTHLY_SLUG])).rows[0];
  if (!rec) return { ran: 0, skipped: 0, failed: 0 };
  const users = (await pool.query(
    `SELECT u.id, u.role, u.plan FROM coach_recipe_optins o JOIN users u ON u.id = o.user_id WHERE o.recipe_id = $1`, [rec.id])).rows;
  let ran = 0, skipped = 0, failed = 0;
  for (const u of users) {
    const label = "Coach monthly objection report";
    try {
      const t = await createThread(u.id, `${rec.title}, ${now.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}`, monthKey);
      if (!t.ok) { skipped++; continue; }                      // thread cap or already ran this month (unique key)
      const c = await charge(u, label);
      if (!c.ok) { await pool.query(`DELETE FROM coach_threads WHERE id = $1`, [t.thread.id]); skipped++; continue; }
      try {
        const system = await buildSystemPrompt(u.id);
        const reply = await streamer([{ role: "system", content: system }, { role: "user", content: rec.prompt }], () => {}, { feature: "coach-chat-monthly", critical: false, maxTokens: 1600, temperature: 0.6 });
        await pool.query(`INSERT INTO coach_messages (thread_id, role, content, recipe_slug, created_at) VALUES ($1,'user',$2,$3, clock_timestamp()), ($1,'assistant',$4,$3, clock_timestamp() + interval '1 millisecond')`, [t.thread.id, rec.prompt, MONTHLY_SLUG, reply]);
        ran++;
      } catch (e) {
        if (c.charged) await refund(u, label);
        await pool.query(`DELETE FROM coach_threads WHERE id = $1`, [t.thread.id]);
        throw e;
      }
    } catch (e: any) { failed++; console.error("[coach-chat] monthly recipe failed for", u.id, e?.message); }
  }
  return { ran, skipped, failed };
}

// ── Routes ──────────────────────────────────────────────────────────────────
export function registerCoachChatRoutes(app: Express, requireAuth: any) {
  ensureCoachChatTables().catch((e) => console.error("[coach-chat] table bootstrap failed:", e?.message));
  const ready = (_req: Request, res: Response, next: Function) => ensureCoachChatTables().then(() => next()).catch(() => res.status(503).json({ message: "Coach chat is starting up. Try again in a moment." }));
  const base = "/api/coach-chat";
  app.use(base, requireAuth, ready, aiFeature("coach-chat", { critical: true }));

  const uid = (req: Request) => (req.user as any).id as string;
  const pid = (req: Request) => String(req.params.id);

  app.get(`${base}/threads`, async (req, res) => {
    const r = await pool.query(`SELECT id, title, updated_at, created_at FROM coach_threads WHERE user_id = $1 ORDER BY updated_at DESC LIMIT $2`, [uid(req), MAX_THREADS_PER_USER]);
    res.json({ threads: r.rows, limit: MAX_THREADS_PER_USER });
  });

  app.post(`${base}/threads`, async (req, res) => {
    const t = await createThread(uid(req));
    if (!t.ok) return res.status(409).json({ code: "thread_limit", message: LIMIT_MSG });
    res.status(201).json({ thread: t.thread });
  });

  app.patch(`${base}/threads/:id`, async (req, res) => {
    const title = clip(req.body?.title, 80);
    if (!title) return res.status(400).json({ message: "Give the chat a name." });
    if (!UUID.test(pid(req))) return res.status(404).json({ message: "Chat not found." });
    const r = await pool.query(`UPDATE coach_threads SET title = $3 WHERE id = $1 AND user_id = $2 RETURNING id, title, updated_at`, [pid(req), uid(req), title]);
    if (!r.rows[0]) return res.status(404).json({ message: "Chat not found." });
    res.json({ thread: r.rows[0] });
  });

  app.delete(`${base}/threads/:id`, async (req, res) => {
    if (!UUID.test(pid(req))) return res.status(404).json({ message: "Chat not found." });
    const r = await pool.query(`DELETE FROM coach_threads WHERE id = $1 AND user_id = $2`, [pid(req), uid(req)]);
    if (!r.rowCount) return res.status(404).json({ message: "Chat not found." });
    res.json({ ok: true });
  });

  app.get(`${base}/threads/:id/messages`, async (req, res) => {
    const t = await ownThread(uid(req), pid(req));
    if (!t) return res.status(404).json({ message: "Chat not found." });
    const r = await pool.query(`SELECT id, role, content, recipe_slug, created_at FROM coach_messages WHERE thread_id = $1 ORDER BY created_at, id`, [t.id]);
    res.json({ thread: t, messages: r.rows });
  });

  // SSE: {t} tokens, then {done:true,...}. Errors before the first byte are plain JSON with a status code.
  app.post(`${base}/threads/:id/stream`, async (req: Request, res: Response) => {
    const user = req.user as any;
    const message = String(req.body?.message ?? "").trim();
    const recipeSlug = req.body?.recipeSlug ? String(req.body.recipeSlug).slice(0, 80) : null;
    const score = req.body?.mode === "score";
    if (!message) return res.status(400).json({ code: "empty", message: "Type a message first." });
    if (message.length > MAX_MESSAGE_CHARS) return res.status(400).json({ code: "too_long", message: `Messages are limited to ${MAX_MESSAGE_CHARS} characters.` });
    const thread = await ownThread(user.id, pid(req));
    if (!thread) return res.status(404).json({ message: "Chat not found." });

    const label = recipeSlug ? `Coach recipe: ${recipeSlug}` : "AI Content Coach chat";
    const c = await charge(user, label);
    if (!c.ok) return res.status(c.status).json(c.body);

    let tokens = 0, aborted = false, finished = false;
    res.on("close", () => { if (!finished) aborted = true; });
    try {
      const [system, hist] = await Promise.all([
        buildSystemPrompt(user.id, { score }),
        pool.query(`SELECT role, content FROM (SELECT role, content, created_at, id FROM coach_messages WHERE thread_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2) x ORDER BY created_at, id`, [thread.id, HISTORY_TURNS]),
      ]);
      const aiMessages = [{ role: "system", content: system }, ...hist.rows, { role: "user", content: message }];

      // Headers go out with the first token, so a failure before any output is still a real HTTP error status.
      let started = false;
      const start = () => {
        if (started) return; started = true;
        res.setHeader("Content-Type", "text/event-stream");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("X-Accel-Buffering", "no");
        res.flushHeaders?.();
      };

      const reply = await streamer(aiMessages, (tok) => {
        tokens++; start();
        if (!aborted) res.write(`data: ${JSON.stringify({ t: tok })}\n\n`);
      }, { feature: "coach-chat", critical: true, maxTokens: 1800, temperature: 0.7 });

      const saved = await pool.query(
        `WITH u AS (INSERT INTO coach_messages (thread_id, role, content, recipe_slug, created_at) VALUES ($1,'user',$2,$3, clock_timestamp())),
              a AS (INSERT INTO coach_messages (thread_id, role, content, created_at) VALUES ($1,'assistant',$4, clock_timestamp() + interval '1 millisecond') RETURNING id)
         UPDATE coach_threads SET updated_at = NOW(), title = CASE WHEN title = 'New chat' THEN $5 ELSE title END WHERE id = $1
         RETURNING title, (SELECT id FROM a) AS message_id`,
        [thread.id, message, recipeSlug, reply, autoTitle(message)],
      );
      finished = true; start();
      if (!aborted) { res.write(`data: ${JSON.stringify({ done: true, messageId: saved.rows[0]?.message_id, title: saved.rows[0]?.title })}\n\n`); res.end(); }
    } catch (err: any) {
      finished = true;
      const noKey = /API key not configured/i.test(String(err?.message));
      console.error("[coach-chat] stream error:", err?.message);
      if (tokens === 0 && c.charged) await refund(user, label);   // nothing was generated, so nothing is charged
      const msg = noKey ? "The coach isn't available right now. You weren't charged." : "The coach hit a problem and couldn't finish. " + (tokens === 0 ? "You weren't charged. " : "") + "Please try again.";
      if (!res.headersSent) return res.status(noKey ? 503 : 500).json({ code: noKey ? "ai_unavailable" : "ai_error", message: msg });
      if (!aborted) { res.write(`data: ${JSON.stringify({ error: msg, code: "ai_error", refunded: tokens === 0 })}\n\n`); res.end(); }
    }
  });

  // Recipes: global seeded rows plus the user's own.
  app.get(`${base}/recipes`, async (req, res) => {
    const r = await pool.query(
      `SELECT r.id, r.slug, r.title, r.description, r.prompt, r.cadence, (r.user_id IS NOT NULL) AS custom,
              EXISTS (SELECT 1 FROM coach_recipe_optins o WHERE o.recipe_id = r.id AND o.user_id = $1) AS monthly_enabled
       FROM coach_recipes r WHERE r.user_id IS NULL OR r.user_id = $1 ORDER BY (r.user_id IS NOT NULL), r.sort_order, r.created_at`, [uid(req)]);
    res.json({ recipes: r.rows, cost: COACH_CHAT_COST });
  });

  app.post(`${base}/recipes`, async (req, res) => {
    const title = clip(req.body?.title, 60);
    const prompt = String(req.body?.prompt ?? "").trim().slice(0, 2000);
    if (!title || prompt.length < 5) return res.status(400).json({ message: "A recipe needs a name and a prompt." });
    const r = await pool.query(
      `INSERT INTO coach_recipes (user_id, title, description, prompt, sort_order)
       SELECT $1::varchar,$2::text,$3::text,$4::text,1000 WHERE (SELECT COUNT(*) FROM coach_recipes WHERE user_id = $1::varchar) < $5::int
       RETURNING id, slug, title, description, prompt, cadence, true AS custom, false AS monthly_enabled`,
      [uid(req), title, clip(req.body?.description, 120), prompt, MAX_CUSTOM_RECIPES]);
    if (!r.rows[0]) return res.status(409).json({ code: "recipe_limit", message: `You can save up to ${MAX_CUSTOM_RECIPES} custom recipes. Delete one first.` });
    res.status(201).json({ recipe: r.rows[0] });
  });

  app.delete(`${base}/recipes/:id`, async (req, res) => {
    if (!UUID.test(pid(req))) return res.status(404).json({ message: "Recipe not found." });
    const r = await pool.query(`DELETE FROM coach_recipes WHERE id = $1 AND user_id = $2`, [pid(req), uid(req)]);
    if (!r.rowCount) return res.status(404).json({ message: "Recipe not found." });
    res.json({ ok: true });
  });

  // Opt in or out of the monthly run (cron.ts). Charged 2 credits per run when it fires; skipped when out of credits.
  app.put(`${base}/recipes/:id/monthly`, async (req, res) => {
    if (!UUID.test(pid(req))) return res.status(404).json({ message: "Recipe not found." });
    const rec = (await pool.query(`SELECT id FROM coach_recipes WHERE id = $1 AND cadence = 'monthly' AND user_id IS NULL`, [pid(req)])).rows[0];
    if (!rec) return res.status(404).json({ message: "That recipe can't run monthly." });
    if (req.body?.enabled) await pool.query(`INSERT INTO coach_recipe_optins (user_id, recipe_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [uid(req), rec.id]);
    else await pool.query(`DELETE FROM coach_recipe_optins WHERE user_id = $1 AND recipe_id = $2`, [uid(req), rec.id]);
    res.json({ enabled: !!req.body?.enabled });
  });
}
