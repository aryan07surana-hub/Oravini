import { useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Info, AlertCircle, Loader2, Users, Sparkles } from "lucide-react";
import { qs, timeAgo, type WindowInfo } from "./api";
import { WindowBadge } from "./WindowBadge";

type Group = "ready_to_buy" | "warming" | "not_ready" | "not_yet_read" | "not_enough_data";
type Label = "ready_to_buy" | "warming" | "not_ready";
interface Item {
  key: string; id: string | null; senderId: string | null; senderUsername: string | null; name: string | null; leadId: string | null; leadStatus: string | null;
  lastInboundAt: string | null; lastPreview: string | null; messageCount: number; window: WindowInfo; takenOver: boolean;
  aiLabel: string | null; aiReason: string | null; aiConfidence: string | null; overrideLabel: Label | null; overrideAt: string | null;
  label: Label | null; group: Group; differs: boolean; stale: boolean; computedAt: string | null;
}
interface ListRes { total: number; matched: number; counts: Record<Group, number>; items: Item[]; dailyRemaining: number; dailyCap: number; groups: Group[] }

const META: Record<Group, { title: string; dot: string; hint?: string }> = {
  ready_to_buy: { title: "Ready to buy", dot: "bg-[#22c55e]" },
  warming: { title: "Warming", dot: "bg-[#f59e0b]" },
  not_ready: { title: "Not ready", dot: "bg-[#94a3b8]" },
  not_yet_read: { title: "Not yet read", dot: "bg-[#a78bfa]", hint: "Has stored messages, no label yet" },
  not_enough_data: { title: "Not enough data", dot: "bg-[#52525b]", hint: "No stored inbound message, so no guess" },
};
const LABELS: Label[] = ["ready_to_buy", "warming", "not_ready"];
const GROUPS: Group[] = ["ready_to_buy", "warming", "not_ready", "not_yet_read", "not_enough_data"];
const STATUS_OF: Record<Label, string> = { ready_to_buy: "Hot", warming: "Warm", not_ready: "Cold" };
const who = (i: Item) => i.senderUsername ? `@${i.senderUsername.replace(/^@/, "")}` : i.name || "Unknown lead";

/** Fixed-row windowing so 1000+ leads stay light. Every item is reachable by scrolling; nothing is paged or hidden. */
function VList<T>({ items, rowH, height, render, testId }: { items: T[]; rowH: number; height: number; render: (t: T) => JSX.Element; testId?: string }) {
  const [top, setTop] = useState(0);
  const start = Math.max(0, Math.floor(top / rowH) - 4), end = Math.min(items.length, Math.ceil((top + height) / rowH) + 4);
  return (
    <div style={{ height, overflowY: "auto" }} onScroll={e => setTop(e.currentTarget.scrollTop)} data-testid={testId}>
      <div style={{ height: items.length * rowH, position: "relative" }}>
        {items.slice(start, end).map((t, k) => <div key={start + k} style={{ position: "absolute", top: (start + k) * rowH, left: 0, right: 0, height: rowH }}>{render(t)}</div>)}
      </div>
    </div>
  );
}

function LabelPill({ item }: { item: Item }) {
  if (!item.label) return <Badge variant="outline" className="text-[10px]">{META[item.group].title}</Badge>;
  return <Badge className="text-[10px] bg-primary/10 text-primary border-primary/30" data-testid={`label-${item.key}`}>{META[item.label].title}{item.overrideLabel ? " · yours" : ""}</Badge>;
}

export function ReadinessPanel({ clientId }: { clientId?: string }) {
  const qc = useQueryClient();
  const key = ["/api/dm/setter/readiness", clientId];
  const { data, isLoading, error, refetch } = useQuery<ListRes>({ queryKey: key, queryFn: () => apiRequest("GET", `/api/dm/setter/readiness${qs(clientId)}`) });
  const [view, setView] = useState<"pipeline" | "table">("pipeline");
  const [filter, setFilter] = useState<Group | "all">("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"default" | "recent" | "name">("default");
  const [open, setOpen] = useState<Item | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [confirmApply, setConfirmApply] = useState<Item | null>(null);
  const dragKey = useRef<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const scrollToCol = (g: Group) => { const el = scroller.current?.querySelector<HTMLElement>(`#col-${g}`); if (el && scroller.current) scroller.current.scrollTo({ left: el.offsetLeft - scroller.current.offsetLeft, behavior: "smooth" }); };
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const post = (path: string, body: unknown) => apiRequest("POST", `/api/dm/setter/readiness${path}${qs(clientId)}`, body);

  const items = data?.items ?? [];
  const shown = useMemo(() => {
    let l = items.filter(i => (filter === "all" || i.group === filter) && (!q.trim() || `${i.senderUsername ?? ""} ${i.name ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())));
    if (sort === "recent") l = [...l].sort((a, b) => (b.lastInboundAt ?? "").localeCompare(a.lastInboundAt ?? ""));
    if (sort === "name") l = [...l].sort((a, b) => who(a).localeCompare(who(b)));
    return l; // "default" keeps the server order: importance group, then most recent inbound
  }, [items, filter, q, sort]);
  const byGroup = useMemo(() => { const m = {} as Record<Group, Item[]>; for (const g of GROUPS) m[g] = []; for (const i of shown) m[i.group].push(i); return m; }, [shown]);

  const classify = useMutation({
    mutationFn: ({ i, clear }: { i: Item; clear?: boolean }) => post("/classify", { senderId: i.key, clearOverride: !!clear }),
    onSuccess: () => { setMsg({ ok: true, text: "Re-read done." }); refresh(); },
    onError: (e: any) => setMsg({ ok: false, text: e?.message || "Could not read this conversation." }),
  });
  const override = useMutation({
    mutationFn: ({ i, label }: { i: Item; label: Label | null }) => post(`/${encodeURIComponent(i.id ?? i.key)}/override`, { label }),
    onSuccess: () => { refresh(); setOpen(null); },
    onError: (e: any) => setMsg({ ok: false, text: e?.message || "Could not save your label." }),
  });
  const apply = useMutation({
    mutationFn: (i: Item) => post(`/${encodeURIComponent(i.id ?? i.key)}/apply-status`, {}),
    onSuccess: (r: any) => { setMsg({ ok: true, text: `Lead status changed from ${r.from} to ${r.to}.` }); setConfirmApply(null); refresh(); },
    onError: (e: any) => { setMsg({ ok: false, text: e?.message || "Could not change the lead status." }); setConfirmApply(null); },
  });

  const unread = (data?.items ?? []).filter(i => i.group === "not_yet_read");
  const readAll = async () => {
    const ids = unread.map(i => i.key); setMsg(null); setProgress({ done: 0, total: ids.length });
    try {
      for (let n = 0; n < ids.length; n += 25) {
        const r = await post("/classify-batch", { senderIds: ids.slice(n, n + 25) });
        setProgress({ done: Math.min(ids.length, n + 25), total: ids.length });
        if (r.capped) { setMsg({ ok: false, text: `Daily limit of ${data?.dailyCap} reads reached. The rest stay in "Not yet read" until tomorrow.` }); break; }
      }
    } catch (e: any) { setMsg({ ok: false, text: e?.message || "Read all stopped." }); }
    setProgress(null); refresh();
  };

  const note = (
    <div className="flex items-start gap-2 p-3 rounded-xl bg-primary/5 border border-primary/20 text-[11px] text-muted-foreground" data-testid="readiness-note">
      <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-primary" />
      <p>Based on the messages Oravini has stored. It cannot see your full Instagram inbox. This label is a suggestion, you can change it.</p>
    </div>
  );

  if (isLoading) return <div className="space-y-3" data-testid="readiness-loading">{note}<Skeleton className="h-8 w-64" /><div className="grid grid-cols-3 gap-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-64 rounded-xl" />)}</div></div>;
  if (error || !data) return (
    <div className="space-y-3">{note}
      <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm" data-testid="readiness-error">
        <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4" />Couldn't load leads. {(error as any)?.message}</span>
        <Button size="sm" variant="outline" onClick={() => refetch()}>Try again</Button>
      </div>
    </div>
  );
  if (data.total === 0) return (
    <div className="space-y-3">{note}
      <div className="text-center py-14 rounded-xl border border-dashed border-border" data-testid="readiness-empty">
        <Users className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
        <p className="text-sm font-medium">No leads yet</p>
        <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">Leads show up here once someone messages you on Instagram or you add them in the DM CRM. Nothing is labelled until there are stored messages to read.</p>
      </div>
    </div>
  );

  const card = (i: Item) => (
    <button type="button" draggable onDragStart={() => { dragKey.current = i.key; }} onClick={() => setOpen(i)} data-testid={`lead-card-${i.key}`}
      className="w-full h-[82px] text-left px-2.5 py-1.5 rounded-lg border border-card-border bg-card hover:border-primary/40 transition-colors overflow-hidden">
      <div className="flex items-center justify-between gap-2"><span className="text-xs font-medium truncate">{who(i)}</span><span className="text-[10px] text-muted-foreground flex-shrink-0">{timeAgo(i.lastInboundAt)}</span></div>
      <p className="text-[11px] text-muted-foreground leading-snug line-clamp-2">{i.aiReason && i.label ? (i.overrideLabel && i.differs ? `AI said ${META[i.aiLabel as Label]?.title}: ` : "") + i.aiReason : i.lastPreview || "No stored message"}</p>
      <div className="flex items-center gap-1 mt-0.5">{i.takenOver && <Badge variant="outline" className="text-[9px] h-4 px-1">You (AI paused)</Badge>}{i.differs && <Badge variant="outline" className="text-[9px] h-4 px-1">Your label</Badge>}{i.stale && <Badge variant="outline" className="text-[9px] h-4 px-1">New message</Badge>}</div>
    </button>
  );

  const drop = (g: Group) => (e: React.DragEvent) => {
    e.preventDefault(); const k = dragKey.current; dragKey.current = null;
    const it = items.find(x => x.key === k);
    if (!it || !(LABELS as string[]).includes(g) || it.label === g) return;
    override.mutate({ i: it, label: g as Label });
  };

  return (
    <div className="space-y-4 pb-28" data-testid="setter-readiness">
      {note}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border overflow-hidden" role="tablist">
          {(["pipeline", "table"] as const).map(v => <button key={v} onClick={() => setView(v)} data-testid={`readiness-view-${v}`} className={`px-3 py-1 text-xs ${view === v ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground"}`}>{v === "pipeline" ? "Pipeline" : "Table"}</button>)}
        </div>
        <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search leads" className="h-8 w-44 text-xs" data-testid="readiness-search" />
        <select value={filter} onChange={e => setFilter(e.target.value as any)} className="h-8 text-xs rounded-md border border-input bg-background px-2" data-testid="readiness-filter">
          <option value="all">All labels</option>{GROUPS.map(g => <option key={g} value={g}>{META[g].title} ({data.counts[g]})</option>)}
        </select>
        <span className="text-xs text-muted-foreground ml-auto" data-testid="readiness-total">{data.total} leads{shown.length !== data.total ? ` · ${shown.length} shown` : ""} · {data.dailyRemaining}/{data.dailyCap} reads left today</span>
      </div>

      {unread.length > 0 && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#a78bfa]/40 bg-[#a78bfa]/5" data-testid="not-yet-read-banner">
          <p className="text-xs"><span className="font-semibold">{unread.length} not yet read.</span> <span className="text-muted-foreground">Reads in batches of 25 with your own AI key. Nothing is sent to anyone.</span></p>
          <Button size="sm" onClick={readAll} disabled={!!progress} data-testid="button-read-all">
            {progress ? <><Loader2 className="w-3 h-3 mr-1.5 animate-spin" />{progress.done}/{progress.total}</> : <><Sparkles className="w-3 h-3 mr-1.5" />Read all</>}
          </Button>
        </div>
      )}
      {msg && <p className={`text-xs ${msg.ok ? "text-green-400" : "text-red-400"}`} data-testid="readiness-msg">{msg.text}</p>}

      {view === "pipeline" ? (
        <div className="space-y-2" data-testid="readiness-pipeline">
          <div className="flex flex-wrap items-center gap-1.5" data-testid="column-nav">
            {GROUPS.map(g => (
              <button key={g} type="button" onClick={() => scrollToCol(g)} data-testid={`nav-${g}`} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-card-border bg-card text-[11px] hover:border-primary/40">
                <span className={`w-2 h-2 rounded-full ${META[g].dot}`} />{META[g].title}<span className="text-muted-foreground" data-testid={`count-${g}`}>{byGroup[g].length}</span>
              </button>
            ))}
            <span className="text-[10px] text-muted-foreground ml-auto">Scroll sideways for more columns →</span>
          </div>
          <div className="relative">
            <div ref={scroller} className="flex gap-3 overflow-x-auto pb-3 snap-x snap-mandatory scroll-smooth" data-testid="pipeline-scroller">
              {GROUPS.map(g => (
                <div key={g} id={`col-${g}`} onDragOver={e => (LABELS as string[]).includes(g) && e.preventDefault()} onDrop={drop(g)} className="snap-start flex-shrink-0 w-[264px] rounded-xl border border-card-border bg-muted/20 p-2" data-testid={`column-${g}`}>
                  <div className="flex items-center gap-1.5 px-1 pb-2"><span className={`w-2 h-2 rounded-full ${META[g].dot}`} /><span className="text-xs font-semibold">{META[g].title}</span><span className="text-[11px] text-muted-foreground ml-auto">{byGroup[g].length}</span></div>
                  <p className="text-[10px] text-muted-foreground px-1 pb-1.5 min-h-[18px]">{META[g].hint ?? ""}</p>
                  {byGroup[g].length === 0 ? <p className="text-[11px] text-muted-foreground text-center py-6">Nobody here</p>
                    : <VList items={byGroup[g]} rowH={88} height={Math.min(400, byGroup[g].length * 88)} render={card} />}
                </div>
              ))}
            </div>
            <div className="pointer-events-none absolute right-0 top-0 bottom-3 w-10 bg-gradient-to-l from-background to-transparent" aria-hidden />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-card-border overflow-hidden" data-testid="readiness-table">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px] text-muted-foreground border-b border-card-border" data-testid="sort-note">
            <span>Sorted by: <span className="font-medium text-foreground">{sort === "default" ? "readiness, then most recent message" : sort === "recent" ? "most recent message" : "lead name"}</span></span>
            <Button size="sm" variant="ghost" className="h-6 text-[11px]" disabled={sort === "default"} onClick={() => setSort("default")} data-testid="button-reset-order">Reset order</Button>
          </div>
          <div className="grid grid-cols-[1.3fr_1fr_2.4fr_.8fr_.8fr] gap-2 px-3 py-2 text-[10px] uppercase tracking-wider text-muted-foreground bg-muted/30">
            <button className="text-left" onClick={() => setSort("name")} data-testid="sort-name">Lead{sort === "name" ? " ↑" : ""}</button><span>Label</span><span>Reason</span>
            <button className="text-left" onClick={() => setSort("recent")} data-testid="sort-recent">Last message{sort === "recent" ? " ↓" : ""}</button>
            <span>Lead status</span>
          </div>
          <VList items={shown} rowH={44} height={Math.min(440, Math.max(1, shown.length) * 44)} testId="table-rows" render={i => (
            <button type="button" onClick={() => setOpen(i)} data-testid={`row-${i.key}`} className="w-full h-full grid grid-cols-[1.3fr_1fr_2.4fr_.8fr_.8fr] gap-2 items-center px-3 text-left text-xs border-t border-card-border hover:bg-muted/30">
              <span className="truncate font-medium">{who(i)}</span><span><LabelPill item={i} /></span>
              <span className="truncate text-muted-foreground">{i.aiReason ?? i.lastPreview ?? "—"}</span>
              <span className="text-muted-foreground">{timeAgo(i.lastInboundAt)}</span><span className="text-muted-foreground">{i.leadStatus ?? "no lead"}</span>
            </button>)} />
          {shown.length === 0 && <p className="text-center text-xs text-muted-foreground py-8">No leads match.</p>}
        </div>
      )}

      <Sheet open={!!open} onOpenChange={o => !o && setOpen(null)}>
        <SheetContent className="w-full sm:max-w-md overflow-y-auto" data-testid="lead-drawer">
          {open && (() => { const i = items.find(x => x.key === open.key) ?? open; return (
            <>
              <SheetHeader><SheetTitle>{who(i)}</SheetTitle><SheetDescription>{i.name ? `${i.name} · ` : ""}Lead status: {i.leadStatus ?? "no lead yet"}</SheetDescription></SheetHeader>
              <div className="space-y-4 mt-4 text-sm">
                <div className="flex flex-wrap gap-1.5"><WindowBadge window={i.window} />{i.takenOver && <Badge variant="outline" className="text-[10px]">You (AI paused)</Badge>}</div>
                <Thread senderId={i.senderId} clientId={clientId} count={i.messageCount} />
                <div className="space-y-1.5 rounded-lg border border-card-border p-3" data-testid="drawer-ai">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">AI says</p>
                  {i.aiLabel && (LABELS as string[]).includes(i.aiLabel) ? <>
                    <p className="font-medium text-sm">{META[i.aiLabel as Label].title} <span className="text-[11px] text-muted-foreground font-normal">· {i.aiConfidence ?? "unknown"} confidence{i.computedAt ? ` · read ${timeAgo(i.computedAt)}` : ""}</span></p>
                    <p className="text-xs text-muted-foreground">{i.aiReason}</p>
                  </> : <p className="text-xs text-muted-foreground">{i.group === "not_enough_data" ? "Not enough data: no stored inbound message to read." : "Not read yet."}</p>}
                  {i.stale && <p className="text-[11px] text-amber-400">A newer message arrived after this read.</p>}
                </div>
                {i.overrideLabel && <div className="rounded-lg border border-primary/30 bg-primary/5 p-3" data-testid="drawer-yours"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">Your label</p><p className="font-medium text-sm">{META[i.overrideLabel].title} <span className="text-[11px] text-muted-foreground font-normal">· set {timeAgo(i.overrideAt)}</span></p></div>}
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5">Change label</p>
                  <div className="flex flex-wrap gap-1.5">
                    {LABELS.map(l => <Button key={l} size="sm" variant={i.overrideLabel === l ? "default" : "outline"} disabled={override.isPending} onClick={() => override.mutate({ i, label: l })} data-testid={`override-${l}`}>{META[l].title}</Button>)}
                    {i.overrideLabel && <Button size="sm" variant="ghost" onClick={() => override.mutate({ i, label: null })} data-testid="override-clear">Clear mine</Button>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" variant="outline" disabled={classify.isPending || i.messageCount < 1} onClick={() => classify.mutate({ i, clear: !!i.overrideLabel })} data-testid="button-reread">
                    {classify.isPending ? <Loader2 className="w-3 h-3 mr-1.5 animate-spin" /> : null}Re-read{i.overrideLabel ? " (replaces my label)" : ""}
                  </Button>
                  <Button size="sm" variant="outline" disabled={!i.label || !i.leadId} onClick={() => setConfirmApply(i)} data-testid="button-apply-status">Apply to lead status</Button>
                </div>
                {!i.leadId && <p className="text-[11px] text-muted-foreground">No DM lead is linked, so there is no status to change.</p>}
                <p className="text-[11px] text-muted-foreground">Nothing is sent to this lead from here.</p>
              </div>
            </>); })()}
        </SheetContent>
      </Sheet>

      <AlertDialog open={!!confirmApply} onOpenChange={o => !o && setConfirmApply(null)}>
        <AlertDialogContent data-testid="apply-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Change this lead's status?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmApply && <>This changes {who(confirmApply)} from "{confirmApply.leadStatus ?? "none"}" to "{STATUS_OF[confirmApply.label as Label]}" in your DM CRM. Leads marked Unqualified, Lost or Converted are never changed.</>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => confirmApply && apply.mutate(confirmApply)} data-testid="button-confirm-apply">Change status</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Thread({ senderId, clientId, count }: { senderId: string | null; clientId?: string; count: number }) {
  const { data, isLoading } = useQuery<{ messages: { content: string; at: string }[] }>({
    queryKey: ["/api/dm/setter/thread", senderId, clientId], enabled: !!senderId,
    queryFn: () => apiRequest("GET", `/api/dm/setter/thread${qs(clientId, { senderId: senderId! })}`),
  });
  return (
    <div className="space-y-1.5" data-testid="drawer-messages">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Last stored messages ({count})</p>
      {!senderId ? <p className="text-xs text-muted-foreground">No stored messages yet.</p>
        : isLoading ? <Skeleton className="h-16 rounded-lg" />
        : (data?.messages ?? []).length === 0 ? <p className="text-xs text-muted-foreground">No stored messages yet.</p>
        : (data!.messages.slice(-5)).map((m, k) => <div key={k} className="text-xs rounded-lg bg-muted/40 px-2.5 py-1.5"><span className="text-[10px] text-muted-foreground block">{timeAgo(m.at)}</span>{m.content}</div>)}
    </div>
  );
}
