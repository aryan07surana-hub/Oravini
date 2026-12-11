// Client API + navigation seam for the creator workflow. The product uses the real server;
// the local preview swaps in an in-memory fake (client/src/preview) — nothing else differs.
import { createContext, useContext } from "react";
import { apiRequest } from "@/lib/queryClient";
import type { Platform, TargetFormat, Velocity, AccountState } from "@shared/creatorEvidence";

export type PlatformFilter = "all" | Platform;
export interface AccountRow { id: string; platform: Platform; handle: string; displayName: string | null; url: string; state: AccountState; reason?: string; detail?: string; snapshotCount: number; lastScannedAt: string | null }
export interface BreakoutRow { watchlistId: string; platform: Platform; handle: string; postKey: string; postUrl: string; postedAt: string; caption: string | null; thumbnail: string | null; summary: string; velocity: Extract<Velocity, { state: "ready" }> }
export interface BreakoutsResp { accounts: AccountRow[]; breakouts: BreakoutRow[]; generatedAt: string }
export interface EvidenceResp {
  watchlistId: string; platform: Platform; handle: string; postKey: string; postUrl: string; postedAt: string; summary: string; velocity: Velocity;
  observed: { snapshots: Array<{ observedAt: string; views: number | null; ageHours: number }>; caption: string | null; thumbnail: string | null; transcript: string | null; transcriptNote: string; formatEvidence: string | null };
  baseline: Array<{ postKey: string; postUrl: string; postedAt: string }>;
  tentativePattern: { label: string | null; note: string };
}
export interface IdeaRow { key: string; source: "competitor" | "self"; platform: Platform; title: string; why: string; sourceUrl: string | null; adapt: Record<string, string> }
export interface IdeasResp { ideas: IdeaRow[]; insufficient: Array<{ source: "competitor" | "self"; platform: Platform; reason: string }> }
export interface Draft {
  id: string; platform: Platform | null; sourceKind: "competitor" | "self" | "scratch"; sourceUrl: string | null; sourceRef: any;
  angle: string; targetFormat: TargetFormat; editPlan: string; reelHook: string; reelCaption: string; shortHook: string; shortTitle: string;
  readyAt: string | null; livePosts: Array<{ platform: Platform; contentPostId: string; url: string }>; status: string; updatedAt: string | null;
}
export type DraftEdit = Partial<Pick<Draft, "angle" | "targetFormat" | "editPlan" | "reelHook" | "reelCaption" | "shortHook" | "shortTitle">>;

export interface CreatorApi {
  breakouts(platform: PlatformFilter): Promise<BreakoutsResp>;
  evidence(watchlistId: string, postKey: string): Promise<EvidenceResp>;
  addAccount(platform: Platform, url: string): Promise<{ id: string }>;
  removeAccount(id: string): Promise<void>;
  ideas(platform: PlatformFilter): Promise<IdeasResp>;
  drafts(): Promise<Draft[]>;
  createDraft(body: Record<string, unknown>): Promise<Draft>;
  getDraft(id: string): Promise<Draft>;
  saveDraft(id: string, edit: DraftEdit): Promise<Draft>;
  writeDraft(id: string): Promise<{ proposal: DraftEdit }>;
  markReady(id: string): Promise<Draft>;
  attachLive(id: string, body: { platform: Platform; url: string; postedAt: string }): Promise<Draft & { trackingPath: string }>;
}

const q = (p: PlatformFilter) => (p === "all" ? "" : `?platform=${p}`);
export const realCreatorApi: CreatorApi = {
  breakouts: (p) => apiRequest("GET", `/api/creator/breakouts${q(p)}`),
  evidence: (w, k) => apiRequest("GET", `/api/creator/evidence?watchlistId=${encodeURIComponent(w)}&postKey=${encodeURIComponent(k)}`),
  addAccount: (platform, url) => apiRequest("POST", "/api/creator/watch-accounts", { platform, url }),
  removeAccount: (id) => apiRequest("DELETE", `/api/creator/watch-accounts/${id}`),
  ideas: (p) => apiRequest("GET", `/api/creator/ideas${q(p)}`),
  drafts: () => apiRequest("GET", "/api/creator/drafts"),
  createDraft: (b) => apiRequest("POST", "/api/creator/drafts", b),
  getDraft: (id) => apiRequest("GET", `/api/creator/drafts/${id}`),
  saveDraft: (id, e) => apiRequest("PATCH", `/api/creator/drafts/${id}`, e),
  writeDraft: (id) => apiRequest("POST", "/api/ai/creator-draft", { draftId: id }), // metered like script generation
  markReady: (id) => apiRequest("POST", `/api/creator/drafts/${id}/ready`),
  attachLive: (id, b) => apiRequest("POST", `/api/creator/drafts/${id}/live-url`, b),
};

export interface CreatorNav { go(path: string): void; draftId(): string | null }
export const CreatorApiContext = createContext<CreatorApi>(realCreatorApi);
export const CreatorNavContext = createContext<CreatorNav | null>(null);
export const useCreatorApi = () => useContext(CreatorApiContext);
export const useCreatorNav = () => { const n = useContext(CreatorNavContext); if (!n) throw new Error("CreatorNavContext missing"); return n; };

/** Post Next lives inside Content Ideas: one navigation scheme (`/post-next` only redirects here). */
export const postNextPath = (draftId?: string | null) => `/ai-ideas?tab=post-next${draftId ? `&draft=${encodeURIComponent(draftId)}` : ""}`;

export const PLATFORM_LABEL: Record<Platform, string> = { instagram: "Instagram", youtube: "YouTube" };
export const FORMAT_LABEL: Record<TargetFormat, string> = { reel: "Reel", short: "Short", both: "Both" };
export const errMsg = (e: any) => (e?.message ? String(e.message).replace(/^\d+:\s*/, "") : "Something went wrong");
