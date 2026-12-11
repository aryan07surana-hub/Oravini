// PREVIEW ONLY. Renders the REAL product pages (Competitor Study, Content Ideas > Post Next) inside the real
// ClientLayout, against an in-memory fake creator API that runs the real shared evidence logic over invented
// fixtures. `fetch` is replaced so nothing leaves the browser. No credentials, no server, no writes.
import { StrictMode, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { Router, Route, Switch, Redirect } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import "../index.css";
import { queryClient } from "@/lib/queryClient";
import CompetitorStudy from "@/pages/client/CompetitorStudy";
import AIIdeas from "@/pages/client/AIIdeas";
import { CreatorApiContext, type CreatorApi, type Draft, type IdeaRow } from "@/lib/creatorApi";
import { accountStatus, findBreakouts, evaluateVelocity, groupByPost, velocityText, canonicalPostUrl, normalizeDraftPatch, missingForReady, formatsOf, platformForFormat, SELF_IDEAS_OFF_COPY, type Platform } from "@shared/creatorEvidence";
import { SCENARIOS, type FixtureAccount } from "./creatorFixtures";

const params = new URLSearchParams(window.location.search);
const scenario = params.get("scenario") && SCENARIOS[params.get("scenario")!] ? params.get("scenario")! : "happy";
const startPath = params.get("page") === "post-next" ? "/ai-ideas?tab=post-next" : params.get("page") === "generate" ? "/ai-ideas" : "/tracking/competitor";

// Block ALL network from the preview: every request gets a local 404.
window.fetch = async () => new Response(JSON.stringify({ message: "Preview: network disabled" }), { status: 404, headers: { "content-type": "application/json" } });
localStorage.setItem("oravini_competitor_tour_v1", "done");
queryClient.setQueryData(["/api/auth/me"], { id: "preview-user", name: "Sample Creator", email: "sample@example.invalid", role: "client", plan: "growth", onboardingComplete: true });

function makeApi(accounts: FixtureAccount[], flags: { failSave: { current: number }; failReady: { current: number } }): CreatorApi {
  const drafts = new Map<string, Draft>(); let seq = 0;
  const wait = () => new Promise((r) => setTimeout(r, 200));
  const nowIso = () => new Date().toISOString();
  const bo = (p: "all" | Platform) => accounts.filter((a) => p === "all" || a.platform === p);
  const view = (p: "all" | Platform) => {
    const accs = bo(p);
    return {
      accounts: accs.map((a) => ({ id: a.id, platform: a.platform, handle: a.handle, displayName: a.displayName, url: "", snapshotCount: a.obs.length, lastScannedAt: null, ...accountStatus(a.platform, a.obs, a.lastScanError) })),
      breakouts: accs.flatMap((a) => findBreakouts(a.platform, a.obs).map((b) => ({ watchlistId: a.id, platform: a.platform, handle: a.handle, postKey: b.postKey, postUrl: b.postUrl, postedAt: b.postedAt, caption: b.caption, thumbnail: null, summary: velocityText(b.velocity), velocity: b.velocity }))),
      generatedAt: nowIso(),
    };
  };
  const mk = (b: any): Draft => ({ id: `preview-${++seq}`, platform: b.platform ?? null, sourceKind: b.sourceKind, sourceUrl: b.sourceUrl ?? null, sourceRef: b.sourceRef ?? null, angle: b.angle ?? "", targetFormat: b.targetFormat ?? "reel",
    editPlan: "", reelHook: "", reelCaption: "", shortHook: "", shortTitle: "", readyAt: null, livePosts: [], status: "drafted", updatedAt: nowIso() });
  return {
    async breakouts(p) { await wait(); return view(p) as any; },
    async evidence(wid, key) {
      await wait();
      const a = accounts.find((x) => x.id === wid)!; const groups = groupByPost(a.obs); const g = groups.find((x) => x.postKey === key)!;
      const v = evaluateVelocity(a.platform, key, groups);
      return { watchlistId: wid, platform: a.platform, handle: a.handle, postKey: key, postUrl: g.postUrl, postedAt: g.postedAt, summary: velocityText(v), velocity: v,
        observed: { snapshots: g.observations.map((o) => ({ observedAt: o.observedAt, views: o.views, ageHours: Math.round(((Date.parse(o.observedAt) - Date.parse(o.postedAt)) / 3_600_000) * 10) / 10 })), caption: g.observations[0].caption ?? null, thumbnail: null, transcript: null, transcriptNote: "No transcript has been captured for this post.", formatEvidence: g.observations[0].formatEvidence },
        baseline: [], tentativePattern: { label: "opens with a statement", note: "Tentative pattern from the opening words only. It is not evidence of why this post performed." } };
    },
    async addAccount() { await wait(); throw new Error("Preview only: adding accounts is disabled (no network)."); },
    async removeAccount() { await wait(); throw new Error("Preview only: nothing can be removed."); },
    async ideas(p) {
      await wait(); const v = view(p);
      const ideas: IdeaRow[] = scenario === "empty" ? [] : v.breakouts.map((b) => ({ key: `c:${b.watchlistId}:${b.postKey}`, source: "competitor", platform: b.platform, title: `${b.handle}: ${b.caption}`, why: b.summary, sourceUrl: b.postUrl, adapt: { sourceKind: "competitor", watchlistId: b.watchlistId, postKey: b.postKey } }));
      return { ideas, insufficient: [...v.accounts.filter((a) => a.state !== "ready").map((a) => ({ source: "competitor" as const, platform: a.platform, reason: `${a.handle}: ${a.detail}` })), ...(["instagram", "youtube"] as Platform[]).filter((pl) => p === "all" || p === pl).map((pl) => ({ source: "self" as const, platform: pl, reason: SELF_IDEAS_OFF_COPY }))] };
    },
    async drafts() { await wait(); return [...drafts.values()]; },
    async createDraft(b: any) {
      await wait();
      if (b.sourceKind === "competitor") { const a = accounts.find((x) => x.id === b.watchlistId)!; const g = groupByPost(a.obs).find((x) => x.postKey === b.postKey)!; const c = canonicalPostUrl(a.platform, g.postUrl)!;
        const d = mk({ ...b, platform: a.platform, sourceUrl: c.url, sourceRef: { summary: velocityText(evaluateVelocity(a.platform, b.postKey, groupByPost(a.obs))), handle: a.handle } }); drafts.set(d.id, d); return d; }
      const d = mk(b); drafts.set(d.id, d); return d;
    },
    async getDraft(id) { await wait(); return drafts.get(id)!; },
    async saveDraft(id, edit) {
      await wait();
      if (flags.failSave.current > 0) { flags.failSave.current--; throw new Error("Network error (simulated in preview)."); }
      const p = normalizeDraftPatch(edit); if (!p.ok) throw new Error(p.error);
      const d = { ...drafts.get(id)!, ...p.value, readyAt: null, updatedAt: nowIso() } as Draft; drafts.set(id, d); return d;
    },
    async writeDraft() { await wait(); return { proposal: { editPlan: "[sample] one shared edit plan", reelHook: "[sample] reel hook", reelCaption: "[sample] reel caption", shortHook: "[sample] short hook", shortTitle: "[sample] short title" } }; },
    async markReady(id) {
      await wait();
      if (flags.failReady.current > 0) { flags.failReady.current--; throw new Error("Server unavailable (simulated in preview)."); }
      const d = drafts.get(id)!; const m = missingForReady(d); if (m.length) throw new Error(`Still needed: ${m.join(", ")}`);
      const r = { ...d, readyAt: nowIso() }; drafts.set(id, r); return r;
    },
    async attachLive(id, b) {
      await wait(); const d = drafts.get(id)!;
      if (!d.readyAt) throw new Error("Mark the draft Ready to record first.");
      if (!formatsOf(d.targetFormat).map(platformForFormat).includes(b.platform)) throw new Error(`This draft isn't for ${b.platform}.`);
      const c = canonicalPostUrl(b.platform, b.url); if (!c) throw new Error("That isn't a valid public post link for this platform.");
      const prior = d.livePosts.find((l) => l.platform === b.platform);
      if (prior && prior.url !== c.url) throw new Error(`A different ${b.platform} link is already attached to this draft.`);
      const live = prior ? d.livePosts : [...d.livePosts, { platform: b.platform, contentPostId: `preview-post-${b.platform}`, url: c.url }];
      const done = formatsOf(d.targetFormat).map(platformForFormat).every((p) => live.some((l) => l.platform === p));
      const r = { ...d, livePosts: live, status: done ? "published" : "drafted" }; drafts.set(id, r);
      return { ...r, trackingPath: b.platform === "instagram" ? "/tracking/content/instagram" : "/tracking/content/youtube" };
    },
  };
}

const { hook, searchHook, navigate } = memoryLocation({ path: startPath, record: true });

function TrackingStub({ params: p }: { params: { platform: string } }) {
  return <div className="p-10"><div className="rounded-xl border p-6 text-sm" data-testid="tracking-stub">Tracking page stub — would open <code data-testid="tracking-path">/tracking/content/{p.platform}</code></div></div>;
}

function Preview() {
  const failSave = useRef(Number(params.get("failsave") || 0)); const failReady = useRef(Number(params.get("failready") || 0));
  const [, setTick] = useState(0);
  const api = useMemo(() => makeApi(SCENARIOS[scenario](), { failSave, failReady }), []);
  const arm = (r: typeof failSave) => { r.current = 1; setTick((t) => t + 1); };
  return (
    <QueryClientProvider client={queryClient}><CreatorApiContext.Provider value={api}>
      <div className="fixed top-0 inset-x-0 z-[9999] bg-amber-100 text-amber-900 text-xs px-4 py-1.5 flex flex-wrap items-center gap-3 border-b border-amber-300" data-testid="preview-banner">
        <b>PREVIEW ONLY</b><span>Sample data (scenario: <code>{scenario}</code>) · no server, no network, nothing is saved or sent.</span>
        <span className="ml-auto flex gap-3">
          <button className="underline" data-testid="preview-go-competitor" onClick={() => navigate("/tracking/competitor")}>Competitor Study</button>
          <button className="underline" data-testid="preview-go-ideas" onClick={() => navigate("/ai-ideas")}>Content Ideas</button>
          <button className="underline" data-testid="preview-fail-save" onClick={() => arm(failSave)}>Fail next Save{failSave.current ? " (armed)" : ""}</button>
          <button className="underline" data-testid="preview-fail-ready" onClick={() => arm(failReady)}>Fail next Mark Ready{failReady.current ? " (armed)" : ""}</button>
        </span>
      </div>
      <div style={{ paddingTop: 32 }}>
        <Router hook={hook} searchHook={searchHook}>
          <Switch>
            <Route path="/tracking/competitor" component={CompetitorStudy as any} />
            <Route path="/ai-ideas" component={AIIdeas} />
            <Route path="/post-next">{() => <Redirect to="/ai-ideas?tab=post-next" />}</Route>
            <Route path="/tracking/content/:platform" component={TrackingStub as any} />
          </Switch>
        </Router>
      </div>
    </CreatorApiContext.Provider></QueryClientProvider>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><Preview /></StrictMode>);
