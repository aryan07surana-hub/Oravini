// Instagram thumbnail / avatar proxy for the audit. Instagram's CDN URLs expire and block hotlinking, so images are
// fetched once (when the scrape lands), kept on disk, and served from our own origin. Only Instagram CDN hosts are allowed.
import { createHash } from "crypto";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import type { Express, Request, Response } from "express";

const DIR = path.join(os.tmpdir(), "oravini-audit-img");
const MAX_BYTES = 6 * 1024 * 1024, MAX_FILES = 2000;
const HOSTS = [".cdninstagram.com", ".fbcdn.net"];
export const isIgImageUrl = (u: unknown): u is string => {
  if (typeof u !== "string" || u.length > 2000) return false;
  try { const x = new URL(u); return x.protocol === "https:" && HOSTS.some(h => x.hostname.endsWith(h)); } catch { return false; }
};
const keyOf = (u: string) => createHash("sha1").update(u).digest("hex");
const inflight = new Map<string, Promise<boolean>>();

async function prune() {
  try { const names = await fs.readdir(DIR); if (names.length <= MAX_FILES) return;
    const st = await Promise.all(names.map(async n => ({ n, t: (await fs.stat(path.join(DIR, n))).mtimeMs })));
    for (const x of st.sort((a, b) => a.t - b.t).slice(0, 500)) await fs.unlink(path.join(DIR, x.n)).catch(() => {});
  } catch {}
}

/** Download an image into the disk cache. Resolves true when it is cached. */
export function cacheImage(url: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!isIgImageUrl(url)) return Promise.resolve(false);
  const k = keyOf(url), file = path.join(DIR, k);
  const running = inflight.get(k); if (running) return running;
  const job = (async () => {
    try {
      await fs.access(file); return true;
    } catch {}
    try {
      const r = await fetchImpl(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; OraviniAudit/1.0)" }, signal: AbortSignal.timeout(8000) });
      const type = r.headers.get("content-type") || "";
      if (!r.ok || !type.startsWith("image/")) return false;
      const buf = Buffer.from(await r.arrayBuffer());
      if (!buf.length || buf.length > MAX_BYTES) return false;
      await fs.mkdir(DIR, { recursive: true });
      await fs.writeFile(file, buf); await fs.writeFile(file + ".type", type);
      void prune(); return true;
    } catch { return false; }
  })().finally(() => inflight.delete(k));
  inflight.set(k, job); return job;
}

/** Fire-and-forget warm-up for a batch of URLs (at most 60). */
export const warmImages = (urls: unknown[]) => { for (const u of urls.filter(isIgImageUrl).slice(0, 60)) void cacheImage(u); };

/** Same-origin URL the client should use for an Instagram image. */
export const proxiedImage = (u: string | null | undefined) => (u && isIgImageUrl(u) ? `/api/audit/img?u=${encodeURIComponent(u)}` : null);

export function registerAuditImageRoute(app: Express) {
  app.get("/api/audit/img", async (req: Request, res: Response) => {
    const u = String(req.query.u || "");
    if (!isIgImageUrl(u)) return res.status(400).end();
    if (!(await cacheImage(u))) return res.status(404).end();
    const file = path.join(DIR, keyOf(u));
    try {
      const type = (await fs.readFile(file + ".type", "utf8")) || "image/jpeg";
      res.setHeader("Content-Type", type); res.setHeader("Cache-Control", "public, max-age=604800, immutable"); res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(await fs.readFile(file));
    } catch { res.status(404).end(); }
  });
}
