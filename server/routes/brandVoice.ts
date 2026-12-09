import type { Express, Request, Response, NextFunction } from "express";
import { autoBuildBrandVoice, BRAND_VOICE_MIN_CAPTIONS } from "../brandVoice";

/**
 * GET /api/brand-voice/status — what the Settings card needs in one call.
 * Also triggers the automatic build/refresh when the user has 5+ synced IG captions
 * and no profile (or one older than 7 days). The manual POST /api/brand-voice/analyze is untouched.
 */
export function registerBrandVoiceRoutes(app: Express, requireAuth: (req: Request, res: Response, next: NextFunction) => any) {
  app.get("/api/brand-voice/status", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = (req.user as any)?.id;
      if (!userId) return res.status(401).json({ error: "Unauthorized" });
      const s = await autoBuildBrandVoice(userId);
      res.json({
        success: true,
        minCaptions: BRAND_VOICE_MIN_CAPTIONS,
        captionCount: s.captionCount,
        eligible: s.eligible,
        reason: s.reason,
        built: s.built,
        brandVoice: s.profile,
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Could not load brand voice" });
    }
  });

  // Regenerate from synced IG captions (the manual /analyze endpoint reads logged content_posts instead).
  app.post("/api/brand-voice/regenerate", requireAuth, async (req: Request, res: Response) => {
    try {
      const userId = (req.user as any)?.id;
      if (!userId) return res.status(401).json({ error: "Unauthorized" });
      const s = await autoBuildBrandVoice(userId, { force: true });
      if (!s.eligible) {
        return res.status(400).json({ error: `Need at least ${BRAND_VOICE_MIN_CAPTIONS} Instagram posts with captions (found ${s.captionCount})`, reason: s.reason, captionCount: s.captionCount });
      }
      if (!s.built) return res.status(500).json({ error: "Couldn't rebuild your voice right now. Try again in a minute." });
      res.json({ success: true, brandVoice: s.profile, captionCount: s.captionCount });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Could not regenerate brand voice" });
    }
  });
}
