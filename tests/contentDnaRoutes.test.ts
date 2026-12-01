import test from "node:test";
import assert from "node:assert/strict";
import { pool, storage } from "../server/storage";
import { registerContentDnaRoutes } from "../server/contentDnaRoutes";

// Drives the real route handler with the DB calls stubbed.
test("content-dna route merges detected posts and snapshot posts, compares with own", async () => {
  (storage as any).getCompetitorWatchlist = async () => [{ id: "w1", handle: "rival" }];
  (storage as any).getContentPosts = async () => [{ postUrl: "u0", title: "Behind the scenes", contentType: "image", views: 0, likes: 10, comments: 1, postDate: new Date("2026-11-01") }, { postUrl: "u00", title: "Day in my life", contentType: "image", views: 0, likes: 12, comments: 1, postDate: new Date("2026-11-08") }];
  (pool as any).query = async (sql: string) => sql.includes("competitor_detected_posts")
    ? { rows: [{ post_url: "https://i/p/a", caption: "5 ways to grow #growth", views: 1000, likes: 500, comments: 40, post_type: "reel", posted_at: "2026-11-20T10:00:00Z" }, { post_url: "https://i/p/b", caption: "5 tips #growth", views: 900, likes: 450, comments: 30, post_type: "reel", posted_at: "2026-11-22T10:00:00Z" }] }
    : { rows: [{ recent_posts: [{ url: "https://i/p/a/", caption: "dup", likes: 1, type: "reel", timestamp: "2026-11-20T10:00:00Z" }, { url: "https://i/p/c", caption: "Why post?", likes: 20, comments: 1, type: "image", timestamp: "2026-11-25T10:00:00Z" }] }] };
  const routes: Record<string, any> = {};
  registerContentDnaRoutes({ get: (p: string, _a: any, h: any) => { routes[p] = h; } } as any, (_q, _s, n) => n());
  const call = async (path: string, query: any) => { let body: any; await routes[path]({ user: { id: "u1" }, query } as any, { json: (b: any) => { body = b; return b; }, status: () => ({ json: (b: any) => { body = b; } }) } as any); return body; };
  const r = await call("/api/competitor/content-dna", { compare: "mine" });
  assert.equal(r.dna.sampleSize, 3); // duplicate url de-duplicated
  assert.deepEqual(r.handles, ["rival"]);
  assert.equal(r.mine.sampleSize, 2);
  assert.ok(r.gaps.length > 0);
  const m = await call("/api/competitor/content-dna/mine", {});
  assert.equal(m.dna.sampleSize, 2);
});
