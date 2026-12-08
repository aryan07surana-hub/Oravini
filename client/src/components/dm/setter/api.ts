import { apiRequest } from "@/lib/queryClient";

export type Intent = "answer_question" | "engage" | "qualify" | "handle_objection" | "book_call" | "follow_up";
export interface Draft { intent: Intent; label: string; text: string }
export interface WindowInfo { inside: boolean; lastInboundAt: string | null }
export interface InboxItem {
  senderId: string; senderUsername: string | null; preview: string | null; window: WindowInfo;
  aiEnabled: boolean; humanTakeoverAt: string | null; leadStatus: string | null;
  autoEligible?: boolean; autoReason?: string;
}
export interface SuggestResult {
  drafts: Draft[]; suggestionId: string | null; window: WindowInfo; aiEnabled: boolean;
  blocked?: boolean; reason?: "unqualified" | "opted_out" | "takeover"; message?: string;
}
/** What the Send DM composer is told when a pill is clicked. */
export interface SetterDraftRef { senderId: string; suggestionId: string; chosenIndex: number; originalText: string; windowInside: boolean }

export const INTENT_CHIP: Record<Intent, string> = {
  answer_question: "Question", engage: "Engaging", qualify: "Qualify", book_call: "Book call", handle_objection: "Objection", follow_up: "Follow-up",
};
export const INTENT_COLOR: Record<Intent, string> = {
  answer_question: "bg-sky-500/15 text-sky-400 border-sky-500/30", engage: "bg-pink-500/15 text-pink-400 border-pink-500/30",
  qualify: "bg-violet-500/15 text-violet-400 border-violet-500/30", book_call: "bg-green-500/15 text-green-400 border-green-500/30",
  handle_objection: "bg-orange-500/15 text-orange-400 border-orange-500/30", follow_up: "bg-slate-500/15 text-slate-300 border-slate-500/30",
};

export const qs = (clientId?: string, extra: Record<string, string> = {}) => {
  const p = new URLSearchParams(extra);
  if (clientId) p.set("clientId", clientId);
  const s = p.toString();
  return s ? `?${s}` : "";
};

/** Called after ANY manual send: pauses suggestions for that sender ("You (AI paused)"). Never throws. */
export async function markSetterTakeover(recipientId: string, clientId?: string) {
  if (!recipientId) return;
  try { await apiRequest("POST", `/api/dm/setter/state${qs(clientId)}`, { senderId: recipientId, takeover: true }); } catch { /* best effort */ }
}

export async function recordSetterChoice(ref: SetterDraftRef, finalText: string, clientId?: string) {
  try { await apiRequest("POST", `/api/dm/setter/suggest/${ref.suggestionId}/choose${qs(clientId)}`, { chosenIndex: ref.chosenIndex, editedText: finalText, sent: true }); } catch { /* best effort */ }
}

export function timeAgo(iso: string | null): string {
  if (!iso) return "unknown";
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now"; if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60); if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** Word-level diff (LCS) for highlighting what the human changed. */
export function wordDiff(a: string, b: string): { text: string; kind: "same" | "add" | "del" }[] {
  const x = a.split(/\s+/).filter(Boolean), y = b.split(/\s+/).filter(Boolean);
  const dp = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--)
    dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { text: string; kind: "same" | "add" | "del" }[] = [];
  let i = 0, j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { out.push({ text: x[i], kind: "same" }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ text: x[i++], kind: "del" });
    else out.push({ text: y[j++], kind: "add" });
  }
  while (i < x.length) out.push({ text: x[i++], kind: "del" });
  while (j < y.length) out.push({ text: y[j++], kind: "add" });
  return out;
}
