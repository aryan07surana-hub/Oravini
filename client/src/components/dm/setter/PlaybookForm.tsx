import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Save } from "lucide-react";
import { qs } from "./api";

interface Playbook {
  businessIdentity: string; offer: string; priceRange: string; audience: string; conversationGoal: "book_call" | "close_in_dm";
  personality: string; qualifyRules: string[]; disqualifyRules: string[]; bookingLink: string; paymentLink: string;
}
const EMPTY: Playbook = { businessIdentity: "", offer: "", priceRange: "", audience: "", conversationGoal: "book_call", personality: "", qualifyRules: [], disqualifyRules: [], bookingLink: "", paymentLink: "" };

export function PlaybookForm({ clientId }: { clientId?: string }) {
  const { toast } = useToast();
  const key = ["/api/dm/setter/playbook", clientId];
  const { data } = useQuery<Playbook>({ queryKey: key, queryFn: () => apiRequest("GET", `/api/dm/setter/playbook${qs(clientId)}`) });
  const [f, setF] = useState<Playbook>(EMPTY);
  useEffect(() => { if (data) setF({ ...EMPTY, ...data }); }, [data]);
  const set = <K extends keyof Playbook>(k: K, v: Playbook[K]) => setF(p => ({ ...p, [k]: v }));
  const lines = (v: string) => v.split("\n").map(s => s.trim()).filter(Boolean);

  const save = useMutation({
    mutationFn: () => apiRequest("POST", `/api/dm/setter/playbook${qs(clientId)}`, f),
    onSuccess: () => { toast({ title: "Playbook saved", description: "Used in every suggestion and playground reply." }); queryClient.invalidateQueries({ queryKey: key }); },
    onError: (e: any) => toast({ title: "Couldn't save", description: e.message, variant: "destructive" }),
  });

  const Field = ({ label, hint, children }: { label: string; hint?: string; children: any }) => (
    <div><Label className="text-xs text-muted-foreground">{label}</Label><div className="mt-1.5">{children}</div>{hint && <p className="text-[10px] text-muted-foreground mt-1">{hint}</p>}</div>
  );

  return (
    <Card className="border-card-border max-w-3xl"><CardContent className="p-6 space-y-5" data-testid="setter-playbook">
      <p className="text-xs text-muted-foreground">The playbook tells the setter what you sell and how to steer the chat. It is added to every suggestion and playground reply, together with your AI Brain voice and example conversations.</p>
      <Field label="Business identity"><Textarea rows={2} value={f.businessIdentity} onChange={e => set("businessIdentity", e.target.value)} placeholder="Who you are and what you do" /></Field>
      <Field label="Offer"><Textarea rows={2} value={f.offer} onChange={e => set("offer", e.target.value)} placeholder="What you sell and the result it delivers" /></Field>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Price range" hint="Book-a-call fits offers above about $3k. Below that, closing in the DM usually converts better."><Input value={f.priceRange} onChange={e => set("priceRange", e.target.value)} placeholder="e.g. $2k–$5k" /></Field>
        <Field label="Conversation goal">
          <Select value={f.conversationGoal} onValueChange={v => set("conversationGoal", v as any)}>
            <SelectTrigger data-testid="select-goal"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="book_call">Book a call</SelectItem><SelectItem value="close_in_dm">Close in DM</SelectItem></SelectContent>
          </Select>
        </Field>
      </div>
      <Field label="Audience"><Textarea rows={2} value={f.audience} onChange={e => set("audience", e.target.value)} placeholder="Who is a good fit" /></Field>
      <Field label="Personality"><Input value={f.personality} onChange={e => set("personality", e.target.value)} placeholder="e.g. warm, direct, a little playful" /></Field>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Qualify rules (one per line)"><Textarea rows={4} value={f.qualifyRules.join("\n")} onChange={e => set("qualifyRules", lines(e.target.value))} placeholder="Has an existing business" /></Field>
        <Field label="Disqualify rules (one per line)"><Textarea rows={4} value={f.disqualifyRules.join("\n")} onChange={e => set("disqualifyRules", lines(e.target.value))} placeholder="Budget under $500" /></Field>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Booking link"><Input value={f.bookingLink} onChange={e => set("bookingLink", e.target.value)} placeholder="https://cal.com/you" /></Field>
        <Field label="Payment link"><Input value={f.paymentLink} onChange={e => set("paymentLink", e.target.value)} placeholder="https://…" /></Field>
      </div>
      <Button onClick={() => save.mutate()} disabled={save.isPending} className="gap-2" data-testid="button-save-playbook"><Save className="w-4 h-4" />{save.isPending ? "Saving…" : "Save playbook"}</Button>
    </CardContent></Card>
  );
}
