import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import ClientLayout from "@/components/webinar-funnel/WebinarWorkspaceLayout";
import { formatIST } from "@shared/webinarFunnel";
import { Sparkles, RefreshCw, Check, X, Mail, MessageSquare, AlertTriangle } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { WebinarFunnelRow } from "./WebinarFunnels";
import { BackLink, EmptyState, ErrorState, PageHeader, Skeleton, StatTile, btn } from "@/components/webinar-funnel/ui";

type CloserSummary = {
  webinar: { id: string; title: string; slug: string; status: string; endedAt: string };
  counts: { awaitingReview: number; approved: number; sent: number; rejected: number; failed: number; errors: number };
  eligible: { eligible: number; purchased: number; unsubscribed: number };
};

type CloserDraft = {
  id: number; step: "nudge_24h" | "deadline_48h"; status: string;
  subject: string | null; body: string | null; sms: string | null; error: string | null;
  watched_pct: number | null; clicked: boolean;
  generated_at: string | null; reviewed_at: string | null; sent_at: string | null;
  name: string; email: string; phone: string | null;
};

const STEP_LABEL: Record<string, string> = { nudge_24h: "24h nudge", deadline_48h: "48h last call" };
const STATUS_STYLE: Record<string, string> = {
  draft: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  generating: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  approved: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  sent: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  rejected: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
  failed: "bg-red-500/15 text-red-300 border-red-500/30",
  error: "bg-red-500/15 text-red-300 border-red-500/30",
  cancelled: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
};

function DraftCard({ webinarId, draft, onChanged }: { webinarId: string; draft: CloserDraft; onChanged: () => void }) {
  const [subject, setSubject] = useState(draft.subject ?? "");
  const [body, setBody] = useState(draft.body ?? "");
  const reviewable = ["draft", "failed", "error"].includes(draft.status);

  const act = useMutation({
    mutationFn: async ({ action, payload }: { action: string; payload?: any }) => {
      await apiRequest("POST", `/api/webinar-funnels/${webinarId}/closer/drafts/${draft.id}/${action}`, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/webinar-funnels/${webinarId}/closer`] });
      onChanged();
    },
  });

  return (
    <li className="rounded-xl border border-white/[0.08] bg-[#111115] p-4 sm:p-5" data-testid={`closer-draft-${draft.id}`}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${STATUS_STYLE[draft.status] ?? STATUS_STYLE.draft}`}>
          {draft.status === "draft" ? "Awaiting review" : draft.status}
        </span>
        <span className="text-[11px] text-zinc-500">{STEP_LABEL[draft.step] ?? draft.step}</span>
        <span className="text-sm text-white font-medium">{draft.name}</span>
        <span className="text-xs text-zinc-500">{draft.email}</span>
        {draft.phone && <span className="text-xs text-zinc-500">· {draft.phone}</span>}
        <span className="ml-auto flex items-center gap-2 text-[11px] text-zinc-500">
          {draft.watched_pct != null && <span>watched {draft.watched_pct}%</span>}
          {draft.clicked && <span className="text-[#d4b461]">clicked offer</span>}
        </span>
      </div>

      {draft.status === "generating" ? (
        <p className="text-sm text-zinc-400 flex items-center gap-2"><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Drafting…</p>
      ) : reviewable ? (
        <div className="space-y-2">
          {draft.error && (
            <p className="text-xs text-red-300 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> {draft.error}</p>
          )}
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            aria-label="Subject"
            className="w-full h-10 px-3 rounded-lg text-sm text-white bg-white/[0.03] border border-white/[0.1] focus:border-[#2e78ef]/60 outline-none"
          />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            aria-label="Email body"
            rows={6}
            className="w-full px-3 py-2 rounded-lg text-sm text-white bg-white/[0.03] border border-white/[0.1] focus:border-[#2e78ef]/60 outline-none resize-y"
          />
          {draft.sms && (
            <p className="text-xs text-zinc-500 flex items-start gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 mt-0.5 shrink-0" /> SMS {draft.phone ? "to " + draft.phone : "(no phone on file)"}: {draft.sms}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              data-testid={`approve-${draft.id}`}
              disabled={act.isPending}
              onClick={() => act.mutate({ action: "approve", payload: { subject, body } })}
              className={btn("primary", "sm")}
            >
              <Check className="w-4 h-4" /> Approve &amp; queue
            </button>
            <button
              data-testid={`reject-${draft.id}`}
              disabled={act.isPending}
              onClick={() => act.mutate({ action: "reject" })}
              className={btn("secondary", "sm")}
            >
              <X className="w-4 h-4" /> Reject
            </button>
            <button
              data-testid={`regenerate-${draft.id}`}
              disabled={act.isPending}
              onClick={() => act.mutate({ action: "regenerate" })}
              className={btn("ghost", "sm")}
            >
              <RefreshCw className="w-4 h-4" /> Redraft
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-white">{draft.subject}</p>
          <p className="text-sm text-zinc-400 whitespace-pre-wrap">{draft.body}</p>
          {draft.sent_at && <p className="text-xs text-zinc-500 flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> Sent {formatIST(draft.sent_at)}</p>}
          {draft.error && draft.status === "sent" && <p className="text-xs text-zinc-500">{draft.error}</p>}
        </div>
      )}
    </li>
  );
}

export default function WebinarCloserReview({ id }: { id: string }) {
  const [, navigate] = useLocation();
  const { data: webinar } = useQuery<WebinarFunnelRow | null>({ queryKey: [`/api/webinar-funnels/${id}`] });
  const summaryKey = `/api/webinar-funnels/${id}/closer`;
  const draftsKey = `/api/webinar-funnels/${id}/closer/drafts`;
  const { data: summary, isLoading: sumLoading, isError: sumError, refetch: refetchSummary } = useQuery<CloserSummary | null>({ queryKey: [summaryKey] });
  const { data: drafts, isLoading, isError, refetch } = useQuery<CloserDraft[] | null>({ queryKey: [draftsKey] });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: [summaryKey] });
    queryClient.invalidateQueries({ queryKey: [draftsKey] });
  };

  const run = useMutation({
    mutationFn: async () => { await apiRequest("POST", `/api/webinar-funnels/${id}/closer/run`); },
    onSuccess: refreshAll,
  });

  const rows = drafts ?? [];
  return (
    <ClientLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <PageHeader
          back={<BackLink onClick={() => navigate(`/tools/webinars/${id}/registrations`)}>Registrations</BackLink>}
          eyebrow={webinar ? <span className="truncate min-w-0">{webinar.title}</span> : " "}
          title="AI follow-ups"
          description="Drafts are written for people who watched 50%+ or clicked the offer, and nothing is sent until you approve it. Buyers and unsubscribed people are skipped automatically."
          actions={
            <button data-testid="btn-run-closer" onClick={() => run.mutate()} disabled={run.isPending} className={btn("secondary", "md")}>
              <Sparkles className="w-4 h-4" /> {run.isPending ? "Drafting…" : "Check for drafts now"}
            </button>
          }
        />

        {sumLoading ? (
          <Skeleton className="h-24 mb-6" />
        ) : sumError || !summary ? (
          <ErrorState title="Couldn't load the closer" description="Check your connection and try again." onRetry={() => refetchSummary()} />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <StatTile label="Awaiting review" value={summary.counts.awaitingReview} testid="stat-awaiting" />
            <StatTile label="Approved" value={summary.counts.approved} testid="stat-approved" />
            <StatTile label="Sent" value={summary.counts.sent} testid="stat-sent" />
            <StatTile label="Skipped (bought / opted out)" value={summary.eligible.purchased + summary.eligible.unsubscribed} testid="stat-skipped" />
          </div>
        )}

        {isLoading ? (
          <Skeleton className="h-64" />
        ) : isError ? (
          <ErrorState title="Couldn't load drafts" description="Check your connection and try again." onRetry={() => refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            testid="closer-empty"
            icon={Sparkles}
            title="No follow-up drafts yet"
            description="Drafts appear 24h after the webinar ends for people who watched 50%+ or clicked the offer. Use the button above to check now."
          />
        ) : (
          <ul className="space-y-3" aria-label="Follow-up drafts">
            {rows.map((d) => (
              <DraftCard key={d.id} webinarId={id} draft={d} onChanged={refreshAll} />
            ))}
          </ul>
        )}
      </div>
    </ClientLayout>
  );
}
