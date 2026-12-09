// Settings → Brand Voice: shows the voice Oravini built from your real Instagram captions.
import { Loader2, Mic2, RefreshCw } from "lucide-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

const KEY = ["/api/brand-voice/status"];

type Status = {
  minCaptions: number;
  captionCount: number;
  eligible: boolean;
  reason: "no_data" | "too_few" | "no_profile" | "stale" | "fresh";
  brandVoice: null | {
    tone: string; voiceFingerprint: string; sentenceStructure: string; punctuationStyle: string;
    perspective: string; uniquePatterns: string[] | null; analyzedPostsCount: number; lastAnalyzedAt: string | null;
  };
};

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "never");

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 border-b border-white/5 last:border-0">
      <span className="text-xs text-zinc-500">{label}</span>
      <span className="text-sm text-white text-right">{value}</span>
    </div>
  );
}

export default function BrandVoiceCard() {
  const { toast } = useToast();
  const { data, isLoading, isError } = useQuery<Status>({
    queryKey: KEY,
    queryFn: () => apiRequest("GET", "/api/brand-voice/status"),
  });
  const regen = useMutation({
    mutationFn: () => apiRequest("POST", "/api/brand-voice/regenerate"),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: KEY }); toast({ title: "Voice updated", description: "Rebuilt from your latest posts." }); },
    onError: (e: any) => toast({ title: "Couldn't regenerate", description: e.message, variant: "destructive" }),
  });

  const p = data?.brandVoice ?? null;
  const min = data?.minCaptions ?? 5;
  const count = data?.captionCount ?? 0;
  const locked = !data?.eligible;

  return (
    <div className="mt-4" data-testid="settings-brand-voice">
      <div className="rounded-2xl p-6" style={{ background: "rgba(124,127,240,0.04)", border: "1px solid rgba(124,127,240,0.16)" }}>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: "rgba(124,127,240,0.12)", border: "1px solid rgba(124,127,240,0.22)" }}>
            <Mic2 className="w-4 h-4" style={{ color: "#7c7ff0" }} />
          </div>
          <div className="flex-1">
            <p className="text-sm font-bold text-white">Brand Voice</p>
            <p className="text-xs text-zinc-500">How you actually sound, pulled from your Instagram captions</p>
          </div>
          <button
            onClick={() => regen.mutate()}
            disabled={locked || regen.isPending || isLoading}
            data-testid="brand-voice-regenerate"
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-white disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ background: "rgba(124,127,240,0.18)", border: "1px solid rgba(124,127,240,0.3)" }}
          >
            {regen.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Regenerate
          </button>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-zinc-500"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading your voice…</div>
        ) : isError ? (
          <p className="text-xs text-zinc-500">Couldn't load your brand voice. Refresh to try again.</p>
        ) : (
          <>
            {locked && (
              <p className="text-xs text-zinc-400 mb-4 p-3 rounded-lg" data-testid="brand-voice-locked" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                {count === 0
                  ? `No synced Instagram posts yet. Connect Instagram and sync, and we'll build your voice once we have ${min}+ captions.`
                  : `We've only got ${count} Instagram caption${count === 1 ? "" : "s"} so far. Need ${min}+ to read your voice, so Regenerate is off until then.`}
              </p>
            )}
            {p ? (
              <div data-testid="brand-voice-profile">
                <p className="text-sm text-white font-semibold mb-3" data-testid="brand-voice-fingerprint">{p.voiceFingerprint}</p>
                <Row label="Tone" value={p.tone} />
                <Row label="Sentence structure" value={p.sentenceStructure} />
                <Row label="Punctuation style" value={p.punctuationStyle} />
                <div className="flex items-start justify-between gap-4 py-2 border-b border-white/5">
                  <span className="text-xs text-zinc-500">Signature patterns</span>
                  <span className="flex flex-wrap justify-end gap-1.5">
                    {(p.uniquePatterns ?? []).length
                      ? (p.uniquePatterns ?? []).map((x) => <span key={x} className="text-[11px] px-2 py-0.5 rounded-full text-white" style={{ background: "rgba(124,127,240,0.18)" }}>{x}</span>)
                      : <span className="text-sm text-zinc-500">None spotted yet</span>}
                  </span>
                </div>
                <Row label="Posts analyzed" value={String(p.analyzedPostsCount)} />
                <Row label="Last analyzed" value={when(p.lastAnalyzedAt)} />
                <p className="text-[11px] text-zinc-600 mt-3">Refreshes itself every week. AI tools use this to write like you.</p>
              </div>
            ) : !locked ? (
              <p className="text-xs text-zinc-400">No voice yet. Hit Regenerate and we'll build it from your {count} latest captions.</p>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
