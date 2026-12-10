import type { Express, Request, Response } from "express";
import { pool } from "../storage";

/** Validate an IANA zone by asking Postgres; falls back to UTC. */
async function safeTz(tz: unknown): Promise<string> {
  if (typeof tz !== "string" || !/^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+){0,2}$/.test(tz)) return "UTC";
  try {
    await pool.query(`SELECT now() AT TIME ZONE $1`, [tz]);
    return tz;
  } catch {
    return "UTC";
  }
}

const tableExists = async (name: string) => {
  const r = await pool.query(`SELECT to_regclass($1) IS NOT NULL AS ok`, [`public.${name}`]);
  return !!r.rows[0]?.ok;
};

export function registerAdminGrowthRoutes(app: Express, requireAdmin: any) {
  /**
   * Lead calendar: one row per day with how many people signed up, finished the survey
   * and (for the selected month) who they were with their key answers.
   * GET /api/admin/lead-calendar?month=YYYY-MM&tz=Europe/Prague
   */
  app.get("/api/admin/lead-calendar", requireAdmin, async (req: Request, res: Response) => {
    try {
      const month = typeof req.query.month === "string" && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : new Date().toISOString().slice(0, 7);
      const tz = await safeTz(req.query.tz);
      const start = `${month}-01`;
      const users = await pool.query(
        `SELECT u.id, u.name, u.email, u.phone, u.plan, u.survey_completed,
                to_char((u.created_at AT TIME ZONE 'UTC') AT TIME ZONE $2, 'YYYY-MM-DD') AS day,
                u.created_at,
                os.field, os.descriptor, os.follower_count, os.monthly_revenue, os.primary_goal,
                os.answers->>'eliteInterest' AS elite_interest
           FROM users u
           LEFT JOIN onboarding_surveys os ON os.user_id = u.id
          WHERE u.role = 'client'
            AND ((u.created_at AT TIME ZONE 'UTC') AT TIME ZONE $2) >= $1::date
            AND ((u.created_at AT TIME ZONE 'UTC') AT TIME ZONE $2) <  ($1::date + INTERVAL '1 month')
          ORDER BY u.created_at DESC`,
        [start, tz],
      );
      const days: Record<string, { signups: number; surveys: number; hot: number; leads: any[] }> = {};
      for (const r of users.rows) {
        const d = (days[r.day] ??= { signups: 0, surveys: 0, hot: 0, leads: [] });
        d.signups++;
        if (r.survey_completed) d.surveys++;
        if (r.elite_interest === "yes") d.hot++;
        d.leads.push({
          id: r.id, name: r.name, email: r.email, phone: r.phone, plan: r.plan,
          surveyCompleted: !!r.survey_completed, field: r.field, descriptor: r.descriptor,
          followers: r.follower_count, revenue: r.monthly_revenue, goal: r.primary_goal,
          eliteInterest: r.elite_interest, createdAt: r.created_at,
        });
      }
      res.json({ month, tz, total: users.rows.length, days });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  /**
   * Growth + money dashboard for Elite Members: signups, plans and Whop revenue.
   * Revenue comes from verified Whop payments recorded by billing v2 (billing_payments_v2).
   */
  app.get("/api/admin/growth-summary", requireAdmin, async (req: Request, res: Response) => {
    try {
      const tz = await safeTz(req.query.tz);
      const q = (text: string, v: any[] = []) => pool.query(text, v).then(r => r.rows).catch(() => []);

      const [counts, trend, plans, surveyRate] = await Promise.all([
        q(`SELECT
             COUNT(*) FILTER (WHERE ((created_at AT TIME ZONE 'UTC') AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date)::int AS today,
             COUNT(*) FILTER (WHERE created_at >= now() - INTERVAL '7 days')::int AS last7,
             COUNT(*) FILTER (WHERE created_at >= now() - INTERVAL '30 days')::int AS last30,
             COUNT(*) FILTER (WHERE created_at >= now() - INTERVAL '60 days' AND created_at < now() - INTERVAL '30 days')::int AS prev30,
             COUNT(*)::int AS total
           FROM users WHERE role = 'client'`, [tz]),
        q(`SELECT to_char(d.day, 'YYYY-MM-DD') AS day, COALESCE(COUNT(u.id),0)::int AS signups
           FROM generate_series((now() AT TIME ZONE $1)::date - 29, (now() AT TIME ZONE $1)::date, '1 day') AS d(day)
           LEFT JOIN users u ON u.role='client' AND ((u.created_at AT TIME ZONE 'UTC') AT TIME ZONE $1)::date = d.day
           GROUP BY d.day ORDER BY d.day`, [tz]),
        q(`SELECT plan::text AS plan, COUNT(*)::int AS count FROM users WHERE role='client' GROUP BY plan ORDER BY count DESC`),
        q(`SELECT COUNT(*) FILTER (WHERE survey_completed)::int AS done, COUNT(*)::int AS total FROM users WHERE role='client'`),
      ]);

      // ── Whop revenue ────────────────────────────────────────────────────────
      let revenue: any = { connected: false };
      if (await tableExists("billing_payments_v2")) {
        const [sum, daily, byPlan, recent] = await Promise.all([
          q(`SELECT
               COALESCE(SUM(amount_cents) FILTER (WHERE status IN ('fulfilled','needs_review')),0)::bigint AS gross_cents,
               COALESCE(SUM(amount_cents) FILTER (WHERE status IN ('fulfilled','needs_review') AND (paid_at AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date),0)::bigint AS today_cents,
               COALESCE(SUM(amount_cents) FILTER (WHERE status IN ('fulfilled','needs_review') AND paid_at >= now() - INTERVAL '7 days'),0)::bigint AS last7_cents,
               COALESCE(SUM(amount_cents) FILTER (WHERE status IN ('fulfilled','needs_review') AND paid_at >= now() - INTERVAL '30 days'),0)::bigint AS last30_cents,
               COALESCE(SUM(amount_cents) FILTER (WHERE status IN ('fulfilled','needs_review') AND paid_at >= date_trunc('month', now())),0)::bigint AS month_cents,
               COALESCE(SUM(amount_cents) FILTER (WHERE status IN ('refunded','disputed')),0)::bigint AS refunded_cents,
               COUNT(*) FILTER (WHERE status IN ('fulfilled','needs_review'))::int AS payments,
               COUNT(DISTINCT user_id) FILTER (WHERE status IN ('fulfilled','needs_review'))::int AS customers,
               COUNT(*) FILTER (WHERE status = 'needs_review')::int AS needs_review
             FROM billing_payments_v2`, [tz]),
          q(`SELECT to_char(d.day,'YYYY-MM-DD') AS day, COALESCE(SUM(p.amount_cents),0)::bigint AS cents
             FROM generate_series((now() AT TIME ZONE $1)::date - 29, (now() AT TIME ZONE $1)::date, '1 day') AS d(day)
             LEFT JOIN billing_payments_v2 p ON p.status IN ('fulfilled','needs_review') AND (p.paid_at AT TIME ZONE $1)::date = d.day
             GROUP BY d.day ORDER BY d.day`, [tz]),
          q(`SELECT COALESCE(offer_snapshot->>'planId','unknown') AS plan, COUNT(*)::int AS payments, SUM(amount_cents)::bigint AS cents
             FROM billing_payments_v2 WHERE status IN ('fulfilled','needs_review') GROUP BY 1 ORDER BY cents DESC`),
          q(`SELECT p.whop_payment_id, p.amount_cents, p.currency, p.status, p.paid_at,
                    COALESCE(p.offer_snapshot->>'planId','unknown') AS plan, (p.offer_snapshot->>'termMonths') AS term_months,
                    u.name, u.email
               FROM billing_payments_v2 p LEFT JOIN users u ON u.id = p.user_id
              ORDER BY p.paid_at DESC LIMIT 12`),
        ]);
        // Read-only totals for original verified charges, grouped by currency.
        // Reversal tombstones may have a synthetic paid_at and are not receipts.
        const monthly = await pool.query(
          `WITH bounds AS (
             SELECT date_trunc('month', now() AT TIME ZONE $1) AS month_start
           ), paid AS (
             SELECT p.*, lower(p.currency) AS currency_code
               FROM billing_payments_v2 p CROSS JOIN bounds b
              WHERE p.paid_at >= (b.month_start AT TIME ZONE $1)
                AND p.paid_at < ((b.month_start + INTERVAL '1 month') AT TIME ZONE $1)
                AND p.paid_at <= now()
                AND COALESCE(p.review_reason, '') NOT LIKE 'reversal-before-fulfillment:%'
                AND p.status IN ('fulfilled','needs_review','refunded','disputed')
           ), currency_totals AS (
             SELECT currency_code AS currency, SUM(amount_cents)::bigint AS "grossCents",
                    COUNT(*)::int AS payments
               FROM paid GROUP BY currency_code ORDER BY currency_code
           ), latest AS (
             SELECT p.whop_payment_id AS id, p.amount_cents AS "amountCents", p.currency_code AS currency,
                    p.status, p.paid_at AS "paidAt", u.name, u.email
               FROM paid p LEFT JOIN users u ON u.id = p.user_id
              ORDER BY p.paid_at DESC, p.whop_payment_id LIMIT 12
           )
           SELECT to_char(b.month_start, 'YYYY-MM') AS month,
                  COALESCE((SELECT json_agg(t ORDER BY t.currency) FROM currency_totals t), '[]'::json) AS totals,
                  COALESCE((SELECT json_agg(l ORDER BY l."paidAt" DESC, l.id) FROM latest l), '[]'::json) AS recent
             FROM bounds b`, [tz],
        ).then(result => result.rows[0]).catch(() => undefined);
        const s = sum[0] || {};
        const n = (v: any) => Number(v || 0);
        revenue = {
          connected: true,
          monthly,
          currency: recent[0]?.currency || "usd",
          grossCents: n(s.gross_cents), todayCents: n(s.today_cents), last7Cents: n(s.last7_cents),
          last30Cents: n(s.last30_cents), monthCents: n(s.month_cents), refundedCents: n(s.refunded_cents),
          payments: n(s.payments), customers: n(s.customers), needsReview: n(s.needs_review),
          daily: daily.map((r: any) => ({ day: r.day, cents: n(r.cents) })),
          byPlan: byPlan.map((r: any) => ({ plan: r.plan, payments: n(r.payments), cents: n(r.cents) })),
          recent: recent.map((r: any) => ({
            id: r.whop_payment_id, amountCents: n(r.amount_cents), currency: r.currency, status: r.status,
            paidAt: r.paid_at, plan: r.plan, termMonths: r.term_months ? Number(r.term_months) : null,
            name: r.name, email: r.email,
          })),
        };
      }

      const c = counts[0] || {};
      res.json({
        tz,
        signups: { today: c.today || 0, last7: c.last7 || 0, last30: c.last30 || 0, prev30: c.prev30 || 0, total: c.total || 0, trend },
        plans,
        survey: { done: surveyRate[0]?.done || 0, total: surveyRate[0]?.total || 0 },
        revenue,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  /**
   * Every client (all plans, with or without a survey) joined to their onboarding answers.
   * Same column names as /api/admin/onboarding-surveys so the lead-heat scorer can read both.
   */
  app.get("/api/admin/all-clients", requireAdmin, async (_req: Request, res: Response) => {
    try {
      const r = await pool.query(
        `SELECT u.id AS user_id, u.name AS user_name, u.email AS user_email, u.phone AS user_phone,
                u.plan AS user_plan, u.created_at AS user_created_at, u.survey_completed, u.plan_confirmed,
                os.awareness, os.field, os.fields, os.struggles, os.content_types, os.descriptor, os.experience,
                os.follower_count, os.monthly_revenue, os.primary_goal, os.platform, os.platforms, os.heard_about,
                os.instagram_link, os.youtube_link, os.monetization_models, os.weekly_time, os.answers, os.completed_at
           FROM users u
           LEFT JOIN onboarding_surveys os ON os.user_id = u.id
          WHERE u.role = 'client'
          ORDER BY u.created_at DESC`,
      );
      res.json(r.rows);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });
}
