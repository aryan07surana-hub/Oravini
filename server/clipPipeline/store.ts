export type Query = (text: string, values?: any[]) => Promise<{ rows: any[]; rowCount: number | null }>;
const readyBy = new WeakMap<Query, Promise<void>>();
export function ensureClipPipelineSchema(query: Query) {
  const hit = readyBy.get(query); if (hit) return hit;
  const ready = query(`
    CREATE TABLE IF NOT EXISTS clip_batches (
      id TEXT PRIMARY KEY, user_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source_label TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), approved_at TIMESTAMPTZ);
    CREATE TABLE IF NOT EXISTS clip_batch_items (
      id TEXT PRIMARY KEY, batch_id TEXT NOT NULL REFERENCES clip_batches(id) ON DELETE CASCADE,
      user_id VARCHAR NOT NULL, position INTEGER NOT NULL, title TEXT NOT NULL,
      start_seconds NUMERIC NOT NULL, end_seconds NUMERIC NOT NULL, clip_url TEXT,
      hook TEXT, caption TEXT, platform TEXT NOT NULL DEFAULT 'youtube',
      scheduled_at TIMESTAMPTZ, status TEXT NOT NULL DEFAULT 'draft', publisher_ref TEXT, error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(batch_id, position, platform));
    ALTER TABLE clip_batches ADD COLUMN IF NOT EXISTS source_edit_id INTEGER;
    ALTER TABLE clip_batch_items ADD COLUMN IF NOT EXISTS captions BOOLEAN;
    CREATE INDEX IF NOT EXISTS clip_batch_items_user ON clip_batch_items(user_id, created_at);
  `).then(() => undefined, (e) => { readyBy.delete(query); throw e; });
  readyBy.set(query, ready);
  return ready;
}
/** Clips counted against the monthly cap: everything not discarded this calendar month (UTC). */
export async function clipsUsedThisMonth(query: Query, userId: string, now = new Date()): Promise<number> {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const r = await query(`SELECT COUNT(DISTINCT (batch_id, position)) AS n FROM clip_batch_items WHERE user_id=$1 AND created_at >= $2 AND status <> 'cancelled'`, [userId, start]);
  return Number(r.rows[0]?.n || 0);
}
