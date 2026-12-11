// Creator workflow: Competitor Study breakouts + Post Next drafts + Tracking handoff.
// All I/O (db, providers, AI) is injected, so tests run against in-memory Postgres with no network.
import type { Express, Request, Response } from "express";
import { normalizeInstagramHandle, instagramProfileUrl } from "../shared/instagramHandle";
import {
  type Platform, type Observation, type TargetFormat, accountStatus, findBreakouts, evaluateVelocity, groupByPost,
  canonicalPostUrl, normalizeDraftPatch, missingForReady, formatsOf, platformForFormat, velocityText, SELF_IDEAS_OFF_COPY, type DraftFields,
} from "../shared/creatorEvidence";
import { SCRIPT_CREDIT_COST, createRefundOnce, generateScriptWithRefund, withRefundNote } from "./scriptCredits";

export interface Db { query(text: string, params?: any[]): Promise<{ rows: any[] }> }

export interface CreatorDeps {
  db: Db;
  /** Runs fn in ONE database transaction (commit on return, rollback on throw). */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  now?: () => Date;
  scanInstagram?: (item: any) => Promise<void>;
  /** Channel lookup only (standard quota). Competitor YouTube collection is intentionally not implemented. */
  youtube: {
    extractChannelRef(url: string): { type: "id" | "handle" | "user"; value: string } | null;
    getChannelStats(ref: { type: "id" | "handle" | "user"; value: string }): Promise<{ channelId: string; title: string; handle: string; thumbnailUrl: string } | null>;
  };
  /** The same ledger calls the existing /api/ai/full-script uses (storage.deductCredits / refundCredits). */
  billing?: {
    deduct(user: any): Promise<{ success: boolean; message?: string; balance?: unknown }>;
    refund(user: any): Promise<void>;
  };
  /** Raw model text; absent = AI drafting disabled, manual editing still works. */
  writeDraft?(system: string, user: string): Promise<string>;
}

const MAX_WATCH_ACCOUNTS = 7;
const OBS_YOUNG_HOURS = 72;

export async function ensureCreatorWorkflowTables(db: Db): Promise<void> {
  const q = (s: string) => db.query(s);
  await q(`ALTER TABLE competitor_watchlist ADD COLUMN IF NOT EXISTS platform VARCHAR NOT NULL DEFAULT 'instagram'`);
  await q(`ALTER TABLE competitor_watchlist ADD COLUMN IF NOT EXISTS external_id TEXT`);
  await q(`ALTER TABLE competitor_watchlist ADD COLUMN IF NOT EXISTS last_scan_error TEXT`);
  await q(`ALTER TABLE competitor_watchlist ADD COLUMN IF NOT EXISTS last_scan_error_at TIMESTAMP`);
  await q(`CREATE TABLE IF NOT EXISTS competitor_post_observations (
    id VARCHAR PRIMARY KEY DEFAULT gen_random_uuid(),
    watchlist_id VARCHAR NOT NULL REFERENCES competitor_watchlist(id) ON DELETE CASCADE,
    platform VARCHAR NOT NULL, post_key VARCHAR NOT NULL, post_url TEXT NOT NULL,
    posted_at TIMESTAMP NOT NULL, observed_at TIMESTAMP NOT NULL DEFAULT NOW(),
    views INTEGER, format_evidence VARCHAR, caption TEXT, thumbnail TEXT,
    UNIQUE (watchlist_id, post_key, observed_at))`);
  await q(`CREATE INDEX IF NOT EXISTS idx_cpo_watch ON competitor_post_observations(watchlist_id, posted_at DESC)`);
  for (const [c, t] of [["platform", "VARCHAR"], ["source_kind", "VARCHAR"], ["source_url", "TEXT"], ["source_ref", "JSONB"], ["angle", "TEXT"],
    ["target_format", "VARCHAR"], ["edit_plan", "TEXT"], ["reel_hook", "TEXT"], ["reel_caption", "TEXT"], ["short_hook", "TEXT"],
    ["short_title", "TEXT"], ["ready_at", "TIMESTAMP"], ["live_posts", "JSONB"], ["updated_at", "TIMESTAMP"]]) {
    await q(`ALTER TABLE competitor_content_ideas ADD COLUMN IF NOT EXISTS ${c} ${t}`);
  }
}

// ── Observation recording ─────────────────────────────────────────────────────

export interface RawObservation { postKey: string; postUrl: string; postedAt: Date; views: number | null; formatEvidence: string | null; caption?: string | null; thumbnail?: string | null }

/** Stores real view counts as seen now. Only young posts (<=72h) or first sightings are kept, bounding growth. */
export async function recordObservations(db: Db, watchlistId: string, platform: Platform, posts: RawObservation[], observedAt = new Date()): Promise<number> {
  let n = 0;
  for (const p of posts) {
    if (!p.postKey || !p.postUrl || isNaN(p.postedAt.getTime())) continue;
    const ageH = (observedAt.getTime() - p.postedAt.getTime()) / 3_600_000;
    if (ageH < 0) continue;
    const { rows } = await db.query(`SELECT 1 FROM competitor_post_observations WHERE watchlist_id=$1 AND post_key=$2 LIMIT 1`, [watchlistId, p.postKey]);
    if (rows.length && ageH > OBS_YOUNG_HOURS) continue;
    await db.query(
      `INSERT INTO competitor_post_observations (watchlist_id, platform, post_key, post_url, posted_at, observed_at, views, format_evidence, caption, thumbnail)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (watchlist_id, post_key, observed_at) DO NOTHING`,
      [watchlistId, platform, p.postKey, p.postUrl, p.postedAt.toISOString(), observedAt.toISOString(), p.views, p.formatEvidence, (p.caption ?? "").slice(0, 300) || null, p.thumbnail ?? null]);
    n++;
  }
  return n;
}

/** Maps Apify latestPosts items. Reel evidence is the provider's own productType === "clips" only. */
export function instagramObservationsFromScrape(items: any[]): RawObservation[] {
  const out: RawObservation[] = [];
  for (const p of items || []) {
    const code = p?.shortCode ? String(p.shortCode) : null;
    const ts = p?.timestamp ? new Date(p.timestamp) : null;
    if (!code || !ts || isNaN(ts.getTime())) continue;
    const v = p.videoPlayCount ?? p.videoViewCount ?? p.playsCount;
    out.push({ postKey: code, postUrl: `https://www.instagram.com/reel/${code}/`, postedAt: ts,
      views: typeof v === "number" ? v : null, formatEvidence: p.productType === "clips" ? "ig_clips" : null, caption: p.caption ?? null, thumbnail: p.displayUrl ?? null });
  }
  return out;
}

// ── Row mappers ───────────────────────────────────────────────────────────────

const iso = (v: any) => (v instanceof Date ? v.toISOString() : v ? new Date(String(v).endsWith("Z") ? v : v + "Z").toISOString() : null);
const obsOf = (r: any): Observation => ({ postKey: r.post_key, postUrl: r.post_url, postedAt: iso(r.posted_at)!, observedAt: iso(r.observed_at)!, views: r.views, formatEvidence: r.format_evidence, caption: r.caption, thumbnail: r.thumbnail });

const draftOut = (r: any) => ({
  id: r.id, platform: r.platform, sourceKind: r.source_kind, sourceUrl: r.source_url, sourceRef: r.source_ref,
  angle: r.angle ?? "", targetFormat: (r.target_format ?? "reel") as TargetFormat, editPlan: r.edit_plan ?? "",
  reelHook: r.reel_hook ?? "", reelCaption: r.reel_caption ?? "", shortHook: r.short_hook ?? "", shortTitle: r.short_title ?? "",
  readyAt: iso(r.ready_at), livePosts: Array.isArray(r.live_posts) ? r.live_posts : [], status: r.status, updatedAt: iso(r.updated_at), createdAt: iso(r.created_at),
});

// ── Service ───────────────────────────────────────────────────────────────────

export function createCreatorService(deps: CreatorDeps) {
  const { db } = deps;
  const now = () => (deps.now ?? (() => new Date()))();

  async function accounts(userId: string, platform?: Platform) {
    const { rows } = await db.query(
      `SELECT * FROM competitor_watchlist WHERE user_id=$1 AND is_active=true ${platform ? "AND platform=$2" : ""} ORDER BY created_at DESC`,
      platform ? [userId, platform] : [userId]);
    const out: Array<{ row: any; obs: Observation[] }> = [];
    for (const row of rows) {
      const o = await db.query(`SELECT * FROM competitor_post_observations WHERE watchlist_id=$1 ORDER BY observed_at ASC`, [row.id]);
      out.push({ row, obs: o.rows.map(obsOf) });
    }
    return out;
  }

  async function breakouts(userId: string, platform?: Platform) {
    const list = await accounts(userId, platform);
    const t = now();
    const accountsOut = list.map(({ row, obs }) => {
      const st = accountStatus(row.platform, obs, row.last_scan_error, t);
      return { id: row.id, platform: row.platform as Platform, handle: row.handle, displayName: row.display_name, url: row.competitor_url,
        lastScannedAt: iso(row.last_scanned_at), snapshotCount: obs.length, ...st };
    });
    const items = list.flatMap(({ row, obs }) => findBreakouts(row.platform, obs, t).filter((b) => !!canonicalPostUrl(row.platform, b.postUrl)).map((b) => ({
      watchlistId: row.id, platform: row.platform as Platform, handle: row.handle, postKey: b.postKey, postUrl: b.postUrl, postedAt: b.postedAt,
      caption: b.caption, thumbnail: b.thumbnail, velocity: b.velocity, summary: velocityText(b.velocity),
    }))).sort((a, b) => b.velocity.ratio - a.velocity.ratio);
    return { accounts: accountsOut, breakouts: items, generatedAt: t.toISOString() };
  }

  async function evidence(userId: string, watchlistId: string, postKey: string) {
    const { rows: [w] } = await db.query(`SELECT * FROM competitor_watchlist WHERE id=$1 AND user_id=$2`, [watchlistId, userId]);
    if (!w) return null;
    const o = await db.query(`SELECT * FROM competitor_post_observations WHERE watchlist_id=$1 ORDER BY observed_at ASC`, [watchlistId]);
    const obs = o.rows.map(obsOf);
    const groups = groupByPost(obs);
    const g = groups.find((x) => x.postKey === postKey);
    if (!g || !canonicalPostUrl(w.platform, g.postUrl)) return null; // never serve a stored URL that fails validation
    const velocity = evaluateVelocity(w.platform, postKey, groups, now());
    const latest = [...g.observations].sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0];
    let transcript: string | null = null;
    if (w.platform === "instagram") {
      try {
        const t = await db.query(`SELECT transcript FROM competitor_reel_transcripts WHERE short_code=$1 AND status='done' LIMIT 1`, [postKey]);
        transcript = t.rows[0]?.transcript || null;
      } catch { /* table absent: no transcript captured */ }
    }
    const baseline = velocity.state === "ready" ? groups.filter((x) => velocity.baselineKeys.includes(x.postKey)).map((x) => ({ postKey: x.postKey, postUrl: x.postUrl, postedAt: x.postedAt })) : [];
    return {
      watchlistId, platform: w.platform as Platform, handle: w.handle, postKey, postUrl: g.postUrl, postedAt: g.postedAt, velocity, summary: velocityText(velocity),
      observed: { // facts we actually fetched; nothing here is inferred
        snapshots: g.observations.map((x) => ({ observedAt: x.observedAt, views: x.views, ageHours: Math.round(((Date.parse(x.observedAt) - Date.parse(x.postedAt)) / 3_600_000) * 10) / 10 })),
        caption: latest.caption ?? null, thumbnail: latest.thumbnail ?? null, transcript,
        transcriptNote: transcript ? "Transcript captured from the video by an existing Competitor Study job." : "No transcript has been captured for this post.",
        formatEvidence: latest.formatEvidence,
      },
      baseline,
      tentativePattern: { // heuristic label only
        label: transcript || latest.caption ? classifyLabel(transcript || latest.caption || "") : null,
        note: "Tentative pattern from the opening words only. It is not evidence of why this post performed.",
      },
    };
  }

  const classifyLabel = (text: string) => {
    const l = text.trim().split(/[\n.!?]/)[0].toLowerCase();
    if (!l) return null;
    if (/^(what|why|how|did you|do you|have you|are you|is it|can you|ever)\b/.test(l)) return "opens with a question";
    if (/^(stop|don't|do not|never|quit)/.test(l)) return "opens with a warning/contrarian line";
    if (/\b\d[\d,.%]*\b/.test(l)) return "opens with a number";
    if (/^(i |i'm|i've|my |last |yesterday)/.test(l)) return "opens with a personal story";
    return "opens with a statement";
  };

  async function addAccount(userId: string, platform: Platform, url: string) {
    const { rows: cnt } = await db.query(`SELECT COUNT(*)::int AS n FROM competitor_watchlist WHERE user_id=$1 AND is_active=true`, [userId]);
    if (cnt[0].n >= MAX_WATCH_ACCOUNTS) return { status: 400, body: { message: `Watchlist limit reached (${MAX_WATCH_ACCOUNTS} max)` } };
    let row: any;
    if (platform === "instagram") {
      const h = normalizeInstagramHandle(url);
      if (!h) return { status: 400, body: { message: "Enter a public Instagram profile link or @handle, not a reel or post link." } };
      const dup = await db.query(`SELECT 1 FROM competitor_watchlist WHERE user_id=$1 AND platform='instagram' AND lower(handle)=$2`, [userId, `@${h}`]);
      if (dup.rows.length) return { status: 409, body: { message: "Already on your watchlist." } };
      row = (await db.query(`INSERT INTO competitor_watchlist (user_id, handle, competitor_url, platform, is_active) VALUES ($1,$2,$3,'instagram',true) RETURNING *`,
        [userId, `@${h}`, instagramProfileUrl(h)])).rows[0];
      deps.scanInstagram?.(row).catch(() => {});
    } else {
      const ref = deps.youtube.extractChannelRef(url);
      if (!ref) return { status: 400, body: { message: "Use a youtube.com/@handle or /channel/ link." } };
      let ch;
      try { ch = await deps.youtube.getChannelStats(ref); } catch (e: any) { return { status: 502, body: { message: `YouTube lookup failed: ${e.message}. Nothing was saved.` } }; }
      if (!ch) return { status: 404, body: { message: "Channel not found on YouTube." } };
      const dup = await db.query(`SELECT 1 FROM competitor_watchlist WHERE user_id=$1 AND platform='youtube' AND external_id=$2`, [userId, ch.channelId]);
      if (dup.rows.length) return { status: 409, body: { message: "Already on your watchlist." } };
      row = (await db.query(`INSERT INTO competitor_watchlist (user_id, handle, competitor_url, platform, external_id, display_name, avatar_url, is_active) VALUES ($1,$2,$3,'youtube',$4,$5,$6,true) RETURNING *`,
        [userId, ch.handle ? (ch.handle.startsWith("@") ? ch.handle : `@${ch.handle}`) : ch.title, `https://www.youtube.com/channel/${ch.channelId}`, ch.channelId, ch.title, ch.thumbnailUrl || null])).rows[0];
      // No YouTube scan: current data cannot confirm Shorts, so nothing is collected for competitor channels.
    }
    return { status: 200, body: { id: row.id, platform: row.platform, handle: row.handle } };
  }

  async function removeAccount(userId: string, id: string) {
    const r = await db.query(`DELETE FROM competitor_watchlist WHERE id=$1 AND user_id=$2 RETURNING id`, [id, userId]);
    return r.rows.length > 0;
  }

  async function createDraft(userId: string, body: any) {
    const kind = body?.sourceKind;
    let platform: Platform | null = null; let sourceUrl: string | null = null; let ref: any = null; let defaultFormat: TargetFormat = "reel";
    if (kind === "competitor") {
      const ev = await evidence(userId, String(body.watchlistId || ""), String(body.postKey || ""));
      if (!ev) return { status: 404, body: { message: "Source post not found on your watchlist." } };
      if (ev.velocity.state !== "ready") return { status: 400, body: { message: `This post isn't a verified same-age breakout: ${ev.summary}` } };
      const c = canonicalPostUrl(ev.platform, ev.postUrl);
      if (!c) return { status: 400, body: { message: "Source URL failed validation." } };
      platform = ev.platform; sourceUrl = c.url; defaultFormat = platform === "youtube" ? "short" : "reel";
      ref = { kind, handle: ev.handle, watchlistId: ev.watchlistId, postKey: ev.postKey, summary: ev.summary, velocity: ev.velocity, caption: ev.observed.caption };
    } else if (kind === "self") {
      // Fail closed: Tracking rows lack demonstrated provenance (user-typed date/link, unscoped checkpoint writers).
      return { status: 400, body: { message: SELF_IDEAS_OFF_COPY } };
    } else if (kind === "scratch") {
      ref = { kind };
    } else return { status: 400, body: { message: "sourceKind must be competitor, self or scratch" } };

    const patch = normalizeDraftPatch({ angle: body.angle ?? "", targetFormat: body.targetFormat ?? defaultFormat });
    if (!patch.ok) return { status: 400, body: { message: patch.error } };
    const v = patch.value;
    const { rows: [r] } = await db.query(
      `INSERT INTO competitor_content_ideas (user_id, competitor_handle, topic, hook, format, status, platform, source_kind, source_url, source_ref, angle, target_format, updated_at)
       VALUES ($1,$2,$3,'', $4,'drafted',$5,$6,$7,$8,$9,$10,NOW()) RETURNING *`,
      [userId, ref?.handle ?? "post-next", (v.angle || "Untitled draft").slice(0, 120), v.targetFormat === "short" ? "short" : "reel", platform, kind, sourceUrl, JSON.stringify(ref), v.angle ?? "", v.targetFormat]);
    return { status: 200, body: draftOut(r) };
  }

  async function getDraft(userId: string, id: string) {
    const { rows: [r] } = await db.query(`SELECT * FROM competitor_content_ideas WHERE id=$1 AND user_id=$2 AND source_kind IS NOT NULL`, [id, userId]);
    return r || null;
  }

  async function patchDraft(userId: string, id: string, body: any) {
    const cur = await getDraft(userId, id);
    if (!cur) return { status: 404, body: { message: "Draft not found" } };
    const p = normalizeDraftPatch(body);
    if (!p.ok) return { status: 400, body: { message: p.error } };
    if (cur.live_posts?.length && p.value.targetFormat && p.value.targetFormat !== cur.target_format) return { status: 409, body: { message: "Format can't change after a live URL is attached." } };
    const map: Record<string, string> = { angle: "angle", targetFormat: "target_format", editPlan: "edit_plan", reelHook: "reel_hook", reelCaption: "reel_caption", shortHook: "short_hook", shortTitle: "short_title" };
    const sets: string[] = []; const vals: any[] = [];
    for (const [k, v] of Object.entries(p.value)) { vals.push(v); sets.push(`${map[k]}=$${vals.length}`); }
    if (!sets.length) return { status: 200, body: draftOut(cur) };
    // Any content change invalidates a previous Ready flag; it must be re-confirmed after saving.
    sets.push("ready_at=NULL", "updated_at=NOW()");
    if (p.value.angle !== undefined) { vals.push(p.value.angle.slice(0, 120) || "Untitled draft"); sets.push(`topic=$${vals.length}`); }
    vals.push(id, userId);
    const { rows: [r] } = await db.query(`UPDATE competitor_content_ideas SET ${sets.join(", ")} WHERE id=$${vals.length - 1} AND user_id=$${vals.length} RETURNING *`, vals);
    return { status: 200, body: draftOut(r) };
  }

  async function markReady(userId: string, id: string) {
    const cur = await getDraft(userId, id);
    if (!cur) return { status: 404, body: { message: "Draft not found" } };
    const d = draftOut(cur);
    const missing = missingForReady(d as DraftFields);
    if (missing.length) return { status: 400, body: { message: `Still needed: ${missing.join(", ")}`, missing } };
    const { rows: [r] } = await db.query(`UPDATE competitor_content_ideas SET ready_at=NOW(), updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING *`, [id, userId]);
    return { status: 200, body: draftOut(r) };
  }

  /**
   * One transaction: lock the draft row, then reuse-or-create the Tracking row under an advisory lock on
   * (user, canonical link). Same link again returns the earlier result; any failure rolls everything back.
   * The date and link are what the creator typed: recorded as user-supplied, never as observed.
   */
  async function attachLiveUrl(userId: string, id: string, body: any) {
    const platform = body?.platform as Platform;
    if (platform !== "instagram" && platform !== "youtube") return { status: 400, body: { message: "platform must be instagram or youtube" } };
    const c = canonicalPostUrl(platform, body?.url);
    if (!c) return { status: 400, body: { message: platform === "instagram" ? "Paste the public Instagram reel link (instagram.com/reel/…)." : "Paste the public YouTube Short or video link." } };
    const postedAt = new Date(String(body?.postedAt || ""));
    if (isNaN(postedAt.getTime()) || postedAt.getTime() > now().getTime() + 5 * 60_000) return { status: 400, body: { message: "Enter the date you actually posted (not in the future)." } };
    const trackingPath = platform === "instagram" ? "/tracking/content/instagram" : "/tracking/content/youtube";

    return deps.tx(async (t) => {
      const { rows: [cur] } = await t.query(`SELECT * FROM competitor_content_ideas WHERE id=$1 AND user_id=$2 AND source_kind IS NOT NULL FOR UPDATE`, [id, userId]);
      if (!cur) return { status: 404, body: { message: "Draft not found" } };
      if (!cur.ready_at) return { status: 400, body: { message: "Mark the draft Ready to record before attaching a live post." } };
      const allowed = formatsOf(cur.target_format).map(platformForFormat);
      if (!allowed.includes(platform)) return { status: 400, body: { message: `This draft is for ${allowed.join(" + ")}, not ${platform}.` } };
      const live: any[] = Array.isArray(cur.live_posts) ? cur.live_posts : [];
      const prior = live.find((l) => l.platform === platform);
      if (prior) {
        if (prior.url === c.url) return { status: 200, body: { ...draftOut(cur), trackingPath, alreadyLinked: true } }; // idempotent retry
        return { status: 409, body: { message: `A different ${platform} link is already attached to this draft.` } };
      }
      await t.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${userId}|${c.url}`]);
      const ex = await t.query(`SELECT id FROM content_posts WHERE client_id=$1 AND post_url=$2 LIMIT 1`, [userId, c.url]);
      const postId = ex.rows[0]?.id ?? (await t.query(
        `INSERT INTO content_posts (client_id, platform, content_type, title, post_url, post_date) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [userId, platform, platform === "youtube" ? "video" : "reel", ((platform === "youtube" ? cur.short_title : cur.reel_hook) || null), c.url, postedAt.toISOString()])).rows[0].id;
      live.push({ platform, contentPostId: postId, url: c.url, postedAt: postedAt.toISOString(), userSupplied: true });
      const done = allowed.every((p) => live.some((l) => l.platform === p));
      const { rows: [r] } = await t.query(`UPDATE competitor_content_ideas SET live_posts=$1, status=$2, updated_at=NOW() WHERE id=$3 AND user_id=$4 RETURNING *`,
        [JSON.stringify(live), done ? "published" : "drafted", id, userId]);
      return { status: 200, body: { ...draftOut(r), trackingPath } };
    });
  }

  /**
   * AI draft proposal. Same metering as POST /api/ai/full-script: SCRIPT_CREDIT_COST via the same ledger calls,
   * admin exempt, 402 shape, and exactly one refund on any failure (createRefundOnce / generateScriptWithRefund).
   */
  async function aiDraft(user: any, id: string) {
    const cur = await getDraft(user.id, id);
    if (!cur) return { status: 404, body: { message: "Draft not found" } };
    if (!deps.writeDraft || !deps.billing) return { status: 503, body: { message: "AI drafting isn't available. Write the fields yourself — nothing is lost." } };
    let refundOnce: (() => Promise<boolean>) | null = null;
    if (user.role !== "admin") {
      const charge = await deps.billing.deduct(user);
      if (!charge.success) return { status: 402, body: { message: charge.message, insufficientCredits: true, balance: charge.balance } };
      refundOnce = createRefundOnce(() => deps.billing!.refund(user));
    }
    const ref = cur.source_ref || {};
    const facts = [cur.angle && `Creator's angle: ${cur.angle}`, ref.caption && `Observed source caption: "${ref.caption}"`, ref.summary && `Observed stat: ${ref.summary}`].filter(Boolean).join("\n");
    const sys = "You draft short-form video plans. Use ONLY the facts given. Never state why a source performed well. Do not invent statistics, quotes, timestamps or transcript lines. Respond with JSON only.";
    const prompt = `${facts || "No source facts; use the creator's angle only."}\nTarget: ${cur.target_format}.\nReturn {"editPlan": string (one shared plan for recording and editing), "reelHook": string, "reelCaption": string, "shortHook": string, "shortTitle": string (<=100 chars)}. Make Reel and Short wording distinct.`;
    let proposal: Partial<DraftFields> = {};
    try {
      const outcome = await generateScriptWithRefund({
        refundOnce,
        generate: async () => {
          const raw = await deps.writeDraft!(sys, prompt);
          const j = JSON.parse(raw.replace(/^```json\s*|```\s*$/g, "").trim());
          const p = normalizeDraftPatch({ editPlan: j.editPlan, reelHook: j.reelHook, reelCaption: j.reelCaption, shortHook: j.shortHook, shortTitle: j.shortTitle });
          if (!p.ok) throw new Error(`AI draft was unusable (${p.error})`);
          proposal = p.value;
          return raw; // length check + refund-on-failure handled by generateScriptWithRefund
        },
      });
      if (!outcome.ok) return { status: 502, body: { message: withRefundNote(`AI drafting failed: ${outcome.error}. Write it yourself or try again.`, outcome.refunded), creditsRefunded: outcome.refunded ? SCRIPT_CREDIT_COST : 0 } };
      return { status: 200, body: { proposal, note: "Proposal only. Review and Save to keep it." } }; // not persisted
    } catch (e: any) {
      const refunded = refundOnce ? await refundOnce() : false;
      return { status: 500, body: { message: withRefundNote(e?.message || "AI drafting failed", refunded), creditsRefunded: refunded ? SCRIPT_CREDIT_COST : 0 } };
    }
  }

  async function ideas(userId: string, platform?: Platform) {
    const b = await breakouts(userId, platform);
    const competitor = b.breakouts.map((x) => ({
      key: `competitor:${x.watchlistId}:${x.postKey}`, source: "competitor" as const, platform: x.platform, title: x.caption ? `@${x.handle.replace(/^@/, "")}: ${x.caption.slice(0, 90)}` : `Post by ${x.handle}`,
      why: x.summary, sourceUrl: x.postUrl, adapt: { sourceKind: "competitor", watchlistId: x.watchlistId, postKey: x.postKey },
    }));
    const insufficient: Array<{ source: "competitor" | "self"; platform: Platform; reason: string }> = [];
    for (const a of b.accounts) if (a.state !== "ready") insufficient.push({ source: "competitor", platform: a.platform, reason: `${a.handle.replace(/^@/, "@")}: ${a.detail ?? "Not enough data yet."}` });
    for (const p of ["instagram", "youtube"] as Platform[]) if (!platform || platform === p) insufficient.push({ source: "self", platform: p, reason: SELF_IDEAS_OFF_COPY });
    return { ideas: competitor, insufficient };
  }

  return { breakouts, evidence, addAccount, removeAccount, createDraft, getDraft: async (u: string, id: string) => { const r = await getDraft(u, id); return r ? draftOut(r) : null; },
    listDrafts: async (u: string) => (await db.query(`SELECT * FROM competitor_content_ideas WHERE user_id=$1 AND source_kind IS NOT NULL ORDER BY updated_at DESC LIMIT 50`, [u])).rows.map(draftOut),
    patchDraft, markReady, attachLiveUrl, aiDraft, ideas };
}

// ── Routes ────────────────────────────────────────────────────────────────────

export function registerCreatorWorkflowRoutes(app: Express, requireAuth: (req: Request, res: Response, next: any) => void, deps: CreatorDeps) {
  const svc = createCreatorService(deps);
  const uid = (req: Request) => (req.user as any).id as string;
  const plat = (v: any): Platform | undefined => (v === "instagram" || v === "youtube" ? v : undefined);
  const h = (fn: (req: Request) => Promise<{ status: number; body: any }>) => async (req: Request, res: Response) => {
    try { const r = await fn(req); return res.status(r.status).json(r.body); } catch (e: any) { return res.status(500).json({ message: e.message }); }
  };
  const P = (v: any) => String(Array.isArray(v) ? v[0] : v);

  app.get("/api/creator/breakouts", requireAuth, h(async (r) => ({ status: 200, body: await svc.breakouts(uid(r), plat(r.query.platform)) })));
  app.get("/api/creator/evidence", requireAuth, h(async (r) => {
    const e = await svc.evidence(uid(r), P(r.query.watchlistId), P(r.query.postKey));
    return e ? { status: 200, body: e } : { status: 404, body: { message: "Post not found" } };
  }));
  app.post("/api/creator/watch-accounts", requireAuth, h(async (r) => {
    const platform = plat(r.body?.platform);
    if (!platform || typeof r.body?.url !== "string") return { status: 400, body: { message: "platform and url required" } };
    return svc.addAccount(uid(r), platform, r.body.url);
  }));
  app.delete("/api/creator/watch-accounts/:id", requireAuth, h(async (r) => (await svc.removeAccount(uid(r), P(r.params.id))) ? { status: 200, body: { success: true } } : { status: 404, body: { message: "Not found" } }));
  app.get("/api/creator/ideas", requireAuth, h(async (r) => ({ status: 200, body: await svc.ideas(uid(r), plat(r.query.platform)) })));
  app.get("/api/creator/drafts", requireAuth, h(async (r) => ({ status: 200, body: await svc.listDrafts(uid(r)) })));
  app.get("/api/creator/drafts/:id", requireAuth, h(async (r) => { const d = await svc.getDraft(uid(r), P(r.params.id)); return d ? { status: 200, body: d } : { status: 404, body: { message: "Draft not found" } }; }));
  app.post("/api/creator/drafts", requireAuth, h(async (r) => svc.createDraft(uid(r), r.body)));
  app.patch("/api/creator/drafts/:id", requireAuth, h(async (r) => svc.patchDraft(uid(r), P(r.params.id), r.body)));
  // Under /api/ai so the existing AI rate limiter (security.ts) applies.
  app.post("/api/ai/creator-draft", requireAuth, h(async (r) => svc.aiDraft(r.user as any, String(r.body?.draftId || ""))));
  app.post("/api/creator/drafts/:id/ready", requireAuth, h(async (r) => svc.markReady(uid(r), P(r.params.id))));
  app.post("/api/creator/drafts/:id/live-url", requireAuth, h(async (r) => svc.attachLiveUrl(uid(r), P(r.params.id), r.body)));
}
