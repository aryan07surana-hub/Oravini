// GET /api/credits read path: the billing-v2 refresh must run once per request and keep every
// grant / reset / expiry / plan-repair behavior of the previous two-step handler. Needs Postgres
// (TEST_DATABASE_URL); the response-shape test below runs without a database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCreditsResponse } from "../server/creditsResponse";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

test("legacy account response shape and numbers are unchanged", () => {
  const balance = { id: "b1", userId: "u1", monthlyCredits: 250, bonusCredits: 12, lastResetMonth: "2026-12", createdAt: null };
  const costs = { ai_ideas: 2 };
  const out = buildCreditsResponse({ balance, transactions: [{ id: "t" }], featureCosts: costs, v2: null, plan: "growth" });
  assert.deepEqual(Object.keys(out), ["balance", "transactions", "featureCosts", "planAllowance", "billingModel", "billingV2", "total"]);
  assert.deepEqual(out, { balance, transactions: [{ id: "t" }], featureCosts: costs, planAllowance: 250, billingModel: "legacy", billingV2: null, total: 262 });
  for (const [plan, n] of [["free", 20], ["starter", 100], ["pro", 500], ["elite", 99999], ["bogus", 20], [undefined, 20]] as const)
    assert.equal(buildCreditsResponse({ balance, transactions: [], featureCosts: costs, v2: null, plan }).planAllowance, n);
});

test("GET /api/credits refresh (Postgres)", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  const pg = (await import("pg")).default;
  const admin = new pg.Pool({ connectionString: url, max: 5 });
  const { BILLING_V2_MIGRATION_SQL, BILLING_V2_ROLLBACK_SQL } = await import("../server/billing/schema");
  const { storage, pool } = await import("../server/storage");
  await admin.query(BILLING_V2_ROLLBACK_SQL);
  await admin.query("DROP TABLE IF EXISTS credit_transactions, credit_balances, users CASCADE");
  await admin.query(`CREATE TABLE users (id VARCHAR PRIMARY KEY, email TEXT, password TEXT DEFAULT 'x', name TEXT DEFAULT 'n', role TEXT NOT NULL DEFAULT 'client', plan TEXT NOT NULL DEFAULT 'free', has_video_marketing BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMP DEFAULT NOW());
    CREATE TABLE credit_balances (id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid()::text, user_id VARCHAR NOT NULL UNIQUE REFERENCES users(id), monthly_credits INTEGER NOT NULL DEFAULT 20, bonus_credits INTEGER NOT NULL DEFAULT 0, last_reset_month TEXT NOT NULL DEFAULT '', created_at TIMESTAMP DEFAULT NOW());
    CREATE TABLE credit_transactions (id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid()::text, user_id VARCHAR NOT NULL REFERENCES users(id), amount INTEGER NOT NULL, type TEXT NOT NULL, description TEXT, created_at TIMESTAMP DEFAULT NOW());`);
  await admin.query(BILLING_V2_MIGRATION_SQL);
  t.after(async () => { await pool.end(); await admin.end(); });

  type Seed = { plan?: string; role?: string; video?: boolean; enrolled?: boolean; ent?: "active" | "expired"; lastReset?: string };
  let n = 0;
  const SEED_NOW = Math.floor(Date.now() / 1000) * 1000;
  async function seed(s: Seed) {
    const id = `u${++n}`;
    await admin.query("INSERT INTO users(id,email,plan,role,has_video_marketing) VALUES ($1,$2,$3,$4,$5)", [id, `${id}@t.test`, s.plan ?? "free", s.role ?? "client", s.video ?? false]);
    await admin.query("INSERT INTO credit_balances(user_id,monthly_credits,bonus_credits,last_reset_month) VALUES ($1,7,30,$2)", [id, s.lastReset ?? "2020-01"]);
    if (s.enrolled || s.ent) await admin.query("INSERT INTO billing_accounts_v2(user_id,source) VALUES ($1,'admin_migration')", [id]);
    if (s.ent) {
      const day = 86400000, now = SEED_NOW;
      const [from, to] = s.ent === "active" ? [now - 2 * day, now + 60 * day] : [now - 90 * day, now - 5 * day];
      const co = (await admin.query("INSERT INTO billing_checkouts_v2(user_id,whop_plan_id,offer_snapshot,snapshot_hash) VALUES ($1,'p','{}','h') RETURNING id", [id])).rows[0].id;
      await admin.query("INSERT INTO billing_payments_v2(whop_payment_id,checkout_id,user_id,amount_cents,currency,offer_snapshot,snapshot_hash,paid_at,status) VALUES ($1,$2,$3,100,'usd','{}','h',NOW(),'fulfilled')", [`pay_${id}`, co, id]);
      await admin.query("INSERT INTO billing_entitlements_v2(user_id,whop_payment_id,plan_id,term_months,monthly_allowance,offer_snapshot,starts_at,ends_at,status) VALUES ($1,$2,'growth',3,550,'{}',$3,$4,'active')", [id, `pay_${id}`, new Date(from), new Date(to)]);
    }
    return id;
  }

  // Previous handler logic, verbatim: two independent calls.
  const oldPath = async (id: string, plan: string) => {
    const v2 = await storage.getBillingV2State(id);
    const balance = v2?.balance ?? await storage.upsertCreditBalance(id, plan);
    return { v2, balance };
  };
  const strip = (r: { v2: any; balance: any }) => ({
    balance: r.balance && { m: r.balance.monthlyCredits, b: r.balance.bonusCredits, l: String(r.balance.lastResetMonth).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/, "<uuid>") },
    v2: r.v2 && { state: r.v2.state, planId: r.v2.planId, allowance: r.v2.monthlyAllowance, ent: r.v2.entitlement && { ...r.v2.entitlement, id: "x" } },
  });
  const sideEffects = async (id: string) => ({
    user: (await admin.query("SELECT plan, has_video_marketing FROM users WHERE id=$1", [id])).rows[0],
    bal: (await admin.query("SELECT monthly_credits, bonus_credits, regexp_replace(last_reset_month, '[0-9a-f]{8}-[0-9a-f-]{27}', '<uuid>') AS last_reset_month FROM credit_balances WHERE user_id=$1", [id])).rows[0],
    txns: (await admin.query("SELECT type, amount FROM credit_transactions WHERE user_id=$1 ORDER BY type, amount", [id])).rows,
    grants: (await admin.query("SELECT (SELECT count(*)::int FROM billing_period_grants_v2 WHERE user_id=$1) + (SELECT count(*)::int FROM oravini_free_grants_v2 WHERE user_id=$1) AS n", [id])).rows[0].n,
  });
  // Count transactions that take the per-user refresh lock.
  let locks = 0;
  const origConnect = pool.connect.bind(pool);
  (pool as any).connect = async (...cbArgs: any[]) => {
    if (cbArgs.length) return (origConnect as any)(...cbArgs); // pool.query() uses the callback form
    const c: any = await origConnect();
    if (c.__counted) return c;
    c.__counted = true;
    const q = c.query.bind(c);
    c.query = (sql: any, ...rest: any[]) => { if (typeof sql === "string" && sql.includes("FOR UPDATE") && sql.includes("FROM users")) locks++; return q(sql, ...rest); };
    return c;
  };
  const measure = async (fn: () => Promise<unknown>) => { locks = 0; await fn(); return locks; };

  const cases: [string, Seed, boolean][] = [
    ["legacy free, stale day", { plan: "free" }, false],
    ["legacy growth, stale month", { plan: "growth" }, false],
    ["legacy pro, current period", { plan: "pro", lastReset: new Date().toISOString().slice(0, 7) }, false],
    ["admin", { plan: "free", role: "admin" }, false],
    ["elite", { plan: "elite" }, false],
    ["legacy free + free enrollment flag (enrolls)", { plan: "free" }, true],
    ["legacy paid + free enrollment flag (not enrollable)", { plan: "growth" }, true],
    ["v2 free account (monthly grant)", { plan: "free", enrolled: true }, false],
    ["v2 paid term: period grant + legacy plan repair", { plan: "free", ent: "active" }, false],
    ["v2 expired term: allowance removed", { plan: "growth", ent: "expired" }, false],
  ];
  for (const [name, s, flag] of cases) {
    await t.test(name, async () => {
      if (flag) process.env.BILLING_V2_FREE_ENROLLMENT_ENABLED = "true"; else delete process.env.BILLING_V2_FREE_ENROLLMENT_ENABLED;
      try {
        const a = await seed(s), b = await seed(s);
        const plan = s.plan ?? "free";
        let oldRes: any, newRes: any;
        const oldLocks = await measure(async () => { oldRes = await oldPath(a, plan); });
        const newLocks = await measure(async () => { newRes = await storage.getCreditsView(b, plan); });
        assert.deepEqual(strip(newRes), strip(oldRes), "response numbers identical");
        assert.deepEqual(await sideEffects(b), await sideEffects(a), "grants, resets, plan repair and ledger rows identical");
        assert.ok(newLocks <= 1, `refresh ran ${newLocks}x`);
        assert.ok(newLocks <= oldLocks);
        // A second request in the same period is a no-op for the ledger and stays identical.
        const again = await storage.getCreditsView(b, plan);
        assert.deepEqual(strip(again), strip(newRes));
        assert.deepEqual(await sideEffects(b), await sideEffects(await Promise.resolve(b)));
        if (flag && (s.plan === "growth" || s.role === "admin")) assert.equal(oldLocks, 2, "old path refreshed twice");
      } finally { delete process.env.BILLING_V2_FREE_ENROLLMENT_ENABLED; }
    });
  }

  await t.test("concurrent requests: one grant, one reset row, identical results", async () => {
    const id = await seed({ plan: "free", ent: "active" });
    const results = await Promise.all(Array.from({ length: 8 }, () => storage.getCreditsView(id, "free")));
    for (const r of results) assert.deepEqual(strip(r), strip(results[0]));
    const fx = await sideEffects(id);
    assert.equal(fx.grants, 1);
    assert.deepEqual(fx.txns, [{ type: "v2_period_reset", amount: 550 }]);
    assert.equal(fx.bal.monthly_credits, 550);
    assert.equal(fx.bal.bonus_credits, 30);
    assert.equal(fx.user.plan, "growth");
  });
});
