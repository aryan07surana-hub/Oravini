// "Why it worked" breakdown for Content Analyser items.
// Additive and tolerant: old reports without these fields simply yield null.
export interface WhyItWorked {
  hook: string;
  angle: string;
  proof: string;
  cta: string;
  whyItWorked: string;
}

const MAX_LEN = 400;
const clean = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_LEN) : "");

/** Returns a cleaned breakdown, or null when nothing usable is present. */
export function normalizeWhyItWorked(raw: any): WhyItWorked | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: WhyItWorked = {
    hook: clean(raw.hook), angle: clean(raw.angle), proof: clean(raw.proof), cta: clean(raw.cta), whyItWorked: clean(raw.whyItWorked),
  };
  return out.hook || out.angle || out.proof || out.cta || out.whyItWorked ? out : null;
}

/**
 * Sanitises the new fields in place on an AI analysis object. Existing keys are never removed
 * or changed; items whose fields are missing/invalid just have the new fields dropped.
 *  - Instagram: each postByPost[] item carries flat {hook, angle, proof, cta, whyItWorked}
 *  - YouTube: one top-level `videoBreakdown` object
 */
export function applyWhyItWorked(analysis: any): any {
  if (!analysis || typeof analysis !== "object") return analysis;
  if (Array.isArray(analysis.postByPost)) {
    for (const item of analysis.postByPost) {
      if (!item || typeof item !== "object") continue;
      const n = normalizeWhyItWorked(item);
      for (const k of ["hook", "angle", "proof", "cta", "whyItWorked"]) delete item[k];
      if (n) Object.assign(item, n);
    }
  }
  if ("videoBreakdown" in analysis) {
    const n = normalizeWhyItWorked(analysis.videoBreakdown);
    if (n) analysis.videoBreakdown = n; else delete analysis.videoBreakdown;
  }
  return analysis;
}
