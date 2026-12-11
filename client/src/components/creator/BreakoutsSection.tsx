import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Instagram, Youtube, Flame, Loader2, ExternalLink, Plus, AlertTriangle, Info, Trash2 } from "lucide-react";
import type { Platform, TargetFormat, AccountState } from "@shared/creatorEvidence";
import { MIN_PRIOR_POSTS, SAME_AGE_HOURS, BREAKOUT_MULTIPLE } from "@shared/creatorEvidence";
import LeadPanel, { OnBlueTabs } from "./LeadPanel";
import { useCreatorApi, useCreatorNav, errMsg, postNextPath, PLATFORM_LABEL, FORMAT_LABEL, type PlatformFilter, type AccountRow, type BreakoutRow } from "@/lib/creatorApi";

const STATE_STYLE: Record<AccountState, { label: string; cls: string }> = {
  ready: { label: "Ready", cls: "bg-emerald-500/10 text-emerald-600 border-emerald-500/30" },
  learning: { label: "Learning", cls: "bg-amber-500/10 text-amber-600 border-amber-500/30" },
  unavailable: { label: "Unavailable", cls: "bg-muted text-muted-foreground border-border" },
};
export function StateBadge({ state }: { state: AccountState }) {
  const s = STATE_STYLE[state];
  return <span data-testid={`badge-state-${state}`} className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full border ${s.cls}`}>{s.label}</span>;
}
export const PlatformIcon = ({ p, className = "w-3.5 h-3.5" }: { p: Platform; className?: string }) => (p === "instagram" ? <Instagram className={className} /> : <Youtube className={className} />);
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

function AddAccount({ onAdded }: { onAdded: () => void }) {
  const api = useCreatorApi();
  const [platform, setPlatform] = useState<Platform>("instagram");
  const [url, setUrl] = useState("");
  const m = useMutation({ mutationFn: () => api.addAccount(platform, url.trim()), onSuccess: () => { setUrl(""); onAdded(); } });
  return (
    <div className="space-y-1.5">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (url.trim()) m.mutate(); }}>
        <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)} aria-label="Platform" data-testid="select-add-platform"
          className="h-9 rounded-md border border-input bg-background px-2 text-sm">
          <option value="instagram">Instagram profile</option><option value="youtube">YouTube channel</option>
        </select>
        <Input value={url} onChange={(e) => setUrl(e.target.value)} className="h-9 flex-1 min-w-[200px]" data-testid="input-add-account"
          placeholder={platform === "instagram" ? "instagram.com/handle or @handle" : "youtube.com/@channel"} />
        <Button type="submit" size="sm" disabled={!url.trim() || m.isPending} data-testid="button-add-account">
          {m.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}<span className="ml-1">Watch</span>
        </Button>
      </form>
      {m.isError && <p role="alert" data-testid="text-add-error" className="text-xs text-destructive">{errMsg(m.error)} Nothing was added; fix the link and try again.</p>}
    </div>
  );
}

function AccountsList({ accounts, onRemove }: { accounts: AccountRow[]; onRemove: (id: string) => void }) {
  if (!accounts.length) return null;
  return (
    <ul className="space-y-1.5" data-testid="list-accounts">
      {accounts.map((a) => (
        <li key={a.id} className="text-xs" data-testid={`account-${a.id}`}>
          <div className="flex items-center gap-2">
            <PlatformIcon p={a.platform} /><span className="font-semibold text-foreground">{a.handle}</span><StateBadge state={a.state} />
            <button aria-label={`Stop watching ${a.handle}`} onClick={() => onRemove(a.id)} className="ml-auto text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
          {a.state !== "ready" && a.detail && <p className="mt-0.5 ml-5 text-muted-foreground leading-snug" data-testid={`reason-${a.id}`}>{a.detail}</p>}
        </li>
      ))}
    </ul>
  );
}

function Review({ b, onClose }: { b: BreakoutRow; onClose: () => void }) {
  const api = useCreatorApi(); const nav = useCreatorNav();
  const ev = useQuery({ queryKey: ["creator-evidence", b.watchlistId, b.postKey], queryFn: () => api.evidence(b.watchlistId, b.postKey) });
  const [angle, setAngle] = useState("");
  const [format, setFormat] = useState<TargetFormat>(b.platform === "youtube" ? "short" : "reel");
  const adapt = useMutation({
    mutationFn: () => api.createDraft({ sourceKind: "competitor", watchlistId: b.watchlistId, postKey: b.postKey, angle, targetFormat: format }),
    onSuccess: (d) => nav.go(postNextPath(d.id)), // navigates only after the draft is saved
  });
  const v = ev.data?.velocity;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto" data-testid="dialog-review">
        <DialogHeader><DialogTitle className="text-base">{b.handle} · {PLATFORM_LABEL[b.platform]} breakout</DialogTitle></DialogHeader>
        {ev.isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
        {ev.isError && <p role="alert" className="text-sm text-destructive">Couldn't load evidence: {errMsg(ev.error)}</p>}
        {ev.data && v && (
          <div className="grid gap-4 lg:grid-cols-2 text-sm">
            <section data-testid="section-observed" className="rounded-xl border border-border bg-card p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-2">Observed (fetched from the platform)</h3>
              <a href={ev.data.postUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline text-xs break-all"><ExternalLink className="w-3 h-3 shrink-0" />{ev.data.postUrl}</a>
              <p className="text-xs text-muted-foreground mt-1">Posted {new Date(ev.data.postedAt).toLocaleString()}</p>
              <table className="w-full mt-2 text-xs"><thead><tr className="text-left text-muted-foreground"><th className="font-medium py-1">Snapshot taken</th><th className="font-medium">Post age</th><th className="font-medium text-right">Views</th></tr></thead>
                <tbody>{ev.data.observed.snapshots.map((s) => (<tr key={s.observedAt} className="border-t border-border"><td className="py-1">{new Date(s.observedAt).toLocaleString()}</td><td>{s.ageHours}h</td><td className="text-right">{s.views == null ? "—" : fmt(s.views)}</td></tr>))}</tbody></table>
              {v.state === "ready" && (
                <p className="mt-2 text-xs" data-testid="text-baseline">Compared with this account's {v.priorCount} earlier verified short-form posts, each measured at ~{SAME_AGE_HOURS}h: median <b>{fmt(v.medianViews)}</b> views → this post is <b>{v.ratio.toFixed(1)}×</b>. The candidate is excluded from the median.</p>
              )}
              {ev.data.observed.caption && <blockquote className="mt-2 text-xs border-l-2 border-border pl-3 text-foreground/80 whitespace-pre-wrap">{ev.data.observed.caption}</blockquote>}
              <p className="mt-2 text-xs text-muted-foreground" data-testid="text-transcript-note">{ev.data.observed.transcriptNote}</p>
              {ev.data.observed.transcript && <p className="mt-1 text-xs whitespace-pre-wrap max-h-32 overflow-y-auto border border-border rounded-md p-2">{ev.data.observed.transcript}</p>}
            </section>
            <div className="space-y-4">
              <section data-testid="section-tentative" className="rounded-xl bg-muted/40 border border-dashed border-border p-4">
                <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-1">Tentative pattern (not evidence)</h3>
                <p className="text-xs">{ev.data.tentativePattern.label ? `The text ${ev.data.tentativePattern.label}.` : "Not enough text captured to label a pattern."} {ev.data.tentativePattern.note}</p>
              </section>
              <section data-testid="section-try" className="rounded-xl border border-primary/40 bg-primary/5 p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wide text-primary">What to try</h3>
                <label className="block text-xs font-medium">Your original angle <span className="text-muted-foreground font-normal">(your own idea, not a copy)</span>
                  <Textarea value={angle} onChange={(e) => setAngle(e.target.value)} rows={3} maxLength={1000} className="mt-1 text-sm" data-testid="input-angle" placeholder="What would you say from your own experience?" />
                </label>
                <div className="flex items-center gap-2" role="radiogroup" aria-label="Format">
                  {(["reel", "short", "both"] as TargetFormat[]).map((f) => (
                    <button key={f} role="radio" aria-checked={format === f} data-testid={`format-${f}`} onClick={() => setFormat(f)}
                      className={`px-3 py-1 text-xs font-semibold rounded-full border ${format === f ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}>{FORMAT_LABEL[f]}</button>
                  ))}
                </div>
                {adapt.isError && (
                  <div role="alert" data-testid="text-adapt-error" className="flex items-start gap-2 text-xs text-destructive"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <span>Couldn't create the draft: {errMsg(adapt.error)} Your angle and format are still here — try again.</span></div>
                )}
                <Button onClick={() => adapt.mutate()} disabled={adapt.isPending} data-testid="button-adapt">
                  {adapt.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}{adapt.isError ? "Retry" : "Adapt in Post Next"}
                </Button>
              </section>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function BreakoutsSection() {
  const api = useCreatorApi(); const qc = useQueryClient();
  const [filter, setFilter] = useState<PlatformFilter>("all");
  const [review, setReview] = useState<BreakoutRow | null>(null);
  const key = ["creator-breakouts", filter];
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: key, queryFn: () => api.breakouts(filter) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["creator-breakouts"] });
  const remove = useMutation({ mutationFn: (id: string) => api.removeAccount(id), onSuccess: refresh });
  const accounts = data?.accounts ?? []; const items = data?.breakouts ?? [];
  const anyReady = accounts.some((a) => a.state === "ready");

  return (
    <section className="space-y-4" data-testid="section-breakouts">
      <LeadPanel icon={<Flame className="w-5 h-5" />} title="Breakouts this week" subtitle={`Posts that beat their own account's usual views at the same age (${SAME_AGE_HOURS}h).`}>
        <OnBlueTabs value={filter} onChange={setFilter} testPrefix="filter" options={[{ id: "all", label: "All" }, { id: "instagram", label: "Instagram" }, { id: "youtube", label: "YouTube" }]} />
      </LeadPanel>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-3" data-testid="col-sources">
          {isLoading && <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="w-3.5 h-3.5 animate-spin" />Loading…</div>}
          {isError && <div role="alert" className="text-xs text-destructive">Couldn't load breakouts: {errMsg(error)} <button className="underline" onClick={() => refetch()}>Retry</button></div>}
          {data && items.length > 0 && (
            <ul className="grid gap-3" data-testid="list-breakouts">
              {items.map((b) => (
                <li key={`${b.watchlistId}:${b.postKey}`} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4" data-testid={`breakout-${b.postKey}`}>
                  <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0"><PlatformIcon p={b.platform} className="w-4 h-4" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate">{b.handle} <span className="text-primary">{b.velocity.ratio.toFixed(1)}×</span></p>
                    <p className="text-xs text-muted-foreground">{fmt(b.velocity.views)} views at ~48h · median {fmt(b.velocity.medianViews)} · {b.velocity.priorCount} earlier posts</p>
                    <p className="text-[11px] text-muted-foreground">Posted {new Date(b.postedAt).toLocaleDateString()}</p>
                  </div>
                  <Button size="sm" onClick={() => setReview(b)} data-testid={`button-review-${b.postKey}`}>Review</Button>
                </li>
              ))}
            </ul>
          )}
          {data && items.length === 0 && (
            <div className="rounded-2xl bg-muted/30 border border-dashed border-border p-4 text-xs text-muted-foreground flex gap-2" data-testid="empty-breakouts">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              {accounts.length === 0 ? (
                <p><b className="text-foreground">Start here:</b> add a public Instagram profile or YouTube channel in the watchlist. We take a view-count snapshot on every Instagram scan, so a post can be compared once it is {SAME_AGE_HOURS}h old.</p>
              ) : anyReady ? (
                <p>No post this week reached {BREAKOUT_MULTIPLE}× its account's same-age median. Nothing is guessed — check back after the next scans.</p>
              ) : (
                <p><b className="text-foreground">Still learning.</b> A breakout needs {MIN_PRIOR_POSTS} earlier short-form posts from the same account that were each observed at ~{SAME_AGE_HOURS}h. The reason for each account is in the watchlist; there's nothing for you to do but wait or add another account.</p>
              )}
            </div>
          )}
        </div>

        <aside className="rounded-2xl border border-border bg-card p-4 space-y-3 self-start" data-testid="col-watchlist">
          <h3 className="text-sm font-bold">Watchlist</h3>
          <AccountsList accounts={accounts} onRemove={(id) => remove.mutate(id)} />
          {remove.isError && <p role="alert" className="text-xs text-destructive">Couldn't remove: {errMsg(remove.error)}</p>}
          <AddAccount onAdded={refresh} />
        </aside>
      </div>
      {review && <Review b={review} onClose={() => setReview(null)} />}
    </section>
  );
}
