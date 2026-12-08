import { useState } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import ClientLayout from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Mail, Plus, Trash2, Play, Pause, AlertTriangle, Settings2, ChevronRight, Info } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { SmtpForm, DELIVERABILITY_NOTE, type SmtpStatus } from "@/components/emailSequences/SmtpForm";

const TYPES = ["nurture", "welcome", "upsell", "winback", "launch", "promo", "post_purchase", "feedback", "referral", "webinar", "abandonment", "milestone"];
const STATUS_STYLE: Record<string, string> = {
  draft: "bg-zinc-500/15 text-zinc-400", active: "bg-emerald-500/15 text-emerald-500", paused: "bg-amber-500/15 text-amber-500", archived: "bg-zinc-500/10 text-zinc-500",
};

export function DeliverabilityNote() {
  return (
    <div className="flex gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground" data-testid="deliverability-note">
      <Info className="w-4 h-4 shrink-0 mt-0.5" /> <p>{DELIVERABILITY_NOTE}</p>
    </div>
  );
}

function NewSequenceDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [form, setForm] = useState({ name: "", type: "nurture", description: "" });
  const create = useMutation({
    mutationFn: () => apiRequest("POST", "/api/email-sequences", form),
    onSuccess: (seq: any) => { queryClient.invalidateQueries({ queryKey: ["/api/email-sequences"] }); onClose(); setForm({ name: "", type: "nurture", description: "" }); setLocation(`/email-sequences/${seq.id}`); },
    onError: (e: any) => toast({ title: "Couldn't create", description: e.message, variant: "destructive" }),
  });
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>New email sequence</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div><Label className="text-xs text-muted-foreground">Name *</Label><Input className="mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Welcome series" data-testid="new-seq-name" /></div>
          <div>
            <Label className="text-xs text-muted-foreground">Type</Label>
            <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>{TYPES.map((t) => <SelectItem key={t} value={t}>{t.replace("_", " ")}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label className="text-xs text-muted-foreground">Description</Label><Textarea className="mt-1 resize-none" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => create.mutate()} disabled={!form.name.trim() || create.isPending} data-testid="new-seq-create">{create.isPending ? "Creating..." : "Create & add steps"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function EmailSequences() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [newOpen, setNewOpen] = useState(false);
  const [editSmtp, setEditSmtp] = useState(false);
  const { data: smtp, isLoading: smtpLoading } = useQuery<SmtpStatus>({ queryKey: ["/api/email-sequences/smtp"] });
  const { data: seqs = [], isLoading } = useQuery<any[]>({ queryKey: ["/api/email-sequences"], enabled: !!smtp?.configured });

  const toggle = useMutation({
    mutationFn: (s: any) => apiRequest("PATCH", `/api/email-sequences/${s.id}`, { status: s.status === "active" ? "paused" : "active" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/email-sequences"] }),
    onError: (e: any) => toast({ title: "Can't change status", description: e.message, variant: "destructive" }),
  });
  const del = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/email-sequences/${id}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/email-sequences"] }); toast({ title: "Sequence deleted" }); },
  });

  return (
    <ClientLayout>
      <div className="p-6 space-y-6 max-w-5xl mx-auto" data-testid="email-sequences-page">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-foreground flex items-center gap-2"><Mail className="w-5 h-5" /> Email Sequences</h1>
            <p className="text-sm text-muted-foreground mt-1">Multi-step email follow-ups sent from your own SMTP account.</p>
          </div>
          {smtp?.configured && (
            <div className="flex gap-2">
              <Button variant="outline" className="gap-2" onClick={() => setEditSmtp((v) => !v)} data-testid="smtp-toggle"><Settings2 className="w-4 h-4" /> SMTP settings</Button>
              <Button className="gap-2" onClick={() => setNewOpen(true)} data-testid="new-sequence"><Plus className="w-4 h-4" /> New sequence</Button>
            </div>
          )}
        </div>

        {smtpLoading ? (
          <div className="text-center py-16"><div className="w-6 h-6 rounded-full border-2 animate-spin mx-auto" style={{ borderColor: "#2e78ef", borderTopColor: "transparent" }} /></div>
        ) : !smtp?.configured ? (
          <Card data-testid="smtp-gate">
            <CardContent className="p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold">Connect your SMTP first</h2>
                <p className="text-sm text-muted-foreground mt-1">Sequences send from your own mailbox or email provider. Add your SMTP details, then send yourself a test email. Until that works, sequences can't be activated.</p>
              </div>
              <DeliverabilityNote />
              <SmtpForm status={smtp} />
            </CardContent>
          </Card>
        ) : (
          <>
            {!smtp.verified && (
              <div className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-500" data-testid="smtp-unverified-banner">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>Your SMTP isn't verified. Open SMTP settings and send a test email. Active sequences won't send until it passes.</p>
              </div>
            )}
            {(editSmtp || !smtp.verified) && (
              <Card><CardContent className="p-6 space-y-5"><DeliverabilityNote /><SmtpForm status={smtp} onDone={() => setEditSmtp(false)} /></CardContent></Card>
            )}

            {isLoading ? (
              <div className="text-center py-12"><div className="w-6 h-6 rounded-full border-2 animate-spin mx-auto" style={{ borderColor: "#2e78ef", borderTopColor: "transparent" }} /></div>
            ) : seqs.length === 0 ? (
              <div className="text-center py-16 border border-dashed border-border rounded-2xl" data-testid="empty-list">
                <Mail className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-30" />
                <p className="text-sm text-muted-foreground mb-4">No sequences yet.</p>
                <Button className="gap-2" onClick={() => setNewOpen(true)}><Plus className="w-4 h-4" /> Create your first sequence</Button>
              </div>
            ) : (
              <div className="space-y-3" data-testid="sequence-list">
                {seqs.map((s) => (
                  <Card key={s.id} className="hover:border-primary/30 transition-colors" data-testid={`seq-${s.id}`}>
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <button className="flex-1 text-left min-w-0" onClick={() => setLocation(`/email-sequences/${s.id}`)}>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-foreground truncate">{s.name}</span>
                            <Badge className={`${STATUS_STYLE[s.status] || ""} border-transparent`}>{s.status}</Badge>
                            <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{s.type?.replace("_", " ")}</span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            {s.stepCount} step{s.stepCount === 1 ? "" : "s"} · {s.stats?.enrolled ?? 0} enrolled · {s.stats?.sent ?? 0} sent · {s.stats?.pending ?? 0} queued
                            {s.stats?.failed ? <span className="text-red-400"> · {s.stats.failed} failed</span> : null}
                          </p>
                        </button>
                        <div className="flex items-center gap-1">
                          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => toggle.mutate(s)} disabled={toggle.isPending || s.status === "archived"} data-testid={`toggle-${s.id}`}>
                            {s.status === "active" ? <><Pause className="w-3.5 h-3.5" /> Pause</> : <><Play className="w-3.5 h-3.5" /> Activate</>}
                          </Button>
                          <button onClick={() => { if (confirm("Delete this sequence and its queued emails?")) del.mutate(s.id); }} className="p-2 rounded-lg hover:bg-red-500/10 text-muted-foreground hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
                          <button onClick={() => setLocation(`/email-sequences/${s.id}`)} className="p-2 rounded-lg hover:bg-primary/10 text-muted-foreground"><ChevronRight className="w-4 h-4" /></button>
                        </div>
                      </div>
                      {s.lastError && (
                        <div className="flex gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-400" data-testid={`seq-error-${s.id}`}>
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /><p>Last send problem: {s.lastError.message}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </>
        )}
        <NewSequenceDialog open={newOpen} onClose={() => setNewOpen(false)} />
      </div>
    </ClientLayout>
  );
}
