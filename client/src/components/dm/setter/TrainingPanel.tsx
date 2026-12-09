import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { INTENT_CHIP, INTENT_COLOR, qs, timeAgo, wordDiff, type Draft } from "./api";

interface Item { id: string; senderUsername: string | null; senderId: string; drafts: Draft[]; chosenIndex: number | null; draftText: string | null; sentText: string | null; sent: boolean; edited: boolean; verdict: string | null; verdictNote: string | null; createdAt: string }
interface Training { items: Item[]; stats: { total: number; sent: number; acceptRate: number | null; editRate: number | null; verdicts: { correct: number; incorrect: number; partial: number } } }

function Row({ it, clientId }: { it: Item; clientId?: string }) {
  const [note, setNote] = useState(it.verdictNote || "");
  const vote = useMutation({
    mutationFn: (verdict: string) => apiRequest("POST", `/api/dm/setter/suggest/${it.id}/verdict${qs(clientId)}`, { verdict, note }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/dm/setter/training", clientId] }),
  });
  const chosen = it.chosenIndex != null ? it.drafts[it.chosenIndex] : null;
  return (
    <div className="p-4 rounded-xl border border-card-border bg-card space-y-2" data-testid={`training-${it.id}`}>
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span>{it.senderUsername ? `@${it.senderUsername}` : it.senderId}</span><span>{timeAgo(it.createdAt)}</span>
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Drafts</p>
        {it.drafts.map((d, i) => (
          <p key={i} className={`text-xs mb-1 ${i === it.chosenIndex ? "text-foreground" : "text-muted-foreground"}`}>
            <span className={`inline-block text-[9px] px-1.5 rounded-full border mr-1.5 ${INTENT_COLOR[d.intent]}`}>{INTENT_CHIP[d.intent]}</span>{d.text}
          </p>
        ))}
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">What you sent</p>
        {!it.sent || it.sentText == null ? <p className="text-xs text-muted-foreground">Not sent.</p> : (
          <p className="text-xs leading-relaxed" data-testid="sent-diff">
            {chosen && it.edited ? wordDiff(chosen.text, it.sentText).map((w, i) =>
              w.kind === "same" ? <span key={i}>{w.text} </span>
              : w.kind === "add" ? <mark key={i} className="bg-green-500/25 text-green-300 rounded px-0.5 mr-1">{w.text}</mark>
              : <del key={i} className="text-red-400/80 mr-1">{w.text}</del>)
              : <>{it.sentText} <span className="text-green-400">(sent as drafted)</span></>}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {([["correct", "Correct"], ["incorrect", "Incorrect"], ["partial", "Partially"]] as const).map(([v, l]) => (
          <Button key={v} size="sm" variant={it.verdict === v ? "default" : "outline"} className="h-7 text-xs" onClick={() => vote.mutate(v)} disabled={vote.isPending} data-testid={`verdict-${v}`}>{l}</Button>
        ))}
        <Input value={note} onChange={e => setNote(e.target.value)} placeholder="Note (optional)" className="h-7 text-xs flex-1 min-w-[140px]" />
      </div>
    </div>
  );
}

export function TrainingPanel({ clientId }: { clientId?: string }) {
  const { data } = useQuery<Training>({ queryKey: ["/api/dm/setter/training", clientId], queryFn: () => apiRequest("GET", `/api/dm/setter/training${qs(clientId)}`) });
  const s = data?.stats;
  const Stat = ({ l, v }: { l: string; v: string }) => <Card className="border-card-border"><CardContent className="p-3"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">{l}</p><p className="text-lg font-bold">{v}</p></CardContent></Card>;
  return (
    <div className="space-y-4 max-w-3xl" data-testid="setter-training">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat l="Accept rate" v={s?.acceptRate != null ? `${s.acceptRate}%` : "–"} />
        <Stat l="Edit rate" v={s?.editRate != null ? `${s.editRate}%` : "–"} />
        <Stat l="Suggestions" v={String(s?.total ?? 0)} />
        <Stat l="Verdicts ✓ / ✗ / ~" v={s ? `${s.verdicts.correct} / ${s.verdicts.incorrect} / ${s.verdicts.partial}` : "–"} />
      </div>
      <p className="text-[11px] text-muted-foreground">Accept rate = sent as drafted. Edit rate = sent after you changed the text. Mark each suggestion so you can see where the playbook or examples need work.</p>
      {data?.items.length === 0 && <p className="text-sm text-muted-foreground">No suggestions yet.</p>}
      {data?.items.map(it => <Row key={it.id} it={it} clientId={clientId} />)}
    </div>
  );
}
