import type { Express, Request, Response } from "express";

/**
 * Admin Users directory: EVERY account (any role), all-time, with a minimal explicit column list.
 * Not the client-only list: `role` is returned so the page can say how many are clients vs admins.
 * Never selected: password hash, google/facebook ids, avatar, survey answers or social links.
 * Survey status is tri-state so "never submitted" is not confused with "could not be read":
 *   submitted | not_submitted | unavailable (the survey lookup failed; users still load).
 */
type Query = (text: string, values?: any[]) => Promise<{ rows: any[] }>;
type Deps = { query: Query; requireAdmin: any };

export type DirectoryRow = {
  id: string; name: string; email: string; phone: string | null; phoneVerified: boolean;
  role: string; plan: string; planConfirmed: boolean; surveyCompleted: boolean;
  surveyStatus: "submitted" | "not_submitted" | "unavailable";
  field: string | null; followerCount: string | null; createdAt: string | null;
};

export function registerUsersDirectoryRoutes(app: Express, { query, requireAdmin }: Deps) {
  app.get("/api/admin/users-directory", requireAdmin, async (_req: Request, res: Response) => {
    let users: any[];
    try {
      users = (await query(
        `SELECT id, name, email, phone, phone_verified, role, plan, plan_confirmed, survey_completed, created_at
           FROM users ORDER BY created_at DESC NULLS LAST, id`)).rows;
    } catch (e: any) {
      console.error("[users-directory] users query failed:", e?.message);
      return res.status(500).json({ message: "Could not load users." });
    }
    // Secondary lookup, isolated: a failure here must not hide the accounts, and must not read as "not submitted".
    let surveys: Map<string, { field: string | null; follower_count: string | null }> | null = null;
    try {
      const r = await query(`SELECT user_id, field, follower_count FROM onboarding_surveys`);
      surveys = new Map(r.rows.map(s => [s.user_id, s]));
    } catch (e: any) {
      console.error("[users-directory] survey lookup failed:", e?.message);
    }
    const rows: DirectoryRow[] = users.map(u => {
      const s = surveys?.get(u.id);
      return {
        id: u.id, name: u.name, email: u.email, phone: u.phone ?? null, phoneVerified: !!u.phone_verified,
        role: u.role, plan: u.plan, planConfirmed: !!u.plan_confirmed, surveyCompleted: !!u.survey_completed,
        surveyStatus: !surveys ? "unavailable" : (s || u.survey_completed) ? "submitted" : "not_submitted",
        field: s?.field ?? null, followerCount: s?.follower_count ?? null,
        createdAt: u.created_at ? new Date(u.created_at).toISOString() : null,
      };
    });
    const byRole: Record<string, number> = {};
    for (const r of rows) byRole[r.role] = (byRole[r.role] || 0) + 1;
    res.json({ total: rows.length, byRole, surveyAvailable: !!surveys, rows });
  });
}
