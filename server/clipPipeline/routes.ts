/**
 * Clip-to-everywhere pipeline API. Flow: draft batch -> user edits/reviews -> approve ->
 * each item is handed to its platform publisher. Nothing is scheduled before approve.
 * Enabled only when CLIP_PIPELINE_ENABLED=true (no schema or routes otherwise).
 */
import type { Express, Request, Response, NextFunction } from "express";
import { randomUUID } from "crypto";
import { capsForPlan, planSlots, SUPPORTED_PLATFORMS, validateClips, type ClipInput, type Platform } from "./plan";
import type { PlatformPublisher } from "./publishers";
import { clipsUsedThisMonth, ensureClipPipelineSchema, type Query } from "./store";

type Deps = { query: Query; publishers: PlatformPublisher[]; getPlanId: (userId: string) => Promise<string | null>; env?: NodeJS.ProcessEnv; now?: () => Date };

export const clipPipelineEnabled = (env: NodeJS.ProcessEnv = process.env) => env.CLIP_PIPELINE_ENABLED === "true";

export async function registerClipPipelineRoutes(app: Express, deps: Deps) {
  const env = deps.env || process.env;
  if (!clipPipelineEnabled(env)) return;
  const { query } = deps, now = deps.now || (() => new Date());
  await ensureClipPipelineSchema(query);
  const byPlatform = new Map(deps.publishers.map(p => [p.platform, p]));
  const auth = (req: Request, res: Response, next: NextFunction) => req.isAuthenticated?.() ? next() : res.status(401).json({ error: "login_required" });
  const uid = (req: Request) => String((req.user as any).id);

  app.post("/api/clip-pipeline/batches", auth, async (req, res) => {
    try {
      const clips: ClipInput[] = req.body?.clips;
      const caps = capsForPlan(await deps.getPlanId(uid(req)));
      const err = validateClips(clips, caps, await clipsUsedThisMonth(query, uid(req), now()));
      if (err) return res.status(400).json({ error: err });
      const id = randomUUID();
      await query(`INSERT INTO clip_batches(id,user_id,source_label) VALUES($1,$2,$3)`, [id, uid(req), String(req.body?.sourceLabel || "").slice(0, 200)]);
      for (const [i, c] of clips.entries()) {
        await query(`INSERT INTO clip_batch_items(id,batch_id,user_id,position,title,start_seconds,end_seconds,clip_url,hook,platform) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'youtube')`,
          [randomUUID(), id, uid(req), i, c.title.trim().slice(0, 200), c.startSeconds, c.endSeconds, c.clipUrl || null, c.hook?.slice(0, 200) || null]);
      }
      res.status(201).json({ id });
    } catch { res.status(500).json({ error: "clip_pipeline_unavailable" }); }
  });

  app.get("/api/clip-pipeline/batches/:id", auth, async (req, res) => {
    const b = (await query(`SELECT * FROM clip_batches WHERE id=$1 AND user_id=$2`, [req.params.id, uid(req)])).rows[0];
    if (!b) return res.status(404).json({ error: "not_found" });
    res.json({ batch: b, items: (await query(`SELECT * FROM clip_batch_items WHERE batch_id=$1 ORDER BY position, platform`, [b.id])).rows });
  });

  // Edit a draft item (hook/caption/platform/clip url). Approved batches are immutable.
  app.patch("/api/clip-pipeline/items/:id", auth, async (req, res) => {
    const f = req.body || {};
    if (f.platform && !SUPPORTED_PLATFORMS.includes(f.platform as Platform)) return res.status(400).json({ error: "platform_not_supported_yet" });
    const r = await query(
      `UPDATE clip_batch_items i SET hook=COALESCE($3,hook), caption=COALESCE($4,caption), clip_url=COALESCE($5,clip_url)
         FROM clip_batches b WHERE i.id=$1 AND i.user_id=$2 AND b.id=i.batch_id AND b.status='draft' RETURNING i.id`,
      [req.params.id, uid(req), f.hook?.slice(0, 200) ?? null, f.caption?.slice(0, 4800) ?? null, f.clipUrl ?? null]);
    r.rows.length ? res.json({ ok: true }) : res.status(409).json({ error: "not_editable" });
  });

  /**
   * Approve = the only step that schedules posts. Claims the batch atomically (draft -> approving) so a
   * double click or retry can never schedule twice; per-item failures are recorded, not thrown.
   */
  app.post("/api/clip-pipeline/batches/:id/approve", auth, async (req, res) => {
    const claim = await query(`UPDATE clip_batches SET status='approving' WHERE id=$1 AND user_id=$2 AND status='draft' RETURNING id`, [req.params.id, uid(req)]);
    if (!claim.rows.length) return res.status(409).json({ error: "already_approved_or_missing" });
    const items = (await query(`SELECT * FROM clip_batch_items WHERE batch_id=$1 ORDER BY position`, [req.params.id])).rows;
    const missing = items.filter(i => !i.clip_url);
    if (missing.length) {
      await query(`UPDATE clip_batches SET status='draft' WHERE id=$1`, [req.params.id]);
      return res.status(400).json({ error: "clip_url_missing", items: missing.map(i => i.id) });
    }
    const slots = planSlots(items.length, now(), { perDay: Number(req.body?.perDay) || 1 });
    let scheduled = 0, failed = 0;
    for (const [n, it] of items.entries()) {
      const pub = byPlatform.get(it.platform);
      try {
        if (!pub) throw new Error("platform_not_supported_yet");
        const { ref } = await pub.schedule({ id: it.id, userId: it.user_id, title: it.title, hook: it.hook, caption: it.caption, clipUrl: it.clip_url, scheduledAt: slots[n] });
        await query(`UPDATE clip_batch_items SET status='scheduled', scheduled_at=$2, publisher_ref=$3 WHERE id=$1`, [it.id, slots[n], ref]);
        scheduled++;
      } catch (e: any) {
        await query(`UPDATE clip_batch_items SET status='failed', error=$2 WHERE id=$1`, [it.id, String(e?.message || e).slice(0, 300)]);
        failed++;
      }
    }
    await query(`UPDATE clip_batches SET status='approved', approved_at=NOW() WHERE id=$1`, [req.params.id]);
    res.json({ scheduled, failed });
  });
}
