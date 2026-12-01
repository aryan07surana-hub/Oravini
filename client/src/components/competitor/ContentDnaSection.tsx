// Content DNA: the winning patterns (hooks, formats, topics, length, posting rhythm) of a competitor,
// the whole watchlist, or your own content, with a side-by-side comparison.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { ContentDna, DnaStat, DnaGap } from "@shared/contentDna";
import { Dna, Trophy, Clock, Hash, Type, Layers } from "lucide-react";

type Resp = { scope: string; handles: string[]; dna: ContentDna; mine: ContentDna | null; gaps: DnaGap[] };
const pct = (x: number) => `${Math.round(x * 100)}%`;

function Bars({ title, icon: Icon, stats, testId }: { title: string; icon: any; stats: DnaStat[]; testId: string }) {
  const max = Math.max(1, ...stats.map(s => s.share));
  return (
    <div className="rounded-2xl border border-border bg-card p-4" data-testid={testId}>
      <p className="text-sm font-bold text-foreground flex items-center gap-2 mb-3"><Icon className="w-4 h-4 text-violet-400" />{title}</p>
      {stats.length === 0 && <p className="text-xs text-muted-foreground">Not enough data yet.</p>}
      <div className="space-y-2.5">
        {stats.map(s => (
          <div key={s.key}>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-foreground font-medium truncate pr-2">{s.label}</span>
              <span className="text-muted-foreground whitespace-nowrap">{pct(s.share)} of posts{s.winnerShare > 0 ? ` · ${pct(s.winnerShare)} of top posts` : ""}</span>
            </div>
            <div className="h-2 rounded-full bg-muted/40 overflow-hidden"><div className="h-full rounded-full bg-violet-500" style={{ width: `${(s.share / max) * 100}%` }} /></div>
            {s.example && <p className="text-[11px] text-muted-foreground mt-1 italic truncate">"{s.example}"</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

function DnaView({ dna, heading }: { dna: ContentDna; heading: string }) {
  const r = dna.rhythm;
  const maxDay = Math.max(1, ...r.byWeekday.map(d => d.count));
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-violet-500/30 bg-violet-500/5 p-4">
        <p className="text-sm font-black text-foreground flex items-center gap-2"><Dna className="w-4 h-4 text-violet-400" />{heading}</p>
        <p className="text-[11px] text-muted-foreground mb-2">Based on {dna.sampleSize} posts. "Top posts" are the best 25% by engagement ({dna.winnersCount}).</p>
        <ul className="space-y-1.5">{dna.summary.map((s, i) => <li key={i} className="text-sm text-foreground">• {s}</li>)}</ul>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Bars title="Hooks" icon={Type} stats={dna.hooks} testId="dna-hooks" />
        <Bars title="Formats" icon={Layers} stats={dna.formats} testId="dna-formats" />
        <Bars title="Caption length" icon={Type} stats={dna.length} testId="dna-length" />
        <Bars title="Topics" icon={Hash} stats={dna.topics} testId="dna-topics" />
      </div>
      <div className="rounded-2xl border border-border bg-card p-4" data-testid="dna-rhythm">
        <p className="text-sm font-bold text-foreground flex items-center gap-2 mb-3"><Clock className="w-4 h-4 text-violet-400" />Posting rhythm</p>
        <div className="flex flex-wrap gap-6 text-xs mb-3">
          <div><p className="text-muted-foreground">Posts per week</p><p className="text-lg font-black text-foreground">{r.postsPerWeek ?? "n/a"}</p></div>
          <div><p className="text-muted-foreground">Typical gap</p><p className="text-lg font-black text-foreground">{r.medianGapDays != null ? `${r.medianGapDays} d` : "n/a"}</p></div>
          <div><p className="text-muted-foreground">Best day</p><p className="text-lg font-black text-foreground">{r.bestDay ?? "n/a"}</p></div>
          <div><p className="text-muted-foreground">Best window</p><p className="text-lg font-black text-foreground">{r.bestDayPart ?? "n/a"}</p></div>
        </div>
        <div className="flex items-end gap-2 h-16">
          {r.byWeekday.map(d => (
            <div key={d.day} className="flex-1 flex flex-col items-center gap-1">
              <div className="w-full rounded-t bg-violet-500/70" style={{ height: `${(d.count / maxDay) * 100}%`, minHeight: d.count ? 3 : 0 }} title={`${d.count} posts`} />
              <span className="text-[10px] text-muted-foreground">{d.day}</span>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-muted-foreground mt-2">Days and windows use UTC post times.</p>
      </div>
      {dna.topPosts.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-4">
          <p className="text-sm font-bold text-foreground flex items-center gap-2 mb-2"><Trophy className="w-4 h-4 text-amber-400" />Top posts</p>
          {dna.topPosts.map((p, i) => (
            <div key={i} className="text-xs py-1.5 border-t border-border/50 first:border-0 flex gap-2">
              <span className="text-muted-foreground w-14 flex-shrink-0">{p.format}</span>
              <span className="flex-1 text-foreground truncate">{p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="hover:underline">{p.hook || "(no caption)"}</a> : (p.hook || "(no caption)")}</span>
              <span className="text-muted-foreground">{p.score.toLocaleString("en-US")} pts</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ContentDnaSection({ onOpenWatchlist, onOpenMyDna }: { onOpenWatchlist: () => void; onOpenMyDna: () => void }) {
  const [target, setTarget] = useState<string>("all");
  const [compare, setCompare] = useState(false);
  const { data: watchlist = [] } = useQuery<any[]>({ queryKey: ["/api/competitor/watchlist"], queryFn: () => apiRequest("GET", "/api/competitor/watchlist") });
  const { data, isLoading, error } = useQuery<Resp>({
    queryKey: ["/api/competitor/content-dna", target, compare],
    queryFn: () => apiRequest("GET", `/api/competitor/content-dna?watchlistId=${encodeURIComponent(target)}${compare ? "&compare=mine" : ""}`),
  });
  const name = target === "all" ? "Whole watchlist" : `@${(watchlist.find(w => w.id === target)?.handle || "competitor").replace(/^@/, "")}`;

  return (
    <div className="space-y-5" data-testid="content-dna-section">
      <div className="flex flex-wrap items-center gap-3">
        <select value={target} onChange={e => setTarget(e.target.value)} className="bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground" data-testid="dna-target">
          <option value="all">Whole watchlist</option>
          {watchlist.map(w => <option key={w.id} value={w.id}>@{String(w.handle).replace(/^@/, "")}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
          <input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} data-testid="dna-compare" />
          Compare with my own Content DNA
        </label>
        <button type="button" onClick={onOpenMyDna} className="ml-auto text-xs font-semibold text-violet-400 hover:underline">Build my AI Content DNA profile</button>
      </div>

      {isLoading && <div className="h-40 rounded-2xl bg-muted/20 animate-pulse" />}
      {error && <p className="text-sm text-red-400">Could not load Content DNA. Try again in a moment.</p>}
      {data && data.dna.sampleSize === 0 && (
        <div className="rounded-2xl border border-border bg-card p-8 text-center">
          <p className="text-sm font-bold text-foreground mb-1">No posts to learn from yet</p>
          <p className="text-xs text-muted-foreground mb-3">Add competitors to your watch list. Their posts are scanned automatically and the DNA builds from them.</p>
          <button type="button" onClick={onOpenWatchlist} className="text-xs font-bold bg-violet-500 text-white px-4 py-2 rounded-lg">Open watch list</button>
        </div>
      )}
      {data && data.dna.sampleSize > 0 && <DnaView dna={data.dna} heading={`${name} Content DNA`} />}

      {data && compare && (
        <div className="space-y-4" data-testid="dna-compare-panel">
          {!data.mine || data.mine.sampleSize === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
              Your own Content DNA is built from the posts you track in Content Tracking. Add a few posts there (10 or more works best) and it shows up here next to theirs.
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
                <p className="text-sm font-black text-foreground mb-2">How your DNA differs</p>
                {data.gaps.length === 0 && <p className="text-xs text-muted-foreground">No major gaps found. Your patterns match theirs.</p>}
                <div className="space-y-2">
                  {data.gaps.map((g, i) => (
                    <div key={i} className="text-xs border-t border-border/40 first:border-0 pt-2 first:pt-0">
                      <p className="font-bold text-foreground">{g.area}</p>
                      <p className="text-muted-foreground">You: {g.mine} · Them: {g.theirs}</p>
                      <p className="text-foreground">{g.tip}</p>
                    </div>
                  ))}
                </div>
              </div>
              <DnaView dna={data.mine} heading="Your Content DNA" />
            </>
          )}
        </div>
      )}
    </div>
  );
}
