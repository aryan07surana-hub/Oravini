// PREVIEW-ONLY sample data (everything here is invented). Imported solely by client/src/preview/*; never by product code.
import type { Observation } from "@shared/creatorEvidence";

const H = 3_600_000;
export interface FixtureAccount { id: string; platform: "instagram" | "youtube"; handle: string; displayName: string; lastScanError: string | null; obs: Observation[] }

function posts(evidence: string | null, spec: Array<[string, number, number | null]>): Observation[] {
  const now = Date.now();
  const out: Observation[] = [];
  for (const [short, hoursAgo, v48] of spec) {
    const key = `${short}abc`; // validators require >=5-char ids
    const postedAt = now - hoursAgo * H;
    if (v48 !== null) out.push({ postKey: key, postUrl: `https://www.instagram.com/reel/${key}/`, postedAt: new Date(postedAt).toISOString(), observedAt: new Date(postedAt + 48 * H).toISOString(), views: v48, formatEvidence: evidence, caption: `[sample] caption for ${key}` });
  }
  return out;
}

export const readyIg = (): FixtureAccount => ({ id: "w-ig-ready", platform: "instagram", handle: "@sample.rival", displayName: "Sample Rival", lastScanError: null,
  obs: posts("ig_clips", [["Pa1", 700, 8000], ["Pa2", 600, 10000], ["Pa3", 500, 12000], ["Pa4", 400, 9000], ["Pa5", 300, 11000], ["Hit1", 90, 42000], ["Ok2", 60, 13000]]) });
export const learningIg = (): FixtureAccount => ({ id: "w-ig-learning", platform: "instagram", handle: "@sample.newcomer", displayName: "Sample Newcomer", lastScanError: null,
  obs: posts("ig_clips", [["Nb1", 500, 500], ["Nb2", 400, 700], ["Nb3", 300, 600], ["Nb4", 100, 2500]]) });
/** Sample YouTube channel: watching only. Current data can't confirm Shorts, so it never has observations. */
export const sampleYt = (): FixtureAccount => ({ id: "w-yt-sample", platform: "youtube", handle: "@sample-youtube-channel", displayName: "[sample] YouTube channel", lastScanError: null, obs: [] });
export const errorIg = (): FixtureAccount => ({ id: "w-ig-error", platform: "instagram", handle: "@sample.unreachable", displayName: "Sample Unreachable", lastScanError: "Instagram lookup failed (sample error)", obs: [] });

export const SCENARIOS: Record<string, () => FixtureAccount[]> = {
  happy: () => [readyIg(), learningIg(), sampleYt(), errorIg()],
  learning: () => [learningIg(), sampleYt(), errorIg()], // first-time: nothing is ready yet
  empty: () => [],
};
