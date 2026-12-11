// Pure builder for the GET /api/credits response (shape is a client contract).
import type { V2State } from "./billing/ledger";

const LEGACY_ALLOWANCE: Record<string, number> = { free: 20, starter: 100, growth: 250, pro: 500, elite: 99999 };

export function buildCreditsResponse(args: {
  balance: { monthlyCredits?: number | null; bonusCredits?: number | null } | null | undefined;
  transactions: unknown[];
  featureCosts: Record<string, number>;
  v2: V2State | null;
  plan: string | undefined;
}) {
  const { balance, transactions, featureCosts, v2, plan } = args;
  return {
    balance,
    transactions,
    featureCosts,
    planAllowance: v2 ? v2.monthlyAllowance : (LEGACY_ALLOWANCE[plan as string] ?? 20),
    billingModel: v2 ? "v2" : "legacy",
    billingV2: v2 ? { state: v2.state, planId: v2.planId, entitlement: v2.entitlement } : null,
    total: (balance?.monthlyCredits ?? 0) + (balance?.bonusCredits ?? 0),
  };
}
