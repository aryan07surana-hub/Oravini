/** Run: npm test. No real database: every query is refused on a closed local port, so every section must read as unavailable, not 0. */
import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";

process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/none"; // closed port, nothing is contacted
test("overview-stats: failed queries are listed as unavailable instead of silently becoming 0", async () => {
  const { registerAdminOverviewRoutes } = await import("../server/routes/admin-overview");
  const { pool } = await import("../server/storage");
  const app = express(); registerAdminOverviewRoutes(app, (_q: any, _s: any, n: any) => n());
  const srv = app.listen(0, "127.0.0.1"); await new Promise(r => srv.once("listening", r));
  const res = await fetch(`http://127.0.0.1:${(srv.address() as any).port}/api/admin/overview-stats?tz=Asia/Dubai`);
  const body: any = await res.json();
  assert.ok(res.ok, "endpoint still answers");
  for (const k of ["signups", "trend", "members", "plans", "active", "email", "sms", "survey", "referrals", "nps", "unread", "digestSignups", "digestMessages", "digestCalls", "topMembers", "ai", "content", "mrr"]) assert.ok(body.unavailable.includes(k), `${k} listed as unavailable`);
  assert.equal(body.signupsThisMonth, 0, "legacy numeric field is still present for old clients");
  srv.close(); await pool.end().catch(() => {});
});
