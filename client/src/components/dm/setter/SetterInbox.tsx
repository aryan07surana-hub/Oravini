import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Sparkles, Info, PauseCircle } from "lucide-react";
import { qs, timeAgo, type InboxItem, type SuggestResult, type SetterDraftRef } from "./api";
import { WindowBadge } from "./WindowBadge";
import { SuggestionPills } from "./SuggestionPills";

/** "me: ..." / "you: ..." lines become the setter's turns; everything else is the lead. */
export function parsePaste(text: string) {
  const turns: { role: "user" | "assistant"; content: string }[] = [];
  for (const line of text.split("\n").map(l => l.trim()).filter(Boolean)) {
    const m = line.match(/^(me|you|i)\s*:\s*(.*)$/i);
    if (m) turns.push({ role: "assistant", content: m[2] });
    else turns.push({ role: "user", content: line.replace(/^(them|lead|they)\s*:\s*/i, "") });
  }
  return turns;
}

/** Classification only: auto-send is off, nothing is sent because of this label. */
export function AutoBadge({ it }: { it: InboxItem }) {
  return it.autoEligible
    ? <Badge className="bg-violet-500/10 text-violet-400 border-violet-500/30 text-[10px]" data-testid="badge-auto-eligible">Auto-eligible (not sending yet)</Badge>
    : <Badge className="bg-muted/30 text-muted-foreground border-border text-[10px]" data-testid="badge-suggestion-only">Suggestion only</Badge>;
}

export function SetterInbox({ clientId, onUseDraft }: { clientId?: string; onUseDraft: (ref: SetterDraftRef, text: string, senderUsername: string | null) => void }) {
  const { toast } = useToast();
  const [selected, setSelected] = useState<InboxItem | null>(null);
  const [paste, setPaste] = useState("");
  const [result, setResult] = useState<SuggestResult | null>(null);

  const { data: inbox, isLoading } = useQuery<{ items: InboxItem[] }>({
    queryKey: ["/api/dm/setter/inbox", clientId],
    queryFn: () => apiRequest("GET", `/api/dm/setter/inbox${qs(clientId)}`),
    refetchInterval: 30000,
  });
  const items = inbox?.items ?? [];
  const live = selected ? items.find(i => i.senderId === selected.senderId) ?? selected : null;

  const { data: thread } = useQuery<{ messages: { role: "user"; content: string; at: string }[]; note: string }>({
    queryKey: ["/api/dm/setter/thread", clientId, live?.senderId],
    queryFn: () => apiRequest("GET", `/api/dm/setter/thread${qs(clientId, { senderId: live!.senderId })}`),
    enabled: !!live,
  });

  const refreshInbox = () => queryClient.invalidateQueries({ queryKey: ["/api/dm/setter/inbox", clientId] });

  const toggle = useMutation({
    mutationFn: (aiEnabled: boolean) => apiRequest("POST", `/api/dm/setter/state${qs(clientId)}`, { senderId: live!.senderId, aiEnabled }),
    onSuccess: () => { setResult(null); refreshInbox(); },
  });

  const suggest = useMutation({
    mutationFn: () => {
      const pasted = parsePaste(paste);
      const conversation = pasted.length ? pasted : (thread?.messages ?? []).map(m => ({ role: m.role, content: m.content }));
      return apiRequest("POST", `/api/dm/setter/suggest${qs(clientId)}`, { senderId: live!.senderId, conversation, leadContext: { username: live!.senderUsername } }) as Promise<SuggestResult>;
    },
    onSuccess: r => { setResult(r); refreshInbox(); },
    onError: (e: any) => toast({ title: "Couldn't generate suggestions", description: e.message, variant: "destructive" }),
  });

  const paused = !!live && (!live.aiEnabled || !!live.humanTakeoverAt);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 p-3 rounded-xl bg-primary/5 border border-primary/20 text-[11px] text-muted-foreground" data-testid="setter-banner">
        <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-primary" />
        <p><strong className="text-foreground">Suggestions only. Nothing is sent automatically.</strong> Drafts use your own AI Brain key. Full DM thread sync isn't available: the setter works from the recent inbound messages we received plus whatever you paste (lines starting with <code>me:</code> are treated as your replies).</p>
      </div>

      <div className="grid md:grid-cols-[320px_1fr] gap-4">
        <Card className="border-card-border"><CardContent className="p-2 space-y-1 max-h-[520px] overflow-y-auto" data-testid="setter-inbox">
          {isLoading && <p className="text-xs text-muted-foreground p-3">Loading…</p>}
          {!isLoading && items.length === 0 && <p className="text-xs text-muted-foreground p-3">No inbound DMs received yet. Once someone messages you, they show up here.</p>}
          {items.map(it => {
            const p = !it.aiEnabled || !!it.humanTakeoverAt;
            return (
              <button key={it.senderId} onClick={() => { setSelected(it); setResult(null); setPaste(""); }} data-testid={`inbox-${it.senderId}`}
                className={`w-full text-left p-2.5 rounded-lg border transition-colors ${live?.senderId === it.senderId ? "border-primary/50 bg-primary/5" : "border-transparent hover:bg-muted/30"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground truncate">{it.senderUsername ? `@${it.senderUsername}` : it.senderId}</span>
                  <WindowBadge window={it.window} />
                </div>
                <p className="text-xs text-muted-foreground truncate mt-0.5">{it.preview || "(no text)"}</p>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="text-[10px] text-muted-foreground">{timeAgo(it.window.lastInboundAt)}</span>
                  {p && <Badge className="bg-amber-500/10 text-amber-400 border-amber-500/30 text-[10px]">You (AI paused)</Badge>}
                  <AutoBadge it={it} />
                  {it.leadStatus && <Badge className="bg-muted/30 text-muted-foreground border-border text-[10px]">{it.leadStatus}</Badge>}
                </div>
              </button>
            );
          })}
        </CardContent></Card>

        <Card className="border-card-border"><CardContent className="p-4 space-y-4">
          {!live ? <p className="text-sm text-muted-foreground">Select a conversation to get suggested replies.</p> : (
            <>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{live.senderUsername ? `@${live.senderUsername}` : live.senderId}</p>
                  <div className="mt-1 flex items-center gap-1.5"><WindowBadge window={live.window} /><AutoBadge it={live} /></div>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  AI suggestions
                  <Switch checked={!paused} onCheckedChange={v => toggle.mutate(v)} data-testid="switch-setter-enabled" />
                </label>
              </div>

              <div className="space-y-1.5 p-3 rounded-lg bg-muted/20 border border-border max-h-40 overflow-y-auto" data-testid="setter-thread">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Recent inbound messages</p>
                {(thread?.messages ?? []).map((m, i) => <p key={i} className="text-xs text-foreground">{m.content}</p>)}
                {!thread?.messages?.length && <p className="text-xs text-muted-foreground">No message text stored.</p>}
              </div>

              <div>
                <p className="text-xs text-muted-foreground mb-1">Paste the full thread (optional; replaces the recent messages above)</p>
                <Textarea value={paste} onChange={e => setPaste(e.target.value)} rows={3} className="resize-none text-xs" placeholder={"me: Hey, thanks for reaching out!\nHow much is coaching?"} data-testid="setter-paste" />
              </div>

              {paused ? (
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400" data-testid="setter-paused">
                  <span className="flex items-center gap-2 text-sm"><PauseCircle className="w-4 h-4" />AI paused - you took over</span>
                  <Button size="sm" variant="outline" onClick={() => toggle.mutate(true)} data-testid="button-reenable-ai">Re-enable AI</Button>
                </div>
              ) : (
                <>
                  <Button onClick={() => suggest.mutate()} disabled={suggest.isPending} className="gap-2" data-testid="button-suggest">
                    <Sparkles className="w-4 h-4" />{suggest.isPending ? "Thinking…" : "Suggest replies"}
                  </Button>
                  {result?.blocked && <p className="text-sm text-muted-foreground p-3 rounded-lg bg-muted/20 border border-border" data-testid="setter-blocked">{result.message}</p>}
                  {result && !result.blocked && result.suggestionId && (
                    <SuggestionPills drafts={result.drafts} window={result.window} onPick={(d, i) =>
                      onUseDraft({ senderId: live.senderId, suggestionId: result.suggestionId!, chosenIndex: i, originalText: d.text, windowInside: result.window.inside }, d.text, live.senderUsername)} />
                  )}
                </>
              )}
            </>
          )}
        </CardContent></Card>
      </div>
    </div>
  );
}
