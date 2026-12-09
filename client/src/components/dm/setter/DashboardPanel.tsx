import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Info, AlertCircle, Inbox as InboxIcon } from "lucide-react";
import { qs, timeAgo, type WindowInfo } from "./api";
import { WindowBadge } from "./WindowBadge";

interface Conv { senderId: string; senderUsername: string | null; preview: string | null; window: WindowInfo; leadStatus: string | null; takenOver: boolean; open: boolean; autoEligible: boolean }
interface Dash {
  windows: { openDays: number; eventDays: number }; automationLevel: number;
  leads: { total: number; segments: { key: string; count: number }[]; other: { status: string; count: number }[]; basedOn: string };
  conversations: { openCount: number; inboundMessages: number; sendersWithInbound: number; takenOver: number; truncated: boolean; items: Conv[]; basedOn: { open: string; inbound: string; takenOver: string } };
  suggestions: { generated: number; used: number; usedAsIs: number; usedEdited: number; windowDays: number; truncated: boolean; basedOn: { generated: string; used: string; split: string } };
  callsBooked: { tracked: boolean; count: number | null; reason: string | null; basedOn: string };
}

const SEG: Record<string, { label: string; color: string }> = {
  new: { label: "New", color: "bg-[#94a3b8]" }, hot: { label: "Hot", color: "bg-[#f87171]" }, warm: { label: "Warm", color: "bg-[#f59e0b]" },
  cold: { label: "Cold", color: "bg-[#38bdf8]" }, converted: { label: "Converted", color: "bg-[#22c55e]" }, lost: { label: "Lost", color: "bg-[#71717a]" }, other: { label: "Other", color: "bg-[#a78bfa]" },
};

function Stat({ label, value, basedOn, testId }: { label: string; value: string; basedOn: string; testId: string }) {
  return (
    <Card className="border-card-border"><CardContent className="p-4">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold mt-0.5" data-testid={testId}>{value}</p>
      <p className="text-[10px] text-muted-foreground mt-1 leading-snug">{basedOn}</p>
    </CardContent></Card>
  );
}

export function DashboardPanel({ clientId }: { clientId?: string }) {
  const { data, isLoading, error, refetch } = useQuery<Dash>({ queryKey: ["/api/dm/setter/dashboard", clientId], queryFn: () => apiRequest("GET", `/api/dm/setter/dashboard${qs(clientId)}`) });

  const note = (
    <div className="flex items-start gap-2 p-3 rounded-xl bg-primary/5 border border-primary/20 text-[11px] text-muted-foreground" data-testid="dashboard-note">
      <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-primary" />
      <p>Based on the DM events and leads Oravini has recorded. It cannot see your full Instagram inbox.</p>
    </div>
  );

  if (isLoading) return <div className="space-y-4" data-testid="dashboard-loading">{note}<div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-24 rounded-xl" />)}</div><Skeleton className="h-40 rounded-xl" /></div>;
  if (error || !data) return (
    <div className="space-y-4">{note}
      <div className="flex items-center justify-between gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm" data-testid="dashboard-error">
        <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4" />Couldn't load the dashboard. {(error as any)?.message}</span>
        <Button size="sm" variant="outline" onClick={() => refetch()}>Try again</Button>
      </div>
    </div>
  );

  const { leads, conversations: c, suggestions: s, callsBooked: b } = data;
  const nothing = leads.total === 0 && c.items.length === 0 && s.generated === 0;

  return (
    <div className="space-y-5" data-testid="setter-dashboard">
      {note}
      {nothing && (
        <div className="flex items-center gap-3 p-4 rounded-xl border border-dashed border-border text-sm text-muted-foreground" data-testid="dashboard-empty">
          <InboxIcon className="w-5 h-5" /> No leads, inbound DMs or suggestions recorded yet. Numbers appear here as DMs arrive and you use the setter.
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat testId="stat-leads" label="Leads" value={String(leads.total)} basedOn={leads.basedOn} />
        <Stat testId="stat-open" label={`Open conversations (${data.windows.openDays}d)`} value={String(c.openCount)} basedOn={c.basedOn.open} />
        <Stat testId="stat-inbound" label="Inbound DMs" value={String(c.inboundMessages)} basedOn={`${c.basedOn.inbound} (${c.sendersWithInbound} senders)`} />
        <Stat testId="stat-takenover" label="You took over" value={String(c.takenOver)} basedOn={c.basedOn.takenOver} />
        <Stat testId="stat-generated" label="Suggestions generated" value={String(s.generated)} basedOn={s.basedOn.generated} />
        <Stat testId="stat-used" label="Suggestions used" value={String(s.used)} basedOn={s.basedOn.used} />
        <Stat testId="stat-split" label="As drafted vs edited" value={`${s.usedAsIs} / ${s.usedEdited}`} basedOn={s.basedOn.split} />
        {b.tracked
          ? <Stat testId="stat-calls" label="Calls booked" value={String(b.count)} basedOn={b.basedOn} />
          : <Card className="border-card-border"><CardContent className="p-4">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Calls booked</p>
              <p className="text-lg font-bold mt-0.5 text-muted-foreground" data-testid="stat-calls">Not tracked yet</p>
              <p className="text-[10px] text-muted-foreground mt-1 leading-snug">{b.reason}</p>
            </CardContent></Card>}
      </div>
      {(c.truncated || s.truncated) && <p className="text-[10px] text-muted-foreground">Large account: counts cover the most recent {c.truncated ? "500 senders" : ""}{c.truncated && s.truncated ? " and " : ""}{s.truncated ? "1,000 suggestions" : ""} in the last {data.windows.eventDays} days.</p>}

      <Card className="border-card-border"><CardContent className="p-4 space-y-3">
        <div className="flex items-baseline justify-between"><p className="text-sm font-semibold">Leads by status</p><p className="text-[10px] text-muted-foreground">{leads.basedOn}</p></div>
        {leads.total === 0 ? <p className="text-xs text-muted-foreground">No DM leads yet.</p> : (
          <>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted/30" data-testid="status-bar">
              {leads.segments.filter(x => x.count > 0).map(x => <div key={x.key} className={SEG[x.key].color} style={{ width: `${(x.count / leads.total) * 100}%` }} title={`${SEG[x.key].label}: ${x.count}`} />)}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {leads.segments.map(x => (
                <span key={x.key} className="flex items-center gap-1.5 text-xs text-muted-foreground" data-testid={`seg-${x.key}`}>
                  <span className={`w-2 h-2 rounded-full ${SEG[x.key].color}`} />{SEG[x.key].label} <strong className="text-foreground">{x.count}</strong>
                </span>
              ))}
            </div>
            {leads.other.length > 0 && <p className="text-[10px] text-muted-foreground">Other = statuses outside new / hot / warm / cold / converted / lost: {leads.other.map(o => `${o.status} (${o.count})`).join(", ")}.</p>}
          </>
        )}
      </CardContent></Card>

      <Card className="border-card-border"><CardContent className="p-4 space-y-2">
        <div className="flex items-baseline justify-between"><p className="text-sm font-semibold">Conversations</p><p className="text-[10px] text-muted-foreground">latest inbound DM per sender, last {data.windows.eventDays} days</p></div>
        {c.items.length === 0 ? <p className="text-xs text-muted-foreground" data-testid="conversations-empty">No inbound DMs recorded in the last {data.windows.eventDays} days.</p> : (
          <div className="divide-y divide-border" data-testid="dashboard-conversations">
            {c.items.map(it => (
              <div key={it.senderId} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{it.senderUsername ? `@${it.senderUsername}` : it.senderId}</p>
                  <p className="text-xs text-muted-foreground truncate">{it.preview || "(no text)"}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">{timeAgo(it.window.lastInboundAt)}</p>
                </div>
                <div className="flex flex-wrap justify-end gap-1.5 shrink-0">
                  <WindowBadge window={it.window} />
                  {it.leadStatus && <Badge className="bg-muted/30 text-muted-foreground border-border text-[10px]">{it.leadStatus}</Badge>}
                  {it.takenOver && <Badge className="bg-amber-500/10 text-amber-400 border-amber-500/30 text-[10px]">You (AI paused)</Badge>}
                  {it.autoEligible
                    ? <Badge className="bg-violet-500/10 text-violet-400 border-violet-500/30 text-[10px]">Auto-eligible (not sending yet)</Badge>
                    : <Badge className="bg-muted/30 text-muted-foreground border-border text-[10px]">Suggestion only</Badge>}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent></Card>
    </div>
  );
}
