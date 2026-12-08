// Charge/refund guard for POST /api/ai/full-script.
// Kept free of Express/storage imports so it can be unit tested with fakes.

export const SCRIPT_CREDIT_COST = 2;
export const MIN_SCRIPT_CHARS = 200;

export function isUsableScript(script: unknown): script is string {
  return typeof script === "string" && script.length > MIN_SCRIPT_CHARS;
}

/**
 * Wraps a refund so it runs at most once, however many failure paths reach it.
 * Resolves true only if this call performed a refund that succeeded. A refund that
 * throws is logged and not retried, so a failure is never refunded twice.
 */
export function createRefundOnce(
  refund: () => Promise<void>,
  onError: (e: unknown) => void = (e) => console.error("[full-script] refund failed:", e),
): () => Promise<boolean> {
  let attempted = false;
  return async () => {
    if (attempted) return false;
    attempted = true;
    try {
      await refund();
      return true;
    } catch (e) {
      onError(e);
      return false;
    }
  };
}

export type ScriptOutcome =
  | { ok: true; script: string }
  | { ok: false; error: string; refunded: boolean };

/**
 * Runs the generator. Success (a usable script) is never refunded. A throw or an
 * empty/too-short script triggers exactly one refund (via `refundOnce`, null when
 * nothing was charged, e.g. admins).
 */
export async function generateScriptWithRefund(opts: {
  generate: () => Promise<string>;
  refundOnce: (() => Promise<boolean>) | null;
  fallbackError?: string;
}): Promise<ScriptOutcome> {
  const fallback = opts.fallbackError || "Script generation failed";
  let script = "";
  let error = fallback;
  try {
    script = await opts.generate();
  } catch (e: any) {
    error = e?.message || fallback;
  }
  if (isUsableScript(script)) return { ok: true, script };
  const refunded = opts.refundOnce ? await opts.refundOnce() : false;
  return { ok: false, error, refunded };
}

export function withRefundNote(error: string, refunded: boolean, cost = SCRIPT_CREDIT_COST): string {
  if (!refunded) return error;
  return `${/[.!?]$/.test(error.trim()) ? error.trim() : error.trim() + "."} Your ${cost} credits were refunded.`;
}
