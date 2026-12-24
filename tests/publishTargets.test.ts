import test from "node:test";
import assert from "node:assert/strict";
import { validatePublishRequest, canTransition, PublishValidationError } from "../shared/publishTargets";
import { createTargets, claimDueTarget, cancelTarget, publishTargetsEnabled } from "../server/publishTargets";

const NOW = Date.parse("2026-12-05T10:00:00Z");
const good = { clipUrl: "https://cdn.example.com/c.mp4", title: "Hi", caption: "cap", platforms: ["youtube", "instagram"] };
const code = (fn: () => any) => { try { fn(); } catch (e: any) { return e instanceof PublishValidationError ? e.code : "other"; } return null; };

test("valid request yields one target per platform, scheduled now by default", () => {
  const t = validatePublishRequest(good, NOW);
  assert.deepEqual(t.map((x) => x.platform), ["youtube", "instagram"]);
  assert.equal(t[0].scheduledAt, new Date(NOW).toISOString());
});
test("rejects http, credentials, ports and server-disk uploads", () => {
  for (const u of ["http://a.com/x.mp4", "https://u:p@a.com/x.mp4", "https://a.com:8080/x.mp4", "nonsense"]) assert.equal(code(() => validatePublishRequest({ ...good, clipUrl: u }, NOW)), "clip_url_invalid");
  assert.equal(code(() => validatePublishRequest({ ...good, clipUrl: "https://oravini.com/uploads/x.mp4" }, NOW)), "durable_media_required");
});
test("platform list must be known and non-empty, duplicates collapse", () => {
  assert.equal(code(() => validatePublishRequest({ ...good, platforms: [] }, NOW)), "platforms_invalid");
  assert.equal(code(() => validatePublishRequest({ ...good, platforms: ["myspace"] }, NOW)), "platforms_invalid");
  assert.equal(validatePublishRequest({ ...good, platforms: ["youtube", "youtube"] }, NOW).length, 1);
});
test("youtube needs a title; per-platform caption limits apply", () => {
  assert.equal(code(() => validatePublishRequest({ ...good, title: "" }, NOW)), "youtube_title_required");
  assert.equal(code(() => validatePublishRequest({ ...good, platforms: ["instagram"], caption: "x".repeat(2201) }, NOW)), "caption_too_long_instagram");
  assert.equal(validatePublishRequest({ ...good, platforms: ["youtube"], caption: "x".repeat(2201) }, NOW).length, 1);
  const t = validatePublishRequest({ ...good, captions: { instagram: "ig only" } }, NOW);
  assert.equal(t.find((x) => x.platform === "instagram")!.caption, "ig only");
});
test("schedule needs an offset, is within 90 days, past times clamp to now", () => {
  assert.equal(code(() => validatePublishRequest({ ...good, scheduledAt: "2026-12-06T10:00:00" }, NOW)), "time_invalid");
  assert.equal(code(() => validatePublishRequest({ ...good, scheduledAt: "2027-06-06T10:00:00Z" }, NOW)), "time_invalid");
  assert.equal(code(() => validatePublishRequest({ ...good, scheduledAt: "2026-12-05T08:00:00Z" }, NOW)), "time_invalid");
  assert.equal(validatePublishRequest({ ...good, scheduledAt: "2026-12-05T09:59:30Z" }, NOW)[0].scheduledAt, new Date(NOW).toISOString());
});
test("state machine: published and cancelled are final, ambiguous needs a human", () => {
  assert.ok(canTransition("scheduled", "publishing"));
  assert.ok(!canTransition("published", "scheduled"));
  assert.ok(!canTransition("cancelled", "publishing"));
  assert.ok(!canTransition("publishing", "scheduled"));
  assert.ok(canTransition("publishing", "needs_attention"));
  assert.ok(!canTransition("needs_attention", "publishing"));
});
test("flag is off unless exactly 'true'", () => {
  assert.equal(publishTargetsEnabled({} as any), false);
  assert.equal(publishTargetsEnabled({ PUBLISH_TARGETS_ENABLED: "1" } as any), false);
  assert.equal(publishTargetsEnabled({ PUBLISH_TARGETS_ENABLED: "true" } as any), true);
});
test("createTargets: same key + same platforms is replayed, different platforms conflict", async () => {
  const rows: any[] = [];
  const q = async (text: string, v: any[] = []) => {
    if (text.startsWith("SELECT")) return { rows: rows.filter((r) => r.user === v[0] && r.key === v[1]), rowCount: 0 };
    rows.push({ user: v[1], key: v[8], id: v[0], group_id: v[2], platform: v[3], status: "scheduled", scheduled_at: v[7] });
    return { rows: [rows[rows.length - 1]], rowCount: 1 };
  };
  const key = "abcdefabcdefabcdef";
  const a = await createTargets(q, "u1", good, key);
  assert.equal(a.created, true); assert.equal(a.targets.length, 2);
  const b = await createTargets(q, "u1", good, key);
  assert.equal(b.created, false);
  await assert.rejects(() => createTargets(q, "u1", { ...good, platforms: ["tiktok"] }, key), (e: any) => e.code === "idempotency_conflict");
});
test("claim and cancel SQL only touch the right states (query shape)", async () => {
  const seen: string[] = [];
  const q = async (text: string) => { seen.push(text); return { rows: [], rowCount: 0 }; };
  assert.equal(await claimDueTarget(q, "youtube"), null);
  assert.equal(await cancelTarget(q, "u1", "id1"), null);
  assert.match(seen[0], /FOR UPDATE SKIP LOCKED/);
  assert.match(seen[0], /status='scheduled'/);
  assert.match(seen[1], /status='scheduled' AND lease_until IS NULL/);
});
