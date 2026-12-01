// Content DNA routes: winning patterns (hooks, formats, topics, length, posting rhythm) built from
// data we already store. Read-only: no schema change, no AI call, no credits.
import type { Express, Request, Response } from "express";
import { pool, storage } from "./storage";
import { buildContentDna, compareContentDna, type DnaPost } from "../shared/contentDna";

const normUrl = (u?: string | null) => (u || "").split("?")[0].replace(/\/+$/, "").toLowerCase();

export async function loadCompetitorPosts(userId: string, watchlistId: string | null): Promise<{ posts: DnaPost[]; handles: string[] }> {
  const list = (await storage.getCompetitorWatchlist(userId)).filter((w: any) => !watchlistId || w.id === watchlistId);
  const ids = list.map((w: any) => w.id);
  if (!ids.length) return { posts: [], handles: [] };
  const seen = new Set<string>();
  const posts: DnaPost[] = [];
  const detected = await pool.query(
    `SELECT post_url, caption, views, likes, comments, post_type, posted_at, detected_at
       FROM competitor_detected_posts WHERE user_id = $1 AND watchlist_id = ANY($2::varchar[])
       ORDER BY COALESCE(posted_at, detected_at) DESC LIMIT 400`, [userId, ids]);
  for (const r of detected.rows) {
    const k = normUrl(r.post_url);
    if (k) seen.add(k);
    posts.push({ url: r.post_url, caption: r.caption, format: r.post_type, views: r.views, likes: r.likes, comments: r.comments, postedAt: r.posted_at || r.detected_at });
  }
  // Latest scan per competitor adds the posts that were on their profile when it was scanned.
  const snaps = await pool.query(
    `SELECT DISTINCT ON (watchlist_id) recent_posts FROM competitor_snapshots
       WHERE user_id = $1 AND watchlist_id = ANY($2::varchar[]) ORDER BY watchlist_id, scanned_at DESC`, [userId, ids]);
  for (const s of snaps.rows) {
    for (const p of Array.isArray(s.recent_posts) ? s.recent_posts : []) {
      const k = normUrl(p.url);
      if (k && seen.has(k)) continue;
      if (k) seen.add(k);
      posts.push({ url: p.url, caption: p.caption, format: p.type, views: p.views, likes: p.likes, comments: p.comments, postedAt: p.timestamp });
    }
  }
  return { posts, handles: list.map((w: any) => w.handle) };
}

export async function loadOwnPosts(userId: string): Promise<DnaPost[]> {
  const rows = await storage.getContentPosts(userId, { limit: 300 });
  return rows.map((p: any) => ({ url: p.postUrl, caption: p.title, format: p.contentType, views: p.views, likes: p.likes, comments: p.comments, saves: p.saves, shares: p.shares, postedAt: p.postDate }));
}

export function registerContentDnaRoutes(app: Express, requireAuth: (req: Request, res: Response, next: any) => void) {
  // GET /api/competitor/content-dna?watchlistId=<id>&compare=mine   (omit watchlistId for the whole watchlist)
  app.get("/api/competitor/content-dna", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const watchlistId = typeof req.query.watchlistId === "string" && req.query.watchlistId && req.query.watchlistId !== "all" ? req.query.watchlistId : null;
      const { posts, handles } = await loadCompetitorPosts(user.id, watchlistId);
      const dna = buildContentDna(posts);
      let mine = null, gaps: any[] = [];
      if (req.query.compare === "mine") {
        mine = buildContentDna(await loadOwnPosts(user.id));
        gaps = compareContentDna(mine, dna);
      }
      return res.json({ scope: watchlistId ? "competitor" : "watchlist", handles, dna, mine, gaps });
    } catch (err: any) {
      return res.status(500).json({ message: err.message });
    }
  });

  // GET /api/competitor/content-dna/mine: your own Content DNA from the posts you track in Content Tracking.
  app.get("/api/competitor/content-dna/mine", requireAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      return res.json({ dna: buildContentDna(await loadOwnPosts(user.id)) });
    } catch (err: any) {
      return res.status(500).json({ message: err.message });
    }
  });
}
