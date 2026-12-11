import type { Express, Request, Response } from "express";

/**
 * Reversible HIDE for survey responses (admin Responses page). Nothing is deleted:
 *  - the onboarding_surveys row is kept as is; hiding only stamps hidden_at + hide_batch_id
 *  - users.survey_completed (the person's onboarding state) is never touched
 *  - every hide operation gets its own batch id, so Undo restores exactly the rows that operation hid
 * A row already hidden is never re-stamped, so one operation can never take over another operation's rows.
 */
type Deps = {
  query: Query;
  requireAdmin: any;
  /** The shared list used by the Lead Heat Map and other admin views: every row, exactly as before hiding existed. */
  loadAll: () => Promise<any[]>;
};

export const SURVEY_HIDE_MAX_IDS = 500;

/**
 * Saving the onboarding survey again (the existing upsert) REPLACES the person's answers and date, so a resaved response
 * is a new response. It therefore comes back into view: hidden_at and hide_batch_id are cleared on conflict.
 * Everything else in this statement is unchanged from before hiding existed.
 */
const upsertSql = (withHide: boolean) => `INSERT INTO onboarding_surveys
         (user_id, awareness, field, fields, struggles, content_types, descriptor, experience, follower_count, monthly_revenue, primary_goal, platform, platforms, heard_about, instagram_link, youtube_link, monetization_models, weekly_time, answers)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (user_id) DO UPDATE SET
         awareness=EXCLUDED.awareness,
         field=EXCLUDED.field, fields=EXCLUDED.fields,
         struggles=EXCLUDED.struggles, content_types=EXCLUDED.content_types,
         descriptor=EXCLUDED.descriptor, experience=EXCLUDED.experience,
         follower_count=EXCLUDED.follower_count, monthly_revenue=EXCLUDED.monthly_revenue,
         primary_goal=EXCLUDED.primary_goal,
         platform=EXCLUDED.platform, platforms=EXCLUDED.platforms,
         heard_about=EXCLUDED.heard_about,
         instagram_link=EXCLUDED.instagram_link,
         youtube_link=EXCLUDED.youtube_link,
         monetization_models=EXCLUDED.monetization_models,
         weekly_time=EXCLUDED.weekly_time,
         answers=EXCLUDED.answers, completed_at=NOW()${withHide ? ",\n         hidden_at=NULL, hide_batch_id=NULL" : ""}
       RETURNING *`;

/** Both hide columns exist: the resave also clears hidden_at / hide_batch_id in the same atomic statement. */
export const ONBOARDING_SURVEY_UPSERT_SQL = upsertSql(true);
/** Original statement from before hiding existed. Used only while either hide column is missing. */
export const ONBOARDING_SURVEY_UPSERT_SQL_LEGACY = upsertSql(false);

type Query = (text: string, values?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }>;

/**
 * True only when BOTH hide columns exist. Positive answers are remembered; a negative answer is re-checked next time
 * (cheap catalog read, no loop), so a late migration is picked up without a restart. A failure of this query itself is
 * NOT swallowed: it propagates like any other database error.
 */
let columnsKnownReady = false;
export async function surveyHideColumnsReady(query: Query): Promise<boolean> {
  if (columnsKnownReady) return true;
  const r = await query(
    `SELECT count(*)::int AS n FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'onboarding_surveys' AND column_name IN ('hidden_at','hide_batch_id')`);
  columnsKnownReady = Number(r.rows[0]?.n) === 2;
  return columnsKnownReady;
}
/** Test hook: forget the remembered positive answer. */
export function resetSurveyHideColumnsCache() { columnsKnownReady = false; }

/** The upsert statement matching the table as it is right now. */
export async function chooseOnboardingSurveyUpsertSql(query: Query): Promise<string> {
  return (await surveyHideColumnsReady(query)) ? ONBOARDING_SURVEY_UPSERT_SQL : ONBOARDING_SURVEY_UPSERT_SQL_LEGACY;
}

export const SURVEY_HIDE_UNAVAILABLE_MESSAGE = "Hide and restore are not available yet: the database update for them has not finished. Responses are unchanged and onboarding is not affected.";

export function registerSurveyHideRoutes(app: Express, deps: Deps) {
  const { query, requireAdmin, loadAll } = deps;
  const fail = (res: Response, e: any, what: string) => { console.error(`[survey-hide] ${what} failed:`, e?.message); res.status(500).json({ message: `Could not ${what}.` }); };

  // Shared list (Lead Heat Map and every other consumer): ALL rows, hidden or not, same as before hiding existed.
  // Hiding is a Survey Responses page concern only, so it is not applied here.
  app.get("/api/admin/onboarding-surveys", requireAdmin, async (_req: Request, res: Response) => {
    try { res.json(await loadAll()); } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Survey Responses page only: visible responses (list and response calendar).
  // While the hide columns are missing nothing can be hidden, so the page gets every row instead of an error.
  app.get("/api/admin/onboarding-surveys/responses", requireAdmin, async (_req: Request, res: Response) => {
    try {
      const ready = await surveyHideColumnsReady(query);
      const r = await query(
        `SELECT os.*, u.name as user_name, u.email as user_email, u.phone as user_phone, u.plan as user_plan, u.created_at as user_created_at
         FROM onboarding_surveys os LEFT JOIN users u ON u.id = os.user_id
         ${ready ? "WHERE os.hidden_at IS NULL" : ""} ORDER BY os.completed_at DESC`);
      res.json(r.rows);
    } catch (e: any) { fail(res, e, "load survey responses"); }
  });

  // Admin-only, minimal metadata for the Restore control: one entry per hide operation that still has hidden rows.
  // Only an opaque batch id, a count and a timestamp. No names, emails or answers.
  app.get("/api/admin/onboarding-surveys/hidden-batches", requireAdmin, async (_req: Request, res: Response) => {
    try {
      if (!(await surveyHideColumnsReady(query))) return res.json({ available: false, message: SURVEY_HIDE_UNAVAILABLE_MESSAGE, batches: [] });
      const r = await query(
        `SELECT hide_batch_id AS "batchId", count(*)::int AS count, max(hidden_at) AS "hiddenAt"
         FROM onboarding_surveys WHERE hidden_at IS NOT NULL AND hide_batch_id IS NOT NULL
         GROUP BY hide_batch_id ORDER BY max(hidden_at) DESC LIMIT 50`);
      res.json({ available: true, batches: r.rows });
    } catch (e: any) { fail(res, e, "load hidden responses"); }
  });

  // Body: { userIds: string[] } hides those responses; { all: true } hides every currently visible response.
  app.post("/api/admin/onboarding-surveys/hide", requireAdmin, async (req: Request, res: Response) => {
    const b: any = req.body || {};
    const all = b.all === true;
    const ids = Array.isArray(b.userIds) ? b.userIds.filter((x: unknown) => typeof x === "string" && x) : [];
    if (all === (ids.length > 0)) return res.status(400).json({ message: "Send either userIds or all: true." });
    if (ids.length > SURVEY_HIDE_MAX_IDS) return res.status(400).json({ message: `Too many responses in one request (max ${SURVEY_HIDE_MAX_IDS}).` });
    try {
      if (!(await surveyHideColumnsReady(query))) return res.status(503).json({ message: SURVEY_HIDE_UNAVAILABLE_MESSAGE });
      const batch = (await query(`SELECT gen_random_uuid()::text AS id`)).rows[0].id as string;
      const r = all
        ? await query(`UPDATE onboarding_surveys SET hidden_at = now(), hide_batch_id = $1 WHERE hidden_at IS NULL RETURNING user_id`, [batch])
        : await query(`UPDATE onboarding_surveys SET hidden_at = now(), hide_batch_id = $1 WHERE hidden_at IS NULL AND user_id = ANY($2::varchar[]) RETURNING user_id`, [batch, ids]);
      if (!r.rows.length) return res.status(all ? 409 : 404).json({ message: all ? "There are no visible responses to hide." : "Response not found or already hidden." });
      res.json({ batchId: batch, hiddenCount: r.rows.length, userIds: r.rows.map(x => x.user_id) });
    } catch (e: any) { fail(res, e, "hide survey responses"); }
  });

  // Body: { batchId } restores exactly the rows that one hide operation hid.
  app.post("/api/admin/onboarding-surveys/unhide", requireAdmin, async (req: Request, res: Response) => {
    const batchId = (req.body || {}).batchId;
    if (typeof batchId !== "string" || !/^[0-9a-f-]{36}$/i.test(batchId)) return res.status(400).json({ message: "A valid batchId is required." });
    try {
      if (!(await surveyHideColumnsReady(query))) return res.status(503).json({ message: SURVEY_HIDE_UNAVAILABLE_MESSAGE });
      const r = await query(`UPDATE onboarding_surveys SET hidden_at = NULL, hide_batch_id = NULL WHERE hide_batch_id = $1 RETURNING user_id`, [batchId]);
      if (!r.rows.length) return res.status(404).json({ message: "Nothing to restore (already restored or unknown)." });
      res.json({ restoredCount: r.rows.length, userIds: r.rows.map(x => x.user_id) });
    } catch (e: any) { fail(res, e, "restore survey responses"); }
  });
}
