// Production wiring for the creator workflow (kept separate so tests never import providers).
import { pool, storage } from "./storage";
import { aiChat } from "./aiService";
import { extractYouTubeChannelId, getYouTubeChannelStats } from "./youtube";
import { SCRIPT_CREDIT_COST } from "./scriptCredits";
import type { CreatorDeps, Db } from "./creatorWorkflow";

export function creatorDeps(extra: { scanInstagram?: (item: any) => Promise<void> } = {}): CreatorDeps {
  return {
    db: pool,
    scanInstagram: extra.scanInstagram,
    async tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const r = await fn(c);
        await c.query("COMMIT");
        return r;
      } catch (e) {
        await c.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        c.release();
      }
    },
    youtube: {
      extractChannelRef: (u) => extractYouTubeChannelId(u),
      getChannelStats: (ref) => getYouTubeChannelStats(ref),
    },
    // Identical ledger calls, cost and descriptions to POST /api/ai/full-script.
    billing: {
      deduct: (u) => storage.deductCredits(u.id, SCRIPT_CREDIT_COST, "ai_coach", "AI Script / Coach generation", u.plan || "free"),
      refund: (u) => storage.refundCredits(u.id, SCRIPT_CREDIT_COST, "ai_coach", "AI Script / Coach generation (AI failed)", u.plan || "free"),
    },
    writeDraft: (system, user) => aiChat(system, user, { maxTokens: 1200, temperature: 0.5 } as any),
  };
}
