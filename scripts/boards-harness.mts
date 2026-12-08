/**
 * Local harness for reviewing the Boards UI WITHOUT the production database, auth or AI keys.
 * Runs the REAL client app (Vite dev server) and the REAL boards routes + SQL (on in-memory PGlite).
 * Everything else is stubbed: auth is a fixed demo user, other /api calls return empty JSON, and the
 * copilot returns canned fixture text (no AI call is made). Data below is fixture data.
 *
 *   npx tsx scripts/boards-harness.mts   ->  http://localhost:5199/boards
 */
import express from "express";
import { createServer as createVite } from "vite";
import { PGlite } from "@electric-sql/pglite";
import { createBoardsStore, registerBoardRoutes } from "../server/routes/boards";

const PORT = Number(process.env.PORT || 5199);
const db = new PGlite();
const store = createBoardsStore(async (sql, params) => {
  const r: any = await db.query(sql, params as any[]);
  return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
});

await store.ensureTables();
const app = express();
app.use(express.json());
const demo = { id: "demo-user", name: "Demo Creator", email: "demo@example.com", role: "admin", surveyCompleted: true, phone: "+10000000000", planConfirmed: true };
app.get("/api/auth/me", (_q, r) => r.json(demo));
app.get("/api/credits", (_q, r) => r.json({ balance: { monthlyCredits: 500, bonusCredits: 0 } }));
const requireAuth = (req: any, _res: any, next: any) => { req.user = demo; next(); };

let copilotDelay = 900;
registerBoardRoutes(app as any, requireAuth, {
  store,
  getBrandVoice: async () => ({ tone: "casual", voiceFingerprint: "Short punchy sentences, dry humour" }),
  callAI: async (_s, user) => {
    await new Promise((r) => setTimeout(r, copilotDelay));
    const asked = (user.split("CREATOR REQUEST:\n").pop() || "").slice(0, 80);
    return JSON.stringify({
      reply: `Here's a first pass based on the ${(user.match(/<<<CARD /g) || []).length} cards on your board.\n\n**What's working across your winners**\n- Open on a specific number, then a contradiction\n- Proof before the pitch\n- One clear next step\n\nI wrote three hooks and a short script. Add the ones you like to the board and edit them in your voice.`,
      cards: [
        { title: "Hook: the 3-minute rule", content: "I stopped writing long captions. Here's the 3-minute rule that doubled my saves." },
        { title: "Hook: contrarian", content: "Posting every day is the slowest way to grow. Do this instead." },
        { title: "30s script: proof first", content: "[0-3s] I got 40 leads from one reel. No ads.\n[3-12s] Here's the exact hook I used, and why it works.\n[12-25s] Steal the template below.\n[25-30s] Comment BOARD and I'll send it." },
      ],
      _fixtureFor: asked,
    });
  },
});

// Fixture seed (through the real store), created on demand via /__seed
app.post("/__seed", async (_q, res) => {
  const uid = demo.id;
  const b = await store.createBoard(uid, "Q1 launch: what's already winning");
  await store.updateBoard(uid, b.id, { audience: "Busy coaches who post but don't grow", offer: "30-day content sprint", voice_notes: "Direct, a bit cheeky" });
  const mk = (o: any) => store.createItem(uid, b.id, { w: 280, h: 200, z: 1, title: "", url: null, content: "", color: null, ...o });
  const v1 = await mk({ kind: "video", x: -540, y: -200, w: 340, h: 280, z: 1, title: "How I got 1M views with no ads", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", content: "Transcript: Most people think you need a budget. You don't. You need one hook that opens on a number, then a contradiction..." });
  const v2 = await mk({ kind: "video", x: -540, y: 110, w: 340, h: 280, z: 2, title: "The 3-minute caption rule", url: "https://youtu.be/9bZkp7q19f0", content: "Notes: she opens with the result, shows the screenshot, then asks one question." });
  const n1 = await mk({ kind: "note", x: -150, y: -200, w: 300, h: 200, z: 3, title: "Pattern I keep seeing", content: "Contrarian hook > proof > one CTA.\nShort lines. No intro." });
  const l1 = await mk({ kind: "link", x: -150, y: 70, w: 340, h: 240, z: 4, title: "Competitor landing page", url: "https://example.com/sprint", content: "Headline: Stop guessing what to post. Sub: a 30-day plan built from your own best posts." });
  const t1 = await mk({ kind: "text", x: 240, y: -200, w: 300, h: 200, z: 5, title: "Best performing caption", content: "I used to spend 2 hours on every caption. Now I spend 3 minutes. Here's the rule..." });
  const ai = await mk({ kind: "text", x: 240, y: 70, w: 300, h: 200, z: 6, title: "Hook: the 3-minute rule", color: "ai", content: "I stopped writing long captions. Here's the 3-minute rule that doubled my saves." });
  await store.createLink(uid, b.id, v1.id, n1.id); await store.createLink(uid, b.id, v2.id, n1.id);
  await store.createLink(uid, b.id, n1.id, t1.id); await store.createLink(uid, b.id, t1.id, ai.id);
  const b2 = await store.createBoard(uid, "Webinar promo angles");
  for (const [i, k] of (["note", "link", "text"] as const).entries()) await store.createItem(uid, b2.id, { kind: k, x: i * 300, y: 0, w: 260, h: 180, z: i + 1, title: `Card ${i + 1}`, url: null, content: "", color: null });
  await store.createBoard(uid, "Empty board");
  res.json({ ok: true, boardId: b.id });
});
app.post("/__reset", async (_q, res) => { await db.query("DELETE FROM boards").catch(() => {}); res.json({ ok: true }); });
app.use("/api", (_q, r) => r.json([]));

const vite = await createVite({ configFile: "vite.config.ts", server: { middlewareMode: true }, appType: "spa" });
app.use(vite.middlewares);
app.listen(PORT, () => console.log(`boards harness on http://localhost:${PORT}`));
