/**
 * Cloudflare Turnstile verification for public auth and lead-form endpoints.
 * Token is read from body.turnstileToken (or the cf-turnstile-response header).
 * If TURNSTILE_SECRET_KEY is unset, verification is skipped (one warning at boot).
 */
import type { Request, Response, NextFunction } from "express";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function warnIfTurnstileDisabled() {
  if (!process.env.TURNSTILE_SECRET_KEY) {
    console.warn("[turnstile] TURNSTILE_SECRET_KEY is not set; bot verification is disabled on auth and lead forms.");
  }
}

export async function verifyTurnstile(req: Request, res: Response, next: NextFunction) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return next();

  const token = req.body?.turnstileToken ?? req.get("cf-turnstile-response");
  if (typeof token !== "string" || !token || token.length > 2048) {
    return res.status(400).json({ message: "Please complete the verification challenge." });
  }

  try {
    const body = new URLSearchParams({ secret, response: token });
    if (req.ip) body.set("remoteip", req.ip);
    const r = await fetch(SITEVERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(8000) });
    const data = (await r.json()) as { success?: boolean; "error-codes"?: string[] };
    if (!data.success) {
      return res.status(400).json({ message: "Verification failed. Please try again." });
    }
    if (req.body && typeof req.body === "object") delete req.body.turnstileToken;
    return next();
  } catch (err) {
    console.error("[turnstile] siteverify request failed:", (err as Error)?.message);
    return res.status(400).json({ message: "Verification failed. Please try again." });
  }
}
