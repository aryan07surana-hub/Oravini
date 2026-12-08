import { useState, useEffect, useMemo } from "react";
import { useRoute, useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import ClientLayout from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Trash2, Edit2, Clock, ArrowLeft, ArrowUp, ArrowDown, Mail, Play, Pause, Users, AlertTriangle, RotateCcw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { DeliverabilityNote } from "@/pages/client/EmailSequences";

const seqKey = (id: string) => [`/api/email-sequences/${id}`];
const invalidate = (id: string) => {
  queryClient.invalidateQueries({ queryKey: seqKey(id) });
  queryClient.invalidateQueries({ queryKey: [`/api/email-sequences/${id}/enrollments`] });
  queryClient.invalidateQueries({ queryKey: ["/api/email-sequences"] });
};

const delayLabel = (s: { delayDays: number; delayHours: number }) => {
  const parts = [s.delayDays ? `${s.delayDays} day${s.delayDays === 1 ? "" : "s"}` : "", s.delayHours ? `${s.delayHours} hour${s.delayHours === 1 ? "" : "s"}` : ""].filter(Boolean);
  return parts.length ? `Wait ${parts.join(" ")}` : "Send as soon as possible";
};
const REASON: Record<string, string> = {
  no_email: "no email", invalid_email: "invalid email", do_not_contact: "do not contact", archived: "archived",
  unsubscribed: "unsubscribed", already_enrolled: "already enrolled", not_found: "not found",
};

function StepCard({ step, index, total, onEdit, onDelete, onMove, canReorder }: any) {
  return (
    <div className="relative" data-testid={`step-${index + 1}`}>
      <div className="p-4 border border-card-border bg-card rounded-xl hover:border-primary/30 transition-all">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0"><span className="text-xs font-bold text-primary">{index + 1}</span></div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1"><Clock className="w-3 h-3 text-muted-foreground" /><span className="text-xs font-semibold text-foreground">{delayLabel(step)}</span></div>
              <p className="text-sm font-medium text-foreground truncate">{step.subject}</p>
              <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{(step.previewText || step.bodyHtml.replace(/<[^>]+>/g, " ")).slice(0, 200)}</p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button disabled={!canReorder || index === 0} onClick={() => onMove(index, -1)} title="Move up" className="p-1.5 rounded-lg hover:bg-primary/10 text-muted-foreground disabled:opacity-30"><ArrowUp className="w-3.5 h-3.5" /></button>
            <button disabled={!canReorder || index === total - 1} onClick={() => onMove(index, 1)} title="Move down" className="p-1.5 rounded-lg hover:bg-primary/10 text-muted-foreground disabled:opacity-30"><ArrowDown className="w-3.5 h-3.5" /></button>
            <button onClick={() => onEdit(step)} className="p-1.5 rounded-lg hover:bg-primary/10 text-muted-foreground hover:text-primary"><Edit2 className="w-3.5 h-3.5" /></button>
            <button onClick={() => onDelete(step.id)} className="p-1.5 rounded-lg hover:bg-red-500/10 text-muted-foreground hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
        </div>
      </div>
      {index < total - 1 && <div className="h-3" />}
    </div>
  );
}

function StepDialog({ open, onClose, existing, sequenceId }: any) {
  const { toast } = useToast();
  const blank = { subject: "", previewText: "", bodyHtml: "", bodyText: "", delayDays: 0, delayHours: 0 };
  const [form, setForm] = useState<any>(blank);
  useEffect(() => { setForm(existing ? { subject: existing.subject, previewText: existing.previewText || "", bodyHtml: existing.bodyHtml, bodyText: existing.bodyText || "", delayDays: existing.delayDays, delayHours: existing.delayHours } : blank); }, [existing, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useMutation({
    mutationFn: (data: any) => existing ? apiRequest("PATCH", `/api/email-sequences/${sequenceId}/steps/${existing.id}`, data) : apiRequest("POST", `/api/email-sequences/${sequenceId}/steps`, data),
    onSuccess: () => { invalidate(sequenceId); toast({ title: existing ? "Step updated" : "Step added" }); onClose(); },
    onError: (e: any) => toast({ title: "Couldn't save step", description: e.message, variant: "destructive" }),
  });
  const submit = () => save.mutate({ ...form, delayDays: Math.max(0, parseInt(String(form.delayDays)) || 0), delayHours: Math.max(0, parseInt(String(form.delayHours)) || 0) });
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{existing ? "Edit step" : "Add email step"}</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-4">
            <div><Label className="text-xs text-muted-foreground">Wait (days)</Label><Input className="mt-1" type="number" min={0} max={365} value={form.delayDays} onChange={(e) => setForm({ ...form, delayDays: e.target.value })} data-testid="step-days" /></div>
            <div><Label className="text-xs text-muted-foreground">Wait (hours)</Label><Input className="mt-1" type="number" min={0} max={23} value={form.delayHours} onChange={(e) => setForm({ ...form, delayHours: e.target.value })} data-testid="step-hours" /></div>
          </div>
          <p className="text-[11px] text-muted-foreground -mt-2">Counted from when the previous email went out (or from enrollment for the first step). Emails go out on an hourly schedule.</p>
          <div><Label className="text-xs text-muted-foreground">Subject *</Label><Input className="mt-1" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} data-testid="step-subject" /></div>
          <div><Label className="text-xs text-muted-foreground">Preview text</Label><Input className="mt-1" value={form.previewText} onChange={(e) => setForm({ ...form, previewText: e.target.value })} /></div>
          <div>
            <Label className="text-xs text-muted-foreground">Body (HTML) *</Label>
            <Textarea className="mt-1 font-mono text-xs" rows={9} value={form.bodyHtml} onChange={(e) => setForm({ ...form, bodyHtml: e.target.value })} placeholder="<p>Hi {{firstName}},</p>" data-testid="step-body" />
            <p className="text-[11px] text-muted-foreground mt-1">Merge fields: {"{{firstName}}"}, {"{{lastName}}"}, {"{{email}}"}. An unsubscribe link is added automatically.</p>
          </div>
          <div><Label className="text-xs text-muted-foreground">Plain-text version (optional)</Label><Textarea className="mt-1 text-xs" rows={3} value={form.bodyText} onChange={(e) => setForm({ ...form, bodyText: e.target.value })} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={save.isPending || !form.subject.trim() || !form.bodyHtml.trim()} data-testid="step-save">{save.isPending ? "Saving..." : existing ? "Save changes" : "Add step"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EnrollDialog({ open, onClose, sequenceId }: { open: boolean; onClose: () => void; sequenceId: string }) {
  const { toast } = useToast();
  const [source, setSource] = useState<"crm" | "em">("crm");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => { setPicked(new Set()); }, [source, open]);
  const url = `/api/email-sequences/contacts?source=${source}&sequenceId=${sequenceId}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}`;
  const { data, isLoading } = useQuery<{ contacts: any[] }>({ queryKey: [url], enabled: open });
  const contacts = data?.contacts ?? [];
  const eligible = useMemo(() => contacts.filter((c) => c.eligible), [contacts]);
  const enroll = useMutation({
    mutationFn: () => apiRequest("POST", `/api/email-sequences/${sequenceId}/enroll`, { source, contactIds: [...picked] }),
    onSuccess: (r: any) => {
      invalidate(sequenceId); queryClient.invalidateQueries({ queryKey: [url] });
      toast({ title: `${r.enrolled} contact${r.enrolled === 1 ? "" : "s"} enrolled`, description: r.skipped.length ? `${r.skipped.length} skipped: ${[...new Set(r.skipped.map((s: any) => REASON[s.reason] || s.reason))].join(", ")}` : undefined });
      setPicked(new Set()); if (!r.skipped.length) onClose();
    },
    onError: (e: any) => toast({ title: "Couldn't enroll", description: e.message, variant: "destructive" }),
  });
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-xl" data-testid="enroll-dialog">
        <DialogHeader><DialogTitle>Enroll contacts</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <Tabs value={source} onValueChange={(v) => setSource(v as any)}>
            <TabsList><TabsTrigger value="crm" data-testid="enroll-tab-crm">CRM contacts</TabsTrigger><TabsTrigger value="em" data-testid="enroll-tab-em">Email contacts</TabsTrigger></TabsList>
          </Tabs>
          <Input placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{picked.size} selected · {eligible.length} eligible</span>
            <button className="underline" onClick={() => setPicked(new Set(eligible.slice(0, 500).map((c) => c.id)))}>Select all eligible</button>
          </div>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-border divide-y divide-border">
            {isLoading ? <p className="p-4 text-sm text-muted-foreground">Loading...</p> : contacts.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">{source === "crm" ? "No CRM contacts found." : "No email contacts yet. Enrolling CRM contacts adds them here."}</p>
            ) : contacts.map((c) => (
              <label key={c.id} className={`flex items-center gap-3 px-3 py-2 text-sm ${c.eligible ? "cursor-pointer hover:bg-muted/40" : "opacity-50"}`} data-testid={`pick-${c.id}`}>
                <Checkbox checked={picked.has(c.id)} disabled={!c.eligible} onCheckedChange={() => toggle(c.id)} />
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{c.name || c.email || "(no name)"}</p><p className="truncate text-xs text-muted-foreground">{c.email || "no email"}</p></div>
                {c.reason && <span className="text-[11px] text-muted-foreground">{REASON[c.reason] || c.reason}</span>}
              </label>
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={() => enroll.mutate()} disabled={!picked.size || enroll.isPending} data-testid="enroll-submit">{enroll.isPending ? "Enrolling..." : `Enroll ${picked.size || ""}`.trim()}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function SequenceBuilder() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [match, params] = useRoute("/email-sequences/:id");
  const sequenceId = params?.id || "";
  const [stepOpen, setStepOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [enrollOpen, setEnrollOpen] = useState(false);

  const { data: seq, isLoading, error } = useQuery<any>({ queryKey: seqKey(sequenceId), enabled: !!sequenceId, retry: false });
  const { data: enrollments = [] } = useQuery<any[]>({ queryKey: [`/api/email-sequences/${sequenceId}/enrollments`], enabled: !!sequenceId && !!seq });
  const steps: any[] = seq?.steps ?? [];

  const del = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/email-sequences/${sequenceId}/steps/${id}`),
    onSuccess: () => { invalidate(sequenceId); toast({ title: "Step deleted" }); },
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => apiRequest("POST", `/api/email-sequences/${sequenceId}/steps/reorder`, { stepIds: ids }),
    onSuccess: () => invalidate(sequenceId),
    onError: (e: any) => toast({ title: "Can't reorder", description: e.message, variant: "destructive" }),
  });
  const status = useMutation({
    mutationFn: (s: string) => apiRequest("PATCH", `/api/email-sequences/${sequenceId}`, { status: s }),
    onSuccess: () => invalidate(sequenceId),
    onError: (e: any) => toast({ title: "Can't change status", description: e.message, variant: "destructive" }),
  });
  const retry = useMutation({
    mutationFn: () => apiRequest("POST", `/api/email-sequences/${sequenceId}/retry-failed`),
    onSuccess: (r: any) => { invalidate(sequenceId); toast({ title: `${r.retried} email${r.retried === 1 ? "" : "s"} re-queued` }); },
  });
  const move = (i: number, dir: -1 | 1) => { const ids = steps.map((s) => s.id); [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]]; reorder.mutate(ids); };

  if (!match || !sequenceId || error || (!isLoading && !seq)) {
    return <ClientLayout><div className="p-6 text-center space-y-3"><p className="text-muted-foreground">Sequence not found</p><Button variant="outline" onClick={() => setLocation("/email-sequences")}>Back to sequences</Button></div></ClientLayout>;
  }
  const active = seq?.status === "active";
  const sentAny = (seq?.stats?.sent ?? 0) > 0;

  return (
    <ClientLayout>
      <div className="p-6 space-y-6 max-w-4xl mx-auto" data-testid="sequence-builder">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => setLocation("/email-sequences")} className="gap-2"><ArrowLeft className="w-4 h-4" /> Back</Button>
            <div>
              <div className="flex items-center gap-2"><h1 className="text-xl font-bold text-foreground">{seq?.name || "Sequence"}</h1>{seq && <Badge variant="secondary">{seq.status}</Badge>}</div>
              <p className="text-xs text-muted-foreground">Build your multi-step email sequence</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="gap-2" onClick={() => setEnrollOpen(true)} disabled={!steps.length} data-testid="open-enroll"><Users className="w-4 h-4" /> Enroll contacts</Button>
            <Button className="gap-2" onClick={() => status.mutate(active ? "paused" : "active")} disabled={status.isPending || !steps.length} data-testid="activate">
              {active ? <><Pause className="w-4 h-4" /> Pause</> : <><Play className="w-4 h-4" /> Activate</>}
            </Button>
          </div>
        </div>

        <DeliverabilityNote />

        {seq?.lastError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400" data-testid="send-error">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1"><p className="font-medium">Last send problem</p><p className="text-xs mt-0.5">{seq.lastError.message}</p></div>
            {!!seq.stats?.failed && <Button size="sm" variant="outline" className="gap-1.5" onClick={() => retry.mutate()}><RotateCcw className="w-3.5 h-3.5" /> Retry {seq.stats.failed} failed</Button>}
          </div>
        )}
        {!seq?.lastError && !!seq?.stats?.failed && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">
            <AlertTriangle className="w-4 h-4" /><p className="flex-1">{seq.stats.failed} email(s) failed to send.</p>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => retry.mutate()}><RotateCcw className="w-3.5 h-3.5" /> Retry</Button>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Steps ({steps.length})</h2>
            <Button size="sm" className="gap-2" onClick={() => { setEditing(null); setStepOpen(true); }} data-testid="add-step"><Plus className="w-4 h-4" /> Add step</Button>
          </div>
          {sentAny && <p className="text-[11px] text-muted-foreground">Steps can't be reordered once emails have been sent.</p>}
          {isLoading ? <div className="text-center py-8"><div className="w-6 h-6 rounded-full border-2 animate-spin mx-auto" style={{ borderColor: "#2e78ef", borderTopColor: "transparent" }} /></div>
            : steps.length === 0 ? (
              <div className="text-center py-14 border border-dashed border-border rounded-2xl">
                <Mail className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-30" />
                <p className="text-sm text-muted-foreground mb-4">No steps yet. Add your first email.</p>
                <Button className="gap-2" onClick={() => { setEditing(null); setStepOpen(true); }}><Plus className="w-4 h-4" /> Add first step</Button>
              </div>
            ) : steps.map((s, i) => (
              <StepCard key={s.id} step={s} index={i} total={steps.length} canReorder={!sentAny && !reorder.isPending}
                onEdit={(st: any) => { setEditing(st); setStepOpen(true); }} onDelete={(id: string) => { if (confirm("Delete this step?")) del.mutate(id); }} onMove={move} />
            ))}
        </div>

        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Enrolled contacts ({enrollments.length})</h2>
          {enrollments.length === 0 ? <p className="text-sm text-muted-foreground">No one is enrolled yet.</p> : (
            <Card><CardContent className="p-0 divide-y divide-border" data-testid="enrollments">
              {enrollments.map((e) => (
                <div key={e.contactId} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <div className="min-w-0"><p className="truncate font-medium">{e.name || e.email}</p><p className="truncate text-xs text-muted-foreground">{e.email}{!e.subscribed && " · unsubscribed"}</p></div>
                  <span className="text-xs text-muted-foreground">{e.sent}/{e.total} sent{e.failed ? <span className="text-red-400"> · {e.failed} failed</span> : null}</span>
                </div>
              ))}
            </CardContent></Card>
          )}
        </div>

        <StepDialog open={stepOpen} onClose={() => { setStepOpen(false); setEditing(null); }} existing={editing} sequenceId={sequenceId} />
        <EnrollDialog open={enrollOpen} onClose={() => setEnrollOpen(false)} sequenceId={sequenceId} />
      </div>
    </ClientLayout>
  );
}
