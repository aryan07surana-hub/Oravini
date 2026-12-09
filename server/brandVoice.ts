/**
 * BRAND VOICE — shared helper + auto-build.
 *
 * - getBrandVoiceContext(userId): compact prompt block for any AI feature ("" when no profile).
 * - Auto-build: builds/refreshes the profile from the user's real synced Instagram captions.
 *   Uses the existing local analyzer (no AI call, no credits).
 *
 * Imports storage only; contentAnalysis is loaded lazily to avoid an import cycle
 * (contentAnalysis uses getBrandVoiceContext).
 */
import { pool, storage } from "./storage";
import type { BrandVoiceProfile } from "../shared/schema";

export const BRAND_VOICE_MIN_CAPTIONS = 5;
export const BRAND_VOICE_MAX_CAPTIONS = 20;
export const BRAND_VOICE_STALE_MS = 7 * 24 * 60 * 60 * 1000;
const COACH_STATE_TOOL = "coach-lab-state";

type VoiceBlockInput = Pick<BrandVoiceProfile, "tone" | "sentenceStructure" | "punctuationStyle" | "perspective" | "voiceFingerprint" | "uniquePatterns">;

/** Pure: the prompt block. Same text the content engine always used. */
export function formatBrandVoiceBlock(p: VoiceBlockInput | null | undefined): string {
  if (!p) return "";
  let out = `BRAND VOICE (match this EXACTLY):\n`;
  out += `Tone: ${p.tone}\n`;
  out += `Sentence structure: ${p.sentenceStructure}\n`;
  out += `Punctuation style: ${p.punctuationStyle}\n`;
  out += `Perspective: ${p.perspective}\n`;
  out += `Voice fingerprint: ${p.voiceFingerprint}\n`;
  if ((p.uniquePatterns ?? []).length > 0) out += `Unique patterns: ${(p.uniquePatterns ?? []).join(", ")}\n`;
  return out + `\n`;
}

/** Shared by content engine, coach chat, AI Setter, ad copy. Never throws; "" if no profile. */
export async function getBrandVoiceContext(userId: string): Promise<string> {
  if (!userId) return "";
  try {
    return formatBrandVoiceBlock(await storage.getBrandVoiceProfile(userId));
  } catch {
    return "";
  }
}

export type BrandVoiceReason = "no_data" | "too_few" | "no_profile" | "stale" | "fresh";
export interface BrandVoiceEligibility {
  captionCount: number;
  /** enough captions to analyze (5+) */
  eligible: boolean;
  /** analyze now (eligible AND no profile or older than 7 days) */
  shouldBuild: boolean;
  reason: BrandVoiceReason;
}

/** Pure: decides eligibility from the caption count and the existing profile. */
export function brandVoiceEligibility(
  captionCount: number,
  profile: { lastAnalyzedAt?: Date | string | null } | null | undefined,
  now: number = Date.now(),
): BrandVoiceEligibility {
  const n = Number.isFinite(captionCount) && captionCount > 0 ? Math.floor(captionCount) : 0;
  if (n === 0) return { captionCount: 0, eligible: false, shouldBuild: false, reason: "no_data" };
  if (n < BRAND_VOICE_MIN_CAPTIONS) return { captionCount: n, eligible: false, shouldBuild: false, reason: "too_few" };
  if (!profile) return { captionCount: n, eligible: true, shouldBuild: true, reason: "no_profile" };
  const at = profile.lastAnalyzedAt ? new Date(profile.lastAnalyzedAt).getTime() : NaN;
  if (!Number.isFinite(at) || now - at > BRAND_VOICE_STALE_MS) return { captionCount: n, eligible: true, shouldBuild: true, reason: "stale" };
  return { captionCount: n, eligible: true, shouldBuild: false, reason: "fresh" };
}

/** Pure: keep real, distinct, non-empty captions, newest first as given, capped at 20. */
export function cleanCaptions(raw: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    if (typeof r !== "string") continue;
    const t = r.trim();
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= BRAND_VOICE_MAX_CAPTIONS) break;
  }
  return out;
}

/** Captions from synced Instagram post data (NOT manual content_posts). Newest first. */
export async function collectInstagramCaptions(userId: string): Promise<string[]> {
  const raw: string[] = [];
  try {
    const r = await pool.query(
      `SELECT media->>'caption' AS caption FROM instagram_unified_media
       WHERE user_id = $1 ORDER BY media->>'timestamp' DESC NULLS LAST LIMIT 40`,
      [userId],
    );
    for (const row of r.rows) raw.push(row.caption);
  } catch { /* table missing or no connection: fall through */ }
  try {
    const rows = await storage.getAiHistory(userId, COACH_STATE_TOOL, 1);
    const reels: any[] = Array.isArray((rows[0]?.output as any)?.reels) ? (rows[0].output as any).reels : [];
    reels
      .filter((x) => x?.source === "instagram" || String(x?.id ?? "").startsWith("ig_"))
      .sort((a, b) => String(b.postedAt ?? "").localeCompare(String(a.postedAt ?? "")))
      .forEach((x) => raw.push(x.transcript || x.hook));
  } catch { /* ignore */ }
  return cleanCaptions(raw);
}

export interface BrandVoiceStatus extends BrandVoiceEligibility {
  profile: BrandVoiceProfile | null;
  built: boolean;
}

const inFlight = new Set<string>();

/** Builds/refreshes from synced IG captions when eligible and none/stale. Never throws. */
export async function autoBuildBrandVoice(userId: string, opts: { force?: boolean; now?: number } = {}): Promise<BrandVoiceStatus> {
  let profile: BrandVoiceProfile | null = null;
  let captions: string[] = [];
  try {
    profile = (await storage.getBrandVoiceProfile(userId)) ?? null;
    captions = await collectInstagramCaptions(userId);
  } catch { /* treat as no data */ }
  const el = brandVoiceEligibility(captions.length, profile, opts.now);
  let built = false;
  if ((el.shouldBuild || (opts.force && el.eligible)) && !inFlight.has(userId)) {
    inFlight.add(userId);
    try {
      const { analyzeBrandVoice } = await import("./contentAnalysis");
      const data = await analyzeBrandVoice(userId, captions.map((title) => ({ title })));
      profile = await storage.upsertBrandVoiceProfile({ userId, ...data, lastAnalyzedAt: new Date(opts.now ?? Date.now()) });
      built = true;
    } catch (e: any) {
      console.warn(`[brand-voice] auto-build failed for ${userId}: ${e?.message ?? e}`);
    } finally {
      inFlight.delete(userId);
    }
  }
  return { ...el, profile, built };
}

/** Weekly job: every user with synced IG media gets the same eligibility check. */
export async function refreshBrandVoiceForConnectedUsers(): Promise<{ checked: number; built: number }> {
  const ids = new Set<string>();
  for (const sql of [
    `SELECT DISTINCT user_id FROM instagram_unified_media`,
    `SELECT DISTINCT user_id FROM meta_tokens WHERE ig_account_id IS NOT NULL`,
  ]) {
    try { (await pool.query(sql)).rows.forEach((x: any) => x.user_id && ids.add(x.user_id)); } catch { /* table missing */ }
  }
  let built = 0;
  for (const id of ids) {
    const s = await autoBuildBrandVoice(id);
    if (s.built) built++;
  }
  return { checked: ids.size, built };
}
