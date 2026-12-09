import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import ClientLayout from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import {
  Trophy, Loader2, RefreshCw, Trash2, Link2, Youtube, Instagram, Globe, FileText, AlertTriangle, ExternalLink, Sparkles,
} from "lucide-react";
import { detectSourceType, type WinnerItem, type WinnerSourceType } from "@shared/winnersBoard";

const ACCENT = "#2e78ef";
const CARD = "#ffffff";
const BORDER = "rgba(20,30,60,0.12)";

const SOURCE_META: Record<WinnerSourceType, { label: string; color: string; icon: any }> = {
  url_youtube: { label: "YouTube", color: "#f87171", icon: Youtube },
  url_instagram: { label: "Instagram", color: "#e879f9", icon: Instagram },
  url_page: { label: "Landing page", color: "#4ade80", icon: Globe },
  transcript: { label: "Transcript", color: "#fbbf24", icon: FileText },
  pdf_text: { label: "PDF text", color: "#60a5fa", icon: FileText },
};

const PARTS: { key: "hook" | "angle" | "proof" | "cta"; label: string; color: string }[] = [
  { key: "hook", label: "Hook", color: "#f59e0b" },
  { key: "angle", label: "Angle", color: "#2e78ef" },
  { key: "proof", label: "Proof", color: "#34d399" },
  { key: "cta", label: "CTA", color: "#e879f9" },
];

function SourceBadge({ type }: { type: WinnerSourceType }) {
  const m = SOURCE_META[type] || SOURCE_META.transcript;
  const Icon = m.icon;
  return (
    <span data-testid={`badge-source-${type}`} className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full"
      style={{ color: m.color, background: `${m.color}1a`, border: `1px solid ${m.color}40` }}>
      <Icon size={11} /> {m.label}
    </span>
  );
}

function WinnerCard({ item, onDelete, onReanalyze, busy }: { item: WinnerItem; onDelete: () => void; onReanalyze: () => void; busy: "reanalyze" | "delete" | null }) {
  const [confirming, setConfirming] = useState(false);
  const a = item.analysis;
  return (
    <div data-testid={`card-winner-${item.id}`} className="rounded-2xl p-5 flex flex-col gap-4" style={{ background: CARD, border: `1px solid ${BORDER}` }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1.5"><SourceBadge type={item.sourceType} /></div>
          <h3 className="text-[15px] font-semibold text-slate-900 leading-snug break-words">{item.title || "Untitled"}</h3>
          {item.url && (
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs mt-1 hover:underline break-all" style={{ color: "#94a3b8" }}>
              <ExternalLink size={11} className="shrink-0" /> {item.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70)}
            </a>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button size="sm" variant="ghost" onClick={onReanalyze} disabled={!!busy} title="Re-run the analysis" data-testid={`button-reanalyze-${item.id}`}
            className="h-8 px-2 text-slate-700 hover:text-slate-900">
            {busy === "reanalyze" ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
            <span className="ml-1.5 text-xs">Re-analyze</span>
          </Button>
          {confirming ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => { setConfirming(false); onDelete(); }} disabled={!!busy} data-testid={`button-confirm-delete-${item.id}`} className="h-8 px-2 text-red-600 hover:text-red-700 text-xs">Delete</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} className="h-8 px-2 text-slate-500 text-xs">Cancel</Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirming(true)} disabled={!!busy} title="Delete" aria-label="Delete" data-testid={`button-delete-${item.id}`}
              className="h-8 w-8 p-0 text-slate-500 hover:text-red-600">
              {busy === "delete" ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            </Button>
          )}
        </div>
      </div>

      {a ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {PARTS.map(p => (
              <div key={p.key} className="rounded-xl p-3.5" style={{ background: "#f6f8fc", border: `1px solid ${BORDER}`, borderLeft: `3px solid ${p.color}` }}>
                <div className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: p.color }}>{p.label}</div>
                <p className="text-[13px] leading-relaxed text-slate-800 break-words">{a[p.key] || <span className="text-slate-400">Not found in this content</span>}</p>
              </div>
            ))}
          </div>
          {a.whyItWorked && (
            <div className="flex gap-2 text-[13px] leading-relaxed text-slate-700 rounded-xl p-3.5" style={{ background: "rgba(46,120,239,0.07)", border: "1px solid rgba(46,120,239,0.2)" }}>
              <Sparkles size={14} className="shrink-0 mt-0.5" style={{ color: ACCENT }} />
              <p><span className="font-semibold text-slate-900">Why it worked: </span>{a.whyItWorked}</p>
            </div>
          )}
        </>
      ) : (
        <p className="text-sm text-slate-500">No breakdown saved for this item. Try Re-analyze.</p>
      )}
    </div>
  );
}

export default function WinnersBoard() {
  const qc = useQueryClient();
  const [input, setInput] = useState("");
  const [textType, setTextType] = useState<"transcript" | "pdf_text">("transcript");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [rowBusy, setRowBusy] = useState<Record<string, "reanalyze" | "delete">>({});

  const trimmed = input.trim();
  const detected: WinnerSourceType = trimmed ? detectSourceType(trimmed) : "transcript";
  const isUrl = detected.startsWith("url_");
  const sourceType: WinnerSourceType = isUrl ? detected : textType;

  const list = useQuery<{ items: WinnerItem[] }>({ queryKey: ["/api/winners"] });
  const items = list.data?.items ?? [];

  const add = useMutation({
    mutationFn: () => apiRequest("POST", "/api/winners", isUrl
      ? { sourceType, url: trimmed, title: title.trim() || undefined }
      : { sourceType, text: trimmed, title: title.trim() || undefined }),
    onSuccess: () => { setInput(""); setTitle(""); setError(null); qc.invalidateQueries({ queryKey: ["/api/winners"] }); },
    onError: (e: any) => setError({ message: e?.message || "Something went wrong.", code: e?.data?.code }),
  });

  const setBusy = (id: string, v: "reanalyze" | "delete" | null) => setRowBusy(prev => { const n = { ...prev }; if (v) n[id] = v; else delete n[id]; return n; });

  const reanalyze = async (id: string) => {
    setBusy(id, "reanalyze"); setError(null);
    try { await apiRequest("POST", `/api/winners/${id}/reanalyze`); await qc.invalidateQueries({ queryKey: ["/api/winners"] }); }
    catch (e: any) { setError({ message: e?.message || "Re-analysis failed.", code: e?.data?.code }); }
    finally { setBusy(id, null); }
  };
  const remove = async (id: string) => {
    setBusy(id, "delete"); setError(null);
    try { await apiRequest("DELETE", `/api/winners/${id}`); await qc.invalidateQueries({ queryKey: ["/api/winners"] }); }
    catch (e: any) { setError({ message: e?.message || "Couldn't delete that item." }); }
    finally { setBusy(id, null); }
  };

  const canSubmit = trimmed.length > 0 && !add.isPending;

  return (
    <ClientLayout>
      <div className="max-w-5xl mx-auto px-5 py-8" data-testid="page-winners">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "rgba(46,120,239,0.12)", border: "1px solid rgba(46,120,239,0.3)" }}>
            <Trophy size={18} style={{ color: ACCENT }} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Winners Board</h1>
        </div>
        <p className="text-sm text-slate-500 mb-6">Drop in content that already works. Get its Hook, Angle, Proof and CTA side by side.</p>

        <div className="rounded-2xl p-4 mb-4" style={{ background: CARD, border: `1px solid ${BORDER}` }}>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={isUrl ? 2 : 4}
            placeholder="Paste a YouTube link, Instagram reel link, landing page URL, or paste a transcript / PDF text"
            data-testid="input-winners-source"
            className="w-full bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none resize-y rounded-lg p-3"
            style={{ border: `1px solid ${BORDER}` }}
          />
          <div className="flex flex-wrap items-center gap-3 mt-3">
            {trimmed && (
              <span className="inline-flex items-center gap-2 text-xs text-slate-500">
                {isUrl ? <><Link2 size={12} /> Detected:</> : <>Treat as:</>}
                {isUrl ? <SourceBadge type={detected} /> : (
                  <select value={textType} onChange={(e) => setTextType(e.target.value as any)} data-testid="select-text-type"
                    className="text-xs rounded-md px-2 py-1 bg-white text-slate-800" style={{ border: `1px solid ${BORDER}` }}>
                    <option value="transcript" className="bg-white">Transcript</option>
                    <option value="pdf_text" className="bg-white">PDF text</option>
                  </select>
                )}
              </span>
            )}
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" maxLength={200} data-testid="input-winners-title"
              className="flex-1 min-w-[160px] text-xs rounded-md px-2.5 py-1.5 bg-white text-slate-800 placeholder:text-slate-400 outline-none" style={{ border: `1px solid ${BORDER}` }} />
            <Button onClick={() => { setError(null); add.mutate(); }} disabled={!canSubmit} data-testid="button-analyze" style={{ background: ACCENT }} className="text-slate-900">
              {add.isPending ? <><Loader2 size={14} className="animate-spin mr-2" /> Analysing…</> : "Analyse"}
            </Button>
          </div>
        </div>

        {error && (
          <div role="alert" data-testid="winners-error" className="rounded-xl p-4 mb-4 flex gap-3 items-start" style={{ background: "rgba(248,113,113,0.10)", border: "1px solid rgba(248,113,113,0.3)" }}>
            <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-600" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-red-800 leading-relaxed">{error.message}</p>
              {isUrl && (
                <button type="button" onClick={() => { setInput(""); setError(null); }} data-testid="button-paste-instead" className="mt-2 text-xs font-semibold underline text-red-900">
                  Paste text instead
                </button>
              )}
            </div>
          </div>
        )}

        {list.isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="animate-spin text-slate-500" /></div>
        ) : list.isError ? (
          <p className="text-sm text-red-300 py-10 text-center" data-testid="winners-load-error">Couldn't load your board. Refresh to try again.</p>
        ) : items.length === 0 ? (
          <div data-testid="winners-empty" className="rounded-2xl p-10 text-center" style={{ background: CARD, border: `1px dashed ${BORDER}` }}>
            <Trophy size={28} className="mx-auto mb-3" style={{ color: ACCENT }} />
            <h2 className="text-lg font-semibold text-slate-900 mb-1">Your board is empty</h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto mb-5">Drop in something that already performs and we'll break it down into the parts you can reuse.</p>
            <ul className="text-sm text-slate-700 max-w-sm mx-auto text-left space-y-2">
              <li className="flex gap-2"><Youtube size={15} className="mt-0.5 shrink-0 text-red-600" /> A YouTube video link (we read its transcript)</li>
              <li className="flex gap-2"><Globe size={15} className="mt-0.5 shrink-0 text-green-600" /> A landing page or sales page URL</li>
              <li className="flex gap-2"><Instagram size={15} className="mt-0.5 shrink-0 text-fuchsia-600" /> An Instagram reel link, or paste its caption (reel links often need a login)</li>
              <li className="flex gap-2"><FileText size={15} className="mt-0.5 shrink-0 text-amber-600" /> Any transcript or PDF text, pasted in</li>
            </ul>
          </div>
        ) : (
          <div className="flex flex-col gap-4" data-testid="winners-board">
            {items.map(it => (
              <WinnerCard key={it.id} item={it} busy={rowBusy[it.id] ?? null} onDelete={() => remove(it.id)} onReanalyze={() => reanalyze(it.id)} />
            ))}
          </div>
        )}
      </div>
    </ClientLayout>
  );
}
