import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import AdminLayout from "@/components/layout/AdminLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, ShieldAlert, Lock } from "lucide-react";

type Count = { label: string; count: number | null };
type Area = { key: string; label: string; counts: Count[]; total: number; unavailable: boolean; proposal: { action: string; text: string }; note?: string };
type Review = { status: "proposal"; deletionEnabled: false; account: { id: string; name: string; email: string; plan: string }; gate: { paid: boolean; reasons: string[] }; areas: Area[] };

const ACTION: Record<string, { label: string; cls: string }> = {
  remove: { label: "Proposed: remove", cls: "border-red-500/40 text-red-600" },
  retain: { label: "Proposed: retain", cls: "border-emerald-500/40 text-emerald-700" },
  retain_if_anonymized: { label: "Proposed: retain only if anonymized", cls: "border-amber-500/50 text-amber-700" },
  keep_replies_tombstone_post: { label: "Proposed: keep replies, post becomes \"deleted user\"", cls: "border-amber-500/50 text-amber-700" },
  decision_needed: { label: "Decision needed (not in the proposal)", cls: "border-zinc-400 text-zinc-600" },
};

/** Read-only review. Nothing on this page can delete, change or reset anything. */
export default function AdminDeletionReview() {
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<string>("");
  const accounts = useQuery<{ id: string; name: string; email: string; plan: string }[]>({ queryKey: [`/api/admin/deletion-review/accounts?q=${encodeURIComponent(term)}`] });
  const review = useQuery<Review>({ queryKey: [`/api/admin/deletion-review/${picked}`], enabled: !!picked });
  const r = review.data;

  return (
    <AdminLayout>
      <div className="p-6 space-y-6 max-w-5xl">
        <div>
          <h1 className="text-3xl font-bold text-white">Account Deletion Review</h1>
          <p className="text-base text-zinc-400 mt-1">See what deleting an account WOULD remove or keep under the retention proposal. This page only reads data.</p>
          <p className="text-xs text-amber-600 mt-1" data-testid="proposal-banner">Every retention choice below is a proposal for review, not a settled policy. Nothing is deleted from here.</p>
        </div>

        <Card className="border border-card-border"><CardContent className="p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <Input value={term} onChange={e => setTerm(e.target.value)} placeholder="Find an account by name or email" className="pl-9" data-testid="input-account-search" />
          </div>
          <div className="flex flex-wrap gap-2">
            {(accounts.data ?? []).map(a => (
              <Button key={a.id} variant={picked === a.id ? "default" : "outline"} size="sm" onClick={() => setPicked(a.id)} data-testid={`pick-${a.id}`}>
                {a.name} <span className="ml-2 opacity-70">{a.email}</span> <Badge variant="outline" className="ml-2 text-[10px]">{a.plan}</Badge>
              </Button>
            ))}
            {accounts.isError && <p className="text-sm text-destructive">Could not load accounts.</p>}
            {accounts.data && !accounts.data.length && <p className="text-sm text-muted-foreground">No matching accounts.</p>}
          </div>
        </CardContent></Card>

        {review.isError && <p className="text-sm text-destructive" data-testid="review-error">Could not build the review for this account.</p>}
        {r && (
          <>
            <Card className={`border ${r.gate.paid ? "border-amber-500/60" : "border-card-border"}`} data-testid="account-card"><CardContent className="p-4 flex items-start justify-between gap-4 flex-wrap">
              <div>
                <p className="text-lg font-semibold text-foreground">{r.account.name}</p>
                <p className="text-sm text-muted-foreground">{r.account.email} · plan: {r.account.plan}</p>
              </div>
              {r.gate.paid ? (
                <div className="flex items-start gap-2 text-amber-700" data-testid="paid-gate">
                  <ShieldAlert className="w-5 h-5 mt-0.5 shrink-0" />
                  <div><p className="text-sm font-semibold">Paid account: deletion stays gated</p><ul className="text-xs list-disc ml-4">{r.gate.reasons.map(x => <li key={x}>{x}</li>)}</ul></div>
                </div>
              ) : <Badge variant="outline" data-testid="free-gate">Free account</Badge>}
            </CardContent></Card>

            <div className="space-y-3">
              {r.areas.map(a => {
                const act = ACTION[a.proposal.action] ?? ACTION.decision_needed;
                return (
                  <Card key={a.key} className="border border-card-border" data-testid={`area-${a.key}`}><CardContent className="p-4">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div>
                        <p className="font-semibold text-foreground">{a.label} <span className="text-muted-foreground font-normal">· {a.unavailable ? `${a.total}+ (some tables not present here)` : a.total} {a.total === 1 ? "record" : "records"}</span></p>
                        <p className="text-sm text-muted-foreground mt-1">{a.proposal.text}</p>
                        {a.note && <p className="text-xs text-amber-700 mt-1">{a.note}</p>}
                      </div>
                      <Badge variant="outline" className={`text-xs ${act.cls}`} data-testid={`action-${a.key}`}>{act.label}</Badge>
                    </div>
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
                      {a.counts.map(c => (
                        <div key={c.label} className="flex justify-between text-sm border-b border-border/50 py-0.5"><span className="text-muted-foreground">{c.label}</span><span className="tabular-nums font-medium">{c.count === null ? "not available" : c.count}</span></div>
                      ))}
                    </div>
                  </CardContent></Card>
                );
              })}
            </div>

            <div className="flex items-center gap-3">
              <Button disabled aria-disabled="true" variant="outline" title="Deletion is not enabled. This page is a review only." data-testid="btn-confirm-deletion-disabled"><Lock className="w-4 h-4 mr-2" /> Confirm deletion</Button>
              <span className="text-sm text-muted-foreground" data-testid="not-enabled-note">Not enabled. Deletion cannot be run from this page.</span>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
