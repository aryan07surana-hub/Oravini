/**
 * Boards canvas: free canvas of cards + connector lines + an AI copilot that reads the whole board.
 *
 * Tables are created with CREATE TABLE IF NOT EXISTS (nothing altered or dropped, no shared/schema.ts change):
 *   boards, board_items, board_links, board_chat
 *
 * Rules: every route requires auth and is scoped to req.user.id (no admin override, userId is never read from the
 * body; someone else's board/item is a 404). No server-side URL fetching. The copilot is free
 * (BOARDS_COPILOT_CREDITS = 0): no credit deduction code runs and no credits dialog can be triggered.
 */
import type { Express, Request, Response } from "express";
import {
  MAX_BOARDS_PER_USER, MAX_ITEMS_PER_BOARD, MAX_LINKS_PER_BOARD, MAX_MESSAGE_CHARS, MAX_CHAT_HISTORY_TURNS,
  MAX_COPILOT_CARDS, MAX_CONTENT_CHARS, MAX_TITLE_CHARS, BOARDS_COPILOT_CREDITS, BOARDS_COPILOT_DAILY_LIMIT,
  validateBoardInput, validateItemInput, buildCopilotPrompt, createDailyCap, Z_MAX,
  boardReadiness, isReadableSource, GUIDED_FORMATS, GUIDED_NEEDS_SOURCE_MESSAGE, type GuidedFormat,
  type BoardItem, type ItemInput, type CopilotCard, type ChatTurn, type BrandVoiceLike,
} from "../../shared/boards";

const LOG = "[boards]";

// ── Store (Postgres) ─────────────────────────────────────────────────────────
type Q = (sql: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }>;

export function createBoardsStore(query: Q) {
  const ITEM_COLS = "id, board_id, kind, x, y, w, h, z, title, url, content, color, created_at, updated_at";
  return {
    async ensureTables() {
      await query(`CREATE TABLE IF NOT EXISTS boards (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        audience TEXT NOT NULL DEFAULT '',
        offer TEXT NOT NULL DEFAULT '',
        voice_notes TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await query(`CREATE INDEX IF NOT EXISTS boards_user_idx ON boards(user_id)`);
      await query(`CREATE TABLE IF NOT EXISTS board_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        x REAL NOT NULL DEFAULT 0, y REAL NOT NULL DEFAULT 0,
        w REAL NOT NULL DEFAULT 240, h REAL NOT NULL DEFAULT 180,
        z INTEGER NOT NULL DEFAULT 0,
        title TEXT NOT NULL DEFAULT '',
        url TEXT,
        content TEXT NOT NULL DEFAULT '',
        color TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await query(`CREATE INDEX IF NOT EXISTS board_items_user_idx ON board_items(user_id)`);
      await query(`CREATE INDEX IF NOT EXISTS board_items_board_idx ON board_items(board_id)`);
      await query(`CREATE TABLE IF NOT EXISTS board_links (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        from_item UUID NOT NULL REFERENCES board_items(id) ON DELETE CASCADE,
        to_item UUID NOT NULL REFERENCES board_items(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await query(`CREATE INDEX IF NOT EXISTS board_links_user_idx ON board_links(user_id)`);
      await query(`CREATE INDEX IF NOT EXISTS board_links_board_idx ON board_links(board_id)`);
      await query(`CREATE TABLE IF NOT EXISTS board_chat (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await query(`CREATE INDEX IF NOT EXISTS board_chat_user_idx ON board_chat(user_id)`);
      await query(`CREATE INDEX IF NOT EXISTS board_chat_board_idx ON board_chat(board_id, created_at)`);
    },
    async listBoards(uid: string) {
      return (await query(
        `SELECT b.id, b.title, b.audience, b.offer, b.voice_notes, b.created_at, b.updated_at,
                (SELECT COUNT(*)::int FROM board_items i WHERE i.board_id = b.id) AS item_count,
                (SELECT COALESCE(json_agg(k), '[]'::json) FROM (SELECT i.kind FROM board_items i WHERE i.board_id = b.id ORDER BY i.updated_at DESC LIMIT 6) k) AS preview
           FROM boards b WHERE b.user_id = $1 ORDER BY b.updated_at DESC`, [uid])).rows;
    },
    async countBoards(uid: string) { return (await query(`SELECT COUNT(*)::int AS n FROM boards WHERE user_id = $1`, [uid])).rows[0].n as number; },
    async createBoard(uid: string, title: string) {
      return (await query(`INSERT INTO boards (user_id, title) VALUES ($1, $2) RETURNING id, title, audience, offer, voice_notes, created_at, updated_at`, [uid, title])).rows[0];
    },
    async getBoard(uid: string, id: string) {
      return (await query(`SELECT id, title, audience, offer, voice_notes, created_at, updated_at FROM boards WHERE id = $1 AND user_id = $2`, [id, uid])).rows[0] ?? null;
    },
    async updateBoard(uid: string, id: string, p: Record<string, string>) {
      const keys = Object.keys(p);
      const sets = keys.map((k, i) => `${k} = $${i + 3}`).join(", ");
      return (await query(
        `UPDATE boards SET ${sets}, updated_at = NOW() WHERE id = $1 AND user_id = $2 RETURNING id, title, audience, offer, voice_notes, created_at, updated_at`,
        [id, uid, ...keys.map((k) => p[k])])).rows[0] ?? null;
    },
    async deleteBoard(uid: string, id: string) {
      return ((await query(`DELETE FROM boards WHERE id = $1 AND user_id = $2`, [id, uid])).rowCount ?? 0) > 0;
    },
    async touchBoard(uid: string, id: string) { await query(`UPDATE boards SET updated_at = NOW() WHERE id = $1 AND user_id = $2`, [id, uid]); },
    async listItems(uid: string, boardId: string): Promise<BoardItem[]> {
      return (await query(`SELECT ${ITEM_COLS} FROM board_items WHERE board_id = $1 AND user_id = $2 ORDER BY z ASC, created_at ASC`, [boardId, uid])).rows;
    },
    async countItems(boardId: string) { return (await query(`SELECT COUNT(*)::int AS n FROM board_items WHERE board_id = $1`, [boardId])).rows[0].n as number; },
    async maxZ(boardId: string) { return (await query(`SELECT COALESCE(MAX(z), 0)::int AS z FROM board_items WHERE board_id = $1`, [boardId])).rows[0].z as number; },
    async createItem(uid: string, boardId: string, v: Required<ItemInput>): Promise<BoardItem> {
      return (await query(
        `INSERT INTO board_items (board_id, user_id, kind, x, y, w, h, z, title, url, content, color)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING ${ITEM_COLS}`,
        [boardId, uid, v.kind, v.x, v.y, v.w, v.h, v.z, v.title, v.url, v.content, v.color])).rows[0];
    },
    async updateItem(uid: string, boardId: string, itemId: string, p: Record<string, any>): Promise<BoardItem | null> {
      const keys = Object.keys(p);
      const sets = keys.map((k, i) => `${k} = $${i + 4}`).join(", ");
      return (await query(
        `UPDATE board_items SET ${sets}, updated_at = NOW() WHERE id = $1 AND board_id = $2 AND user_id = $3 RETURNING ${ITEM_COLS}`,
        [itemId, boardId, uid, ...keys.map((k) => p[k])])).rows[0] ?? null;
    },
    async deleteItem(uid: string, boardId: string, itemId: string) {
      return ((await query(`DELETE FROM board_items WHERE id = $1 AND board_id = $2 AND user_id = $3`, [itemId, boardId, uid])).rowCount ?? 0) > 0;
    },
    async listLinks(uid: string, boardId: string) {
      return (await query(`SELECT id, from_item, to_item FROM board_links WHERE board_id = $1 AND user_id = $2 ORDER BY created_at`, [boardId, uid])).rows as { id: string; from_item: string; to_item: string }[];
    },
    async countLinks(boardId: string) { return (await query(`SELECT COUNT(*)::int AS n FROM board_links WHERE board_id = $1`, [boardId])).rows[0].n as number; },
    async createLink(uid: string, boardId: string, from: string, to: string) {
      return (await query(`INSERT INTO board_links (board_id, user_id, from_item, to_item) VALUES ($1,$2,$3,$4) RETURNING id, from_item, to_item`, [boardId, uid, from, to])).rows[0];
    },
    async deleteLink(uid: string, boardId: string, linkId: string) {
      return ((await query(`DELETE FROM board_links WHERE id = $1 AND board_id = $2 AND user_id = $3`, [linkId, boardId, uid])).rowCount ?? 0) > 0;
    },
    async listChat(uid: string, boardId: string, limit: number): Promise<{ id: string; role: string; content: string; created_at: string }[]> {
      const rows = (await query(
        `SELECT id, role, content, created_at FROM board_chat WHERE board_id = $1 AND user_id = $2 ORDER BY created_at DESC, id DESC LIMIT $3`,
        [boardId, uid, limit])).rows;
      return rows.reverse();
    },
    async addChat(uid: string, boardId: string, role: string, content: string) {
      await query(`INSERT INTO board_chat (board_id, user_id, role, content) VALUES ($1,$2,$3,$4)`, [boardId, uid, role, content]);
    },
  };
}
export type BoardsStore = ReturnType<typeof createBoardsStore>;

// ── Copilot output parsing ───────────────────────────────────────────────────
export function parseCopilotOutput(raw: string): { reply: string; cards: CopilotCard[] } {
  let data: any = null;
  try { data = JSON.parse(raw); } catch { /* fall through: treat as plain markdown */ }
  if (!data || typeof data !== "object") return { reply: String(raw ?? "").slice(0, MAX_CONTENT_CHARS), cards: [] };
  const reply = typeof data.reply === "string" ? data.reply.slice(0, MAX_CONTENT_CHARS) : "";
  const cards: CopilotCard[] = [];
  if (Array.isArray(data.cards)) {
    for (const c of data.cards) {
      if (cards.length >= MAX_COPILOT_CARDS) break;
      if (!c || typeof c.content !== "string" || !c.content.trim()) continue;
      cards.push({
        title: (typeof c.title === "string" ? c.title : "Draft").trim().slice(0, MAX_TITLE_CHARS) || "Draft",
        content: c.content.slice(0, MAX_CONTENT_CHARS),
      });
    }
  }
  return { reply: reply || (cards.length ? "Here are some drafts from your board." : ""), cards };
}

// ── Routes ───────────────────────────────────────────────────────────────────
export interface BoardsDeps {
  store?: BoardsStore;
  /** Returns the model's JSON string. Default: aiChatJson on the platform key. */
  callAI?: (system: string, user: string) => Promise<string>;
  /** Default: storage.getBrandVoiceProfile (same read buildTrainingPrompt does). */
  getBrandVoice?: (userId: string) => Promise<BrandVoiceLike | null | undefined>;
  cap?: ReturnType<typeof createDailyCap>;
  /** Skip the CREATE TABLE bootstrap (tests). */
  skipBootstrap?: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = (res: Response, what = "Board") => res.status(404).json({ message: `${what} not found` });

export function registerBoardRoutes(
  app: Express,
  requireAuth: (req: Request, res: Response, next: any) => void,
  deps: BoardsDeps = {},
) {
  let store = deps.store as BoardsStore | undefined;
  let ready: Promise<void> | null = null;
  const cap = deps.cap ?? createDailyCap(BOARDS_COPILOT_DAILY_LIMIT);

  const getStore = async (): Promise<BoardsStore | null> => {
    try {
      if (!store) { const { pool } = await import("../storage"); store = createBoardsStore((s, p) => pool.query(s, p)); }
      if (!ready) ready = deps.skipBootstrap ? Promise.resolve() : store.ensureTables();
      await ready;
      return store;
    } catch (e: any) {
      ready = null; // retry on the next request
      console.error(LOG, "tables unavailable:", e?.message);
      return null;
    }
  };

  const callAI = deps.callAI ?? (async (system: string, user: string) => {
    const { aiChatJson } = await import("../aiService");
    return aiChatJson(system, user, { feature: "boards-copilot", maxTokens: 2500, temperature: 0.7 });
  });
  const getBrandVoice = deps.getBrandVoice ?? (async (userId: string) => {
    const { storage } = await import("../storage");
    return storage.getBrandVoiceProfile(userId);
  });

  /** Resolve the store + owner-scoped board, or answer 503/404. */
  async function withBoard(req: Request, res: Response) {
    const s = await getStore();
    if (!s) { res.status(503).json({ message: "Boards are temporarily unavailable. Please try again shortly." }); return null; }
    const uid = String((req.user as any).id);
    const id = String(req.params.id);
    if (!UUID_RE.test(id)) { notFound(res); return null; }
    const board = await s.getBoard(uid, id);
    if (!board) { notFound(res); return null; }
    return { s, uid, board };
  }
  const guard = (fn: (req: Request, res: Response) => Promise<any>) => async (req: Request, res: Response) => {
    try { await fn(req, res); } catch (e: any) {
      console.error(LOG, req.method, req.path, e?.message);
      if (!res.headersSent) res.status(500).json({ message: "Something went wrong. Please try again." });
    }
  };

  app.get("/api/boards", requireAuth, guard(async (req, res) => {
    const s = await getStore();
    if (!s) return res.status(503).json({ message: "Boards are temporarily unavailable. Please try again shortly." });
    res.json({ boards: await s.listBoards(String((req.user as any).id)), limits: { maxBoards: MAX_BOARDS_PER_USER, maxItems: MAX_ITEMS_PER_BOARD } });
  }));

  app.post("/api/boards", requireAuth, guard(async (req, res) => {
    const s = await getStore();
    if (!s) return res.status(503).json({ message: "Boards are temporarily unavailable. Please try again shortly." });
    const uid = String((req.user as any).id);
    const v = validateBoardInput({ title: (req.body?.title ?? "Untitled board") }, false);
    if (!v.ok) return res.status(400).json({ message: v.error });
    if ((await s.countBoards(uid)) >= MAX_BOARDS_PER_USER) return res.status(409).json({ message: `You can have up to ${MAX_BOARDS_PER_USER} boards. Delete one to make room.` });
    res.status(201).json({ board: await s.createBoard(uid, v.value.title!) });
  }));

  app.get("/api/boards/:id", requireAuth, guard(async (req, res) => {
    const ctx = await withBoard(req, res); if (!ctx) return;
    const [items, links, chat, voice] = await Promise.all([
      ctx.s.listItems(ctx.uid, ctx.board.id), ctx.s.listLinks(ctx.uid, ctx.board.id), ctx.s.listChat(ctx.uid, ctx.board.id, 50),
      getBrandVoice(ctx.uid).catch(() => null),
    ]);
    res.json({
      board: ctx.board, items, links, chat, hasBrandVoice: !!voice,
      copilot: { dailyLimit: BOARDS_COPILOT_DAILY_LIMIT, used: cap.used(ctx.uid), credits: BOARDS_COPILOT_CREDITS },
    });
  }));

  app.patch("/api/boards/:id", requireAuth, guard(async (req, res) => {
    const ctx = await withBoard(req, res); if (!ctx) return;
    const v = validateBoardInput(req.body, true);
    if (!v.ok) return res.status(400).json({ message: v.error });
    res.json({ board: await ctx.s.updateBoard(ctx.uid, ctx.board.id, v.value as Record<string, string>) });
  }));

  app.delete("/api/boards/:id", requireAuth, guard(async (req, res) => {
    const ctx = await withBoard(req, res); if (!ctx) return;
    await ctx.s.deleteBoard(ctx.uid, ctx.board.id);
    res.json({ ok: true });
  }));

  app.post("/api/boards/:id/items", requireAuth, guard(async (req, res) => {
    const ctx = await withBoard(req, res); if (!ctx) return;
    const v = validateItemInput(req.body, false);
    if (!v.ok) return res.status(400).json({ message: v.error });
    if ((await ctx.s.countItems(ctx.board.id)) >= MAX_ITEMS_PER_BOARD) return res.status(409).json({ message: `A board holds up to ${MAX_ITEMS_PER_BOARD} cards. Delete some to add more.` });
    const value = { ...v.value } as any;
    if (req.body?.z === undefined) value.z = Math.min((await ctx.s.maxZ(ctx.board.id)) + 1, Z_MAX);
    const item = await ctx.s.createItem(ctx.uid, ctx.board.id, value);
    await ctx.s.touchBoard(ctx.uid, ctx.board.id);
    res.status(201).json({ item });
  }));

  app.patch("/api/boards/:id/items/:itemId", requireAuth, guard(async (req, res) => {
    const ctx = await withBoard(req, res); if (!ctx) return;
    if (!UUID_RE.test(String(req.params.itemId))) return notFound(res, "Card");
    const v = validateItemInput(req.body, true);
    if (!v.ok) return res.status(400).json({ message: v.error });
    const item = await ctx.s.updateItem(ctx.uid, ctx.board.id, String(req.params.itemId), v.value as Record<string, any>);
    if (!item) return notFound(res, "Card");
    await ctx.s.touchBoard(ctx.uid, ctx.board.id);
    res.json({ item });
  }));

  app.delete("/api/boards/:id/items/:itemId", requireAuth, guard(async (req, res) => {
    const ctx = await withBoard(req, res); if (!ctx) return;
    if (!UUID_RE.test(String(req.params.itemId))) return notFound(res, "Card");
    if (!(await ctx.s.deleteItem(ctx.uid, ctx.board.id, String(req.params.itemId)))) return notFound(res, "Card");
    await ctx.s.touchBoard(ctx.uid, ctx.board.id);
    res.json({ ok: true });
  }));

  app.post("/api/boards/:id/links", requireAuth, guard(async (req, res) => {
    const ctx = await withBoard(req, res); if (!ctx) return;
    const from = String(req.body?.from_item ?? ""), to = String(req.body?.to_item ?? "");
    if (!UUID_RE.test(from) || !UUID_RE.test(to) || from === to) return res.status(400).json({ message: "Pick two different cards to connect." });
    const items = await ctx.s.listItems(ctx.uid, ctx.board.id);
    if (!items.some((i) => i.id === from) || !items.some((i) => i.id === to)) return notFound(res, "Card");
    const links = await ctx.s.listLinks(ctx.uid, ctx.board.id);
    const dup = links.find((l) => (l.from_item === from && l.to_item === to) || (l.from_item === to && l.to_item === from));
    if (dup) return res.json({ link: dup });
    if (links.length >= MAX_LINKS_PER_BOARD) return res.status(409).json({ message: `A board holds up to ${MAX_LINKS_PER_BOARD} connections.` });
    res.status(201).json({ link: await ctx.s.createLink(ctx.uid, ctx.board.id, from, to) });
  }));

  app.delete("/api/boards/:id/links/:linkId", requireAuth, guard(async (req, res) => {
    const ctx = await withBoard(req, res); if (!ctx) return;
    if (!UUID_RE.test(String(req.params.linkId)) || !(await ctx.s.deleteLink(ctx.uid, ctx.board.id, String(req.params.linkId)))) return notFound(res, "Connection");
    res.json({ ok: true });
  }));

  app.post("/api/boards/:id/copilot", requireAuth, guard(async (req, res) => {
    const ctx = await withBoard(req, res); if (!ctx) return;
    const message = req.body?.message;
    if (typeof message !== "string" || !message.trim()) return res.status(400).json({ message: "Write a message for the copilot." });
    if (message.length > MAX_MESSAGE_CHARS) return res.status(400).json({ message: `Message is too long (max ${MAX_MESSAGE_CHARS} characters).` });

    // Guided setup only: reference-based drafting needs readable text. Refused before the daily cap is touched. Plain chat is unchanged.
    const guided = req.body?.guided as GuidedFormat | undefined;
    if (guided !== undefined && !GUIDED_FORMATS.includes(guided)) return res.status(400).json({ message: "Unknown guided format." });
    let snapshot: BoardItem[] | null = null; // guided: ONE read of the saved items, used for both the guard and the prompt
    if (guided) {
      snapshot = await ctx.s.listItems(ctx.uid, ctx.board.id);
      const readiness = boardReadiness(snapshot);
      if (readiness.readable === 0) return res.status(422).json({ message: GUIDED_NEEDS_SOURCE_MESSAGE, readable: 0, visible: readiness.visible });
    }

    if (!cap.take(ctx.uid)) {
      return res.status(429).json({
        message: `You've used all ${BOARDS_COPILOT_DAILY_LIMIT} copilot messages for today. Your board is saved and you can keep arranging cards. The limit resets at midnight UTC.`,
        limit: BOARDS_COPILOT_DAILY_LIMIT,
      });
    }
    try {
      const [items, links, history, voice] = await Promise.all([
        snapshot ?? ctx.s.listItems(ctx.uid, ctx.board.id), ctx.s.listLinks(ctx.uid, ctx.board.id),
        ctx.s.listChat(ctx.uid, ctx.board.id, MAX_CHAT_HISTORY_TURNS),
        getBrandVoice(ctx.uid).catch(() => null),
      ]);
      const titleOf = new Map(items.map((i) => [i.id, i.title || i.kind]));
      const prompt = buildCopilotPrompt({
        board: ctx.board, items, brandVoice: voice,
        linkPairs: links.map((l) => ({ from: titleOf.get(l.from_item) ?? l.from_item, to: titleOf.get(l.to_item) ?? l.to_item })),
        history: history as ChatTurn[], message: message.trim(), guided,
      });
      const raw = await callAI(prompt.system, prompt.user);
      const out = parseCopilotOutput(raw);
      if (!out.reply && out.cards.length === 0) throw new Error("empty copilot output");

      // Credits: BOARDS_COPILOT_CREDITS is 0, so nothing is deducted and no credit path runs.
      // Raising it needs the owner's price approval and a deduction implementation; do not add one here.

      await ctx.s.addChat(ctx.uid, ctx.board.id, "user", message.trim());
      await ctx.s.addChat(ctx.uid, ctx.board.id, "assistant", out.reply);
      res.json({
        reply: out.reply, cards: out.cards,
        context: { cardsIncluded: prompt.context.included, cardsOmitted: prompt.context.omitted, truncated: prompt.context.truncated, readable: guided ? prompt.context.included : boardReadiness(items).readable, readableTotal: items.filter(isReadableSource).length },
        copilot: { dailyLimit: BOARDS_COPILOT_DAILY_LIMIT, used: cap.used(ctx.uid), credits: BOARDS_COPILOT_CREDITS },
      });
    } catch (e: any) {
      cap.refund(ctx.uid); // failed calls don't count
      console.error(LOG, "copilot failed:", e?.message);
      res.status(502).json({ message: "The copilot couldn't answer just now. Nothing was used from your daily limit. Please try again." });
    }
  }));
}
