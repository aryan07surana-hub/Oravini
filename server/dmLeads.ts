/**
 * dm_leads schema self-heal + resilient listing.
 *
 * Production bug: GET /api/dm/leads -> 500 `column "email" does not exist`. Five columns declared in
 * shared/schema.ts (added in commit 043538d, 2026-05-04) were never applied to the production table:
 * migrations/add_dm_advanced_v2.sql holds the ALTERs but nothing runs migrations/*.sql automatically.
 *
 * ensureDmLeadsColumns() is the same additive/idempotent startup pattern used for landing_leads and
 * dm_ai_configs in server/index.ts runMigrations(): ADD COLUMN IF NOT EXISTS only. No drops, no type
 * changes, no data rewrite. It never throws — a failure is logged and startup continues.
 */
import { desc, eq } from "drizzle-orm";
import { dmLeads } from "@shared/schema";

export interface Queryable { query(sql: string): Promise<unknown> }
type Log = Pick<Console, "log" | "warn" | "error">;

/** Types/defaults mirror shared/schema.ts dmLeads exactly (and migrations/add_dm_advanced_v2.sql). */
export const DM_LEADS_ADD_COLUMN_SQL: readonly string[] = [
  `ALTER TABLE dm_leads ADD COLUMN IF NOT EXISTS email TEXT`,
  `ALTER TABLE dm_leads ADD COLUMN IF NOT EXISTS phone TEXT`,
  `ALTER TABLE dm_leads ADD COLUMN IF NOT EXISTS lead_score INTEGER`,
  `ALTER TABLE dm_leads ADD COLUMN IF NOT EXISTS lead_score_reason TEXT`,
  `ALTER TABLE dm_leads ADD COLUMN IF NOT EXISTS is_opted_out BOOLEAN NOT NULL DEFAULT FALSE`,
];

/** Returns true when every statement ran. Never throws. */
export async function ensureDmLeadsColumns(q: Queryable, log: Log = console): Promise<boolean> {
  try {
    for (const sql of DM_LEADS_ADD_COLUMN_SQL) await q.query(sql);
    log.log("[migration] dm_leads email/phone/lead_score/lead_score_reason/is_opted_out ensured");
    return true;
  } catch (e: any) {
    log.error("[migration] dm_leads column bootstrap FAILED (startup continues):", e?.message ?? e);
    return false;
  }
}

/** The columns that exist in the original table (migrations/0000 / commit 9e79cef). */
const BASE_COLUMNS = {
  id: dmLeads.id, clientId: dmLeads.clientId, name: dmLeads.name, instagramHandle: dmLeads.instagramHandle,
  status: dmLeads.status, notes: dmLeads.notes, lastContactAt: dmLeads.lastContactAt,
  followUpDate: dmLeads.followUpDate, source: dmLeads.source, createdAt: dmLeads.createdAt, updatedAt: dmLeads.updatedAt,
};

const UNDEFINED_COLUMN = "42703";

/**
 * Select all declared columns; if Postgres says a column is missing (42703), log loudly and re-select
 * only the original columns. The missing ones are filled with neutral values so the Leads tab renders.
 * Any other error is rethrown unchanged.
 */
export async function selectDmLeads(db: any, clientId: string | null, log: Log = console) {
  const run = (cols?: Record<string, any>) => {
    const q = cols ? db.select(cols).from(dmLeads) : db.select().from(dmLeads);
    return (clientId ? q.where(eq(dmLeads.clientId, clientId)) : q).orderBy(desc(dmLeads.updatedAt));
  };
  try {
    return await run();
  } catch (e: any) {
    if ((e?.code ?? e?.cause?.code) !== UNDEFINED_COLUMN) throw e;
    log.error("[dm-leads] dm_leads is missing a declared column; serving base columns only. Run the startup bootstrap / add_dm_advanced_v2.sql.", e?.message ?? e);
    const rows = await run(BASE_COLUMNS);
    return rows.map((r: any) => ({ ...r, email: null, phone: null, leadScore: null, leadScoreReason: null, isOptedOut: false }));
  }
}

/** Express handler factory for GET /api/dm/leads (kept identical to the previous inline handler). */
export function makeListDmLeadsHandler(getLeads: (clientId: string | null) => Promise<unknown>) {
  return async (req: any, res: any) => {
    try {
      const user = req.user as any;
      const clientId = req.query.clientId as string;
      let leads;
      if (user.role === "admin" && clientId) leads = await getLeads(clientId);
      else if (user.role === "admin") leads = await getLeads(null);
      else leads = await getLeads(user.id);
      return res.json(leads);
    } catch (err: any) { return res.status(500).json({ message: err.message }); }
  };
}
