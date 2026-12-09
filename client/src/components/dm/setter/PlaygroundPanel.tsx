import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FlaskConical, Send } from "lucide-react";
import { qs } from "./api";

type Msg = { role: "user" | "assistant"; content: string };

export function PlaygroundPanel({ clientId }: { clientId?: string }) {
  const { toast } = useToast();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const reply = useMutation({
    mutationFn: (all: Msg[]) => apiRequest("POST", `/api/dm/setter/playground${qs(clientId)}`, { messages: all }),
    onSuccess: (r: any) => setMsgs(m => [...m, { role: "assistant", content: r.reply }]),
    onError: (e: any) => toast({ title: "Simulation failed", description: e.message, variant: "destructive" }),
  });
  const send = () => {
    if (!input.trim() || reply.isPending) return;
    const next = [...msgs, { role: "user" as const, content: input.trim() }];
    setMsgs(next); setInput(""); reply.mutate(next);
  };
  return (
    <div className="max-w-2xl space-y-3" data-testid="setter-playground">
      <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-semibold" data-testid="banner-simulation">
        <FlaskConical className="w-4 h-4" />Simulation - nothing is sent
      </div>
      <p className="text-[11px] text-muted-foreground">You play the lead, the AI plays you as the setter, using your playbook and AI Brain examples. Nothing here reaches Instagram or is stored.</p>
      <Card className="border-card-border"><CardContent className="p-4 space-y-2 min-h-[260px]">
        {msgs.length === 0 && <p className="text-xs text-muted-foreground">Type a first message as if you were a lead, e.g. "how much is it?"</p>}
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-start" : "justify-end"}`}>
            <div className={`max-w-[80%] px-3 py-2 rounded-2xl text-sm ${m.role === "user" ? "bg-muted/40" : "bg-primary/15 text-foreground"}`}>
              <p className="text-[9px] uppercase tracking-wider text-muted-foreground mb-0.5">{m.role === "user" ? "Lead (you)" : "Setter (simulated)"}</p>{m.content}
            </div>
          </div>
        ))}
        {reply.isPending && <p className="text-xs text-muted-foreground">Setter is typing…</p>}
      </CardContent></Card>
      <div className="flex gap-2">
        <Input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === "Enter" && send()} placeholder="Message as the lead…" data-testid="input-playground" />
        <Button onClick={send} disabled={!input.trim() || reply.isPending} className="gap-1.5" data-testid="button-playground-send"><Send className="w-3.5 h-3.5" />Send to simulation</Button>
        <Button variant="outline" onClick={() => setMsgs([])}>Reset</Button>
      </div>
    </div>
  );
}
