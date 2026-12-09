import type { Express, Request, Response } from "express";
import { storage } from "../storage";
import { aiChatJson } from "../aiService";

/**
 * Credit charge for one ad-copy generation.
 *
 * DISABLED (0). Flipping this to 2 awaits the user's explicit approval of a price.
 * While it is 0 the deduction call is skipped entirely: no balance read, no write.
 */
export const AD_COPY_CHARGE_CREDITS = 0;

/** Max successful generations per user per UTC calendar day while the credit charge is disabled. */
export const AD_COPY_DAILY_CAP = 20;

// Meta-style field limits enforced on the model output.
export const AD_COPY_LIMITS = {
  primaryText: 125,
  headline: 40,
  description: 30,
  cta: 25,
} as const;

export const AD_COPY_COUNTS = { primaryTexts: 3, headlines: 3, descriptions: 2 } as const;

const FIELD_MAX = { product: 300, audience: 300, goal: 300, offer: 200, tone: 100 } as const;

export interface AdCopyInput {
  product: string;
  audience: string;
  goal: string;
  offer?: string;
  tone?: string;
}

export interface AdCopyResult {
  primaryTexts: string[];
  headlines: string[];
  descriptions: string[];
  cta: string;
}

export type ValidationResult = { ok: true; value: AdCopyInput } | { ok: false; message: string };

/** Validate and trim the request body. Pure. */
export function validateAdCopyInput(body: any): ValidationResult {
  const b = body && typeof body === "object" ? body : {};
  const out: Record<string, string> = {};
  for (const key of ["product", "audience", "goal"] as const) {
    const v = b[key];
    if (typeof v !== "string" || !v.trim()) return { ok: false, message: `${key} is required` };
    if (v.trim().length > FIELD_MAX[key]) return { ok: false, message: `${key} must be ${FIELD_MAX[key]} characters or fewer` };
    out[key] = v.trim();
  }
  for (const key of ["offer", "tone"] as const) {
    const v = b[key];
    if (v === undefined || v === null || v === "") continue;
    if (typeof v !== "string") return { ok: false, message: `${key} must be a string` };
    if (v.trim().length > FIELD_MAX[key]) return { ok: false, message: `${key} must be ${FIELD_MAX[key]} characters or fewer` };
    if (v.trim()) out[key] = v.trim();
  }
  return { ok: true, value: out as unknown as AdCopyInput };
}

/** Cut to `max` characters on a word boundary where possible. Pure. */
export function clampText(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  const base = lastSpace >= Math.floor(max * 0.5) ? cut.slice(0, lastSpace) : cut;
  return base.replace(/[\s,;:\-–—]+$/, "");
}

function takeStrings(v: unknown, count: number, max: number): string[] | null {
  if (!Array.isArray(v)) return null;
  const items = v
    .filter((x): x is string => typeof x === "string")
    .map((x) => clampText(x, max))
    .filter(Boolean);
  return items.length >= count ? items.slice(0, count) : null;
}

/**
 * Parse the model's JSON output into the response shape, enforcing counts and
 * character limits. Returns null when the output is unusable. Pure.
 */
export function parseAdCopyResult(raw: unknown): AdCopyResult | null {
  let data: any = raw;
  if (typeof raw === "string") {
    try { data = JSON.parse(raw); } catch { return null; }
  }
  if (!data || typeof data !== "object") return null;
  const primaryTexts = takeStrings(data.primaryTexts, AD_COPY_COUNTS.primaryTexts, AD_COPY_LIMITS.primaryText);
  const headlines = takeStrings(data.headlines, AD_COPY_COUNTS.headlines, AD_COPY_LIMITS.headline);
  const descriptions = takeStrings(data.descriptions, AD_COPY_COUNTS.descriptions, AD_COPY_LIMITS.description);
  const cta = typeof data.cta === "string" ? clampText(data.cta, AD_COPY_LIMITS.cta) : "";
  if (!primaryTexts || !headlines || !descriptions || !cta) return null;
  return { primaryTexts, headlines, descriptions, cta };
}

export interface BrandVoiceLike {
  tone?: string | null;
  sentenceStructure?: string | null;
  punctuationStyle?: string | null;
  perspective?: string | null;
  voiceFingerprint?: string | null;
  uniquePatterns?: string[] | null;
}

/**
 * Inline brand-voice block, same fields and wording as the one in
 * contentAnalysis.buildTrainingPrompt.
 * TODO: replace with getBrandVoiceContext(userId) from server/brandVoice.ts once PR #128
 * (feat/brand-voice-auto) is merged into this branch's base.
 */
export function buildBrandVoiceBlock(bv: BrandVoiceLike | null | undefined): string {
  if (!bv) return "";
  let block = `BRAND VOICE (match this EXACTLY):\n`;
  block += `Tone: ${bv.tone}\n`;
  block += `Sentence structure: ${bv.sentenceStructure}\n`;
  block += `Punctuation style: ${bv.punctuationStyle}\n`;
  block += `Perspective: ${bv.perspective}\n`;
  block += `Voice fingerprint: ${bv.voiceFingerprint}\n`;
  if ((bv.uniquePatterns ?? []).length > 0) {
    block += `Unique patterns: ${(bv.uniquePatterns ?? []).join(", ")}\n`;
  }
  return block;
}

export function buildAdCopyPrompts(input: AdCopyInput, brandVoiceBlock: string): { system: string; user: string } {
  const system = [
    "You write Meta (Facebook/Instagram) ad copy. Respond with a single JSON object and nothing else.",
    "JSON shape: {\"primaryTexts\": string[3], \"headlines\": string[3], \"descriptions\": string[2], \"cta\": string}.",
    `Hard limits (characters): primaryTexts <= ${AD_COPY_LIMITS.primaryText}, headlines <= ${AD_COPY_LIMITS.headline}, descriptions <= ${AD_COPY_LIMITS.description}, cta <= ${AD_COPY_LIMITS.cta}.`,
    "Make the three primary texts take different angles. The cta is a short button-style label (e.g. Learn More, Shop Now, Sign Up).",
    "Use only the facts the user supplies. Do not invent statistics, testimonials, guarantees, prices or results. Do not address the reader's personal attributes (health, finances, ethnicity and similar).",
    brandVoiceBlock ? `\n${brandVoiceBlock}` : "",
  ].join("\n");
  const lines = [
    `Product: ${input.product}`,
    `Audience: ${input.audience}`,
    `Goal: ${input.goal}`,
    input.offer ? `Offer: ${input.offer}` : "",
    input.tone ? `Tone: ${input.tone}` : "",
  ].filter(Boolean);
  return { system, user: lines.join("\n") };
}

export interface DailyCap {
  /** Reserve one slot for the user today. Returns false when the cap is reached. */
  tryReserve(userId: string): boolean;
  /** Give back a slot reserved today (a failed generation does not count). */
  release(userId: string): void;
  /** Seconds until the next UTC midnight. */
  secondsUntilReset(): number;
}

const utcDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * In-process per-user counter keyed by UTC calendar day.
 * Resets on server restart and is per instance (not shared across processes).
 */
export function createDailyCap(limit: number = AD_COPY_DAILY_CAP, now: () => Date = () => new Date()): DailyCap {
  const counts = new Map<string, { day: string; count: number }>();
  return {
    tryReserve(userId) {
      const day = utcDay(now());
      if (counts.size > 10000) for (const [k, v] of counts) if (v.day !== day) counts.delete(k);
      const e = counts.get(userId);
      if (!e || e.day !== day) { counts.set(userId, { day, count: 1 }); return limit > 0; }
      if (e.count >= limit) return false;
      e.count++;
      return true;
    },
    release(userId) {
      const e = counts.get(userId);
      if (e && e.day === utcDay(now()) && e.count > 0) e.count--;
    },
    secondsUntilReset() {
      const n = now();
      const next = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1);
      return Math.max(1, Math.ceil((next - n.getTime()) / 1000));
    },
  };
}

const defaultCap = createDailyCap();

export interface AdCopyDeps {
  getBrandVoiceProfile: (userId: string) => Promise<BrandVoiceLike | undefined | null>;
  generateJson: (system: string, user: string) => Promise<string>;
  deductCredits: typeof storage.deductCredits;
  refundCredits: typeof storage.refundCredits;
  /** Daily generation cap; defaults to the shared in-process one. */
  dailyCap?: DailyCap;
}

const defaultDeps: AdCopyDeps = {
  getBrandVoiceProfile: (userId) => storage.getBrandVoiceProfile(userId),
  generateJson: (system, user) => aiChatJson(system, user, { maxTokens: 1200, temperature: 0.8 }),
  deductCredits: (...args) => storage.deductCredits(...args),
  refundCredits: (...args) => storage.refundCredits(...args),
};

/** `chargeCredits` defaults to the server constant; only tests pass another value. */
export function createAdCopyHandler(deps: AdCopyDeps = defaultDeps, chargeCredits: number = AD_COPY_CHARGE_CREDITS) {
  return async (req: Request, res: Response) => {
    try {
      const parsed = validateAdCopyInput(req.body);
      if (!parsed.ok) return res.status(400).json({ message: parsed.message });

      const user = req.user as any;
      let charged = false;

      // Daily cap (admins included). Reserved before the model call, released if generation fails.
      const cap = deps.dailyCap ?? defaultCap;
      if (!cap.tryReserve(user.id)) {
        res.setHeader("Retry-After", String(cap.secondsUntilReset()));
        return res.status(429).json({ message: `Daily limit reached: ${AD_COPY_DAILY_CAP} ad copy generations per day. It resets at midnight UTC.`, dailyLimitReached: true });
      }
      let completed = false;
      try {

        // Credit charge: skipped entirely while AD_COPY_CHARGE_CREDITS is 0.
        if (chargeCredits > 0 && user.role !== "admin") {
          const credit = await deps.deductCredits(user.id, chargeCredits, "ai_ad_copy", "AI ad copy generation", user.plan || "free");
          if (!credit.success) return res.status(402).json({ message: credit.message, insufficientCredits: true, balance: credit.balance });
          charged = true;
        }
        const refund = async () => {
          if (charged) await deps.refundCredits(user.id, chargeCredits, "ai_ad_copy", "Refund: ad copy generation failed", user.plan || "free").catch(() => {});
        };

        let brandVoiceBlock = "";
        try {
          brandVoiceBlock = buildBrandVoiceBlock(await deps.getBrandVoiceProfile(user.id));
        } catch {
          // Brand voice is optional; generate without it.
        }

        const { system, user: userPrompt } = buildAdCopyPrompts(parsed.value, brandVoiceBlock);
        let raw: string;
        try { raw = await deps.generateJson(system, userPrompt); } catch (err) { await refund(); throw err; }
        const result = parseAdCopyResult(raw);
        if (!result) {
          await refund();
          return res.status(502).json({ message: "The AI returned an unusable response. Please try again." });
        }
        completed = true;
        return res.json(result);
      } finally {
        if (!completed) cap.release(user.id);
      }
    } catch (e: any) {
      console.error("[adCopy] generation failed:", e?.message);
      return res.status(500).json({ message: "Could not generate ad copy. Please try again." });
    }
  };
}

export function registerAdCopyRoutes(
  app: Express,
  requireAuth: (req: Request, res: Response, next: any) => void,
  deps: AdCopyDeps = defaultDeps
) {
  app.post("/api/ads/generate-copy", requireAuth, createAdCopyHandler(deps));
}
