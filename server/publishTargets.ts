import type { Express, Request, Response, NextFunction } from "express";
import { randomUUID } from "node:crypto";
import { canTransition, validatePublishRequest, PublishValidationError, type PublishStatus } from "../shared/publishTargets";

type Query = (text: string, values?: any[]) => Promise<{ rows: any[]; rowCount: number | null }>;

// Off by default. Nothing is created, no route answers, until this is "true" for the service.
export function publishTargetsEnabled(env = process.env) {
  return env.PUBLISH_TARGETS_ENABLED === "true";
}

export async function ensurePublishTargetsSchema(query: Query) {
  await query(`CREATE TABLE IF NOT EXISTS publish_targets (
    id TEXT PRIMARY KEY,
    user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    group_id TEXT NOT NULL,
    platform TEXT NOT NULL CHECK (platform IN ('youtube','instagram','tiktok')),
    clip_url TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    caption TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'scheduled'
      CHECK (status IN ('scheduled','publishing','published','failed','needs_attention','cancelled')),
    scheduled_at TIMESTAMPTZ NOT NULL,
    lease_until TIMESTAMPTZ,
    external_id TEXT,
    error TEXT,
    idempotency_key TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, idempotency_key, platform));
    CREATE INDEX IF NOT EXISTS publish_targets_due ON publish_targets (scheduled_at) WHERE status = 'scheduled';
    CREATE INDEX IF NOT EXISTS publish_targets_user ON publish_targets (user_id, created_at DESC);`);
}

/** Create one target per platform for a single clip. Same idempotency key returns the same group. */
export async function createTargets(query: Query, userId: string, body: any, idempotencyKey: string) {
  const targets = validatePublishRequest(body);
  const existing = await query(
    "SELECT id, group_id, platform, status, scheduled_at FROM publish_targets WHERE user_id=$1 AND idempotency_key=$2 ORDER BY platform",
    [userId, idempotencyKey],
  );
  if (existing.rows.length) {
    const have = existing.rows.map((r) => r.platform).sort().join(",");
    const want = targets.map((t) => t.platform).sort().join(",");
    if (have !== want) throw new PublishValidationError("idempotency_conflict");
    return { created: false, targets: existing.rows };
  }
  const groupId = randomUUID();
  const out: any[] = [];
  for (const t of targets) {
    const r = await query(
      `INSERT INTO publish_targets (id,user_id,group_id,platform,clip_url,title,caption,scheduled_at,idempotency_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (user_id, idempotency_key, platform) DO NOTHING
       RETURNING id, group_id, platform, status, scheduled_at`,
      [randomUUID(), userId, groupId, t.platform, t.clipUrl, t.title, t.caption, t.scheduledAt, idempotencyKey],
    );
    if (r.rows[0]) out.push(r.rows[0]);
  }
  return { created: true, targets: out };
}

export async function listTargets(query: Query, userId: string) {
  return (
    await query(
      "SELECT id, group_id, platform, clip_url, title, caption, status, scheduled_at, external_id, error, created_at FROM publish_targets WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100",
      [userId],
    )
  ).rows;
}

export async function cancelTarget(query: Query, userId: string, id: string) {
  const r = await query(
    "UPDATE publish_targets SET status='cancelled', updated_at=NOW() WHERE id=$1 AND user_id=$2 AND status='scheduled' AND lease_until IS NULL RETURNING id, status",
    [id, userId],
  );
  return r.rows[0] ?? null;
}

/** Claim one due target for a platform worker. SKIP LOCKED so two workers never take the same row. */
export async function claimDueTarget(query: Query, platform: string, leaseMinutes = 10) {
  const r = await query(
    `WITH due AS (
       SELECT id FROM publish_targets
       WHERE status='scheduled' AND platform=$1 AND scheduled_at <= NOW() AND (lease_until IS NULL OR lease_until < NOW())
       ORDER BY scheduled_at FOR UPDATE SKIP LOCKED LIMIT 1)
     UPDATE publish_targets t SET status='publishing', lease_until=NOW() + ($2 || ' minutes')::interval, updated_at=NOW()
     FROM due WHERE t.id=due.id RETURNING t.*`,
    [platform, String(leaseMinutes)],
  );
  return r.rows[0] ?? null;
}

/** A worker that died after a write may have published. Never replay it, flag it for a human. */
export async function flagInterrupted(query: Query) {
  await query(
    "UPDATE publish_targets SET status='needs_attention', error='interrupted_check_platform', lease_until=NULL, updated_at=NOW() WHERE status='publishing' AND lease_until < NOW()",
  );
}

export async function finishTarget(query: Query, id: string, from: PublishStatus, to: PublishStatus, extra: { externalId?: string; error?: string } = {}) {
  if (!canTransition(from, to)) throw new PublishValidationError("transition_invalid");
  const r = await query(
    "UPDATE publish_targets SET status=$3, external_id=COALESCE($4, external_id), error=$5, lease_until=NULL, updated_at=NOW() WHERE id=$1 AND status=$2 RETURNING id, status",
    [id, from, to, extra.externalId ?? null, extra.error ?? null],
  );
  return r.rows[0] ?? null;
}

export async function registerPublishTargetRoutes(app: Express, deps: { query: Query; env?: NodeJS.ProcessEnv }) {
  const env = deps.env || process.env;
  if (!publishTargetsEnabled(env)) return;
  await ensurePublishTargetsSchema(deps.query);
  const auth = (req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    if (!req.isAuthenticated()) return res.status(401).json({ error: "login_required" });
    next();
  };
  const uid = (req: Request) => String((req.user as any).id);
  const fail = (res: Response, e: unknown) =>
    e instanceof PublishValidationError
      ? res.status(e.code === "idempotency_conflict" ? 409 : 400).json({ error: e.code })
      : res.status(500).json({ error: "publish_unavailable" });

  app.get("/api/publish/targets", auth, async (req, res) => {
    try { res.json({ targets: await listTargets(deps.query, uid(req)) }); } catch (e) { fail(res, e); }
  });
  app.post("/api/publish/targets", auth, async (req, res) => {
    try {
      const key = req.get("idempotency-key");
      if (!key || !/^[a-zA-Z0-9-]{16,100}$/.test(key)) throw new PublishValidationError("idempotency_key_required");
      const r = await createTargets(deps.query, uid(req), req.body, key);
      res.status(r.created ? 201 : 200).json(r);
    } catch (e) { fail(res, e); }
  });
  app.post("/api/publish/targets/:id/cancel", auth, async (req, res) => {
    try {
      const r = await cancelTarget(deps.query, uid(req), String(req.params.id));
      if (!r) return res.status(409).json({ error: "not_cancellable" });
      res.json(r);
    } catch (e) { fail(res, e); }
  });
}
