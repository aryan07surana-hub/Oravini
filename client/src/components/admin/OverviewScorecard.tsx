import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, BarChart2 } from "lucide-react";
import { format } from "date-fns";

import { REPORTING_TZ, reportingZoneLabel } from "@/lib/reportingTimezone";

export const OVERVIEW_TZ = REPORTING_TZ.zone;
type Pair = { current: number; previous: number };
type Off = { available: false; reason: string };
type Resp = {
  tz: string;
  windows: { current: { start: string; end: string }; previous: { start: string; end: string } } | null;
  scorecard: {
    signups: ({ available: true; signups: Pair; onboardingComplete: Pair; verifiedCharge: ({ available: true } & Pair) | Off }) | Off;
    revenue: ({ available: true; byCurrency: { currency: string; current: { grossCents: number; payments: number }; previous: { grossCents: number; payments: number } }[] }) | Off;
  };
  activation: Off;
  attention: {
    needsReview: ({ available: true; total: number; items: { id: string; amountCents: number; currency: string; paidAt: string; reason: string | null; name: string | null; email: string | null }[] }) | Off;
    overdueTasks: ({ available: true; total: number; items: { id: string; title: string; dueAt: string; contactId: string; contact: string }[] }) | Off;
  };
};

const money = (cents: number, cur: string) => new Intl.NumberFormat("en-US", { style: "currency", currency: cur.toUpperCase(), minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const day = (d?: string) => (d ? format(new Date(`${d}T12:00:00`), "MMM d") : "");
const Unavailable = ({ reason }: { reason: string }) => <span className="text-sm text-muted-foreground" role="status">Unavailable — {reason}</span>;

function Row({ label, value, prev, note }: { label: string; value: string; prev: string; note?: string }) {
  return <div className="flex items-baseline justify-between gap-3 border-b border-border/60 py-2 last:border-0">
    <div className="min-w-0"><p className="text-sm font-medium">{label}</p>{note && <p className="text-[11px] text-muted-foreground">{note}</p>}</div>
    <p className="shrink-0 text-right"><span className="text-lg font-bold tabular-nums">{value}</span><span className="block text-[11px] text-muted-foreground">before: {prev}</span></p>
  </div>;
}

/** Weekly scorecard + Needs attention, shown at the top of the admin Overview. */
export default function OverviewScorecard() {
  const { data, isLoading, isError } = useQuery<Resp>({ queryKey: [`/api/admin/overview-scorecard?tz=${encodeURIComponent(OVERVIEW_TZ)}`], refetchInterval: 120000 });
  if (isError) return <p role="alert" className="mb-8 text-sm text-muted-foreground">The weekly scorecard could not be loaded. Refresh to try again.</p>;
  if (isLoading || !data) return <div className="mb-8 grid gap-4 lg:grid-cols-3"><Skeleton className="h-56 lg:col-span-2" /><Skeleton className="h-56" /></div>;
  const { scorecard: sc, attention: at, windows: w } = data;
  const range = w ? `${day(w.current.start)}–${day(w.current.end)} vs ${day(w.previous.start)}–${day(w.previous.end)}` : "";
  const s = sc.signups.available ? sc.signups : null;
  const items = (at.needsReview.available ? at.needsReview.total : 0) + (at.overdueTasks.available ? at.overdueTasks.total : 0);
  return (
    <section className="mb-8 grid gap-4 lg:grid-cols-3" data-testid="overview-scorecard" aria-label="Weekly scorecard and needs attention">
      <Card className="border border-card-border lg:col-span-2"><CardContent className="p-4">
        <div className="mb-1 flex items-center gap-2"><BarChart2 className="h-4 w-4 text-primary" /><h2 className="text-sm font-semibold">Weekly scorecard</h2></div>
        <p className="mb-2 text-[11px] text-muted-foreground">Last 7 complete days vs the 7 before ({range}). Days are in {reportingZoneLabel(REPORTING_TZ)}. Today is not counted.</p>
        <h3 className="mt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">New client accounts</h3>
        {s ? <>
          <Row label="Signups" value={String(s.signups.current)} prev={String(s.signups.previous)} note="Client accounts only." />
          <Row label="Finished onboarding" value={String(s.onboardingComplete.current)} prev={String(s.onboardingComplete.previous)} note="Of those signups, complete as of now. Not a strict funnel." />
          {s.verifiedCharge.available
            ? <Row label="With a verified Whop charge" value={String(s.verifiedCharge.current)} prev={String(s.verifiedCharge.previous)} note="Of those signups, charged at any time up to now." />
            : <p className="py-2"><Unavailable reason={s.verifiedCharge.reason} /></p>}
        </> : <p className="py-2"><Unavailable reason={sc.signups.available ? "" : sc.signups.reason} /></p>}
        <p className="mt-1 text-[11px] text-muted-foreground" data-testid="activation-note">Activation is not shown: {data.activation.reason.replace(/\.$/, "")}.</p>
        <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Whop sales (gross)</h3>
        {sc.revenue.available ? (sc.revenue.byCurrency.length
          ? sc.revenue.byCurrency.map(c => <Row key={c.currency} label={c.currency.toUpperCase()} value={money(c.current.grossCents, c.currency)} prev={money(c.previous.grossCents, c.currency)} note={`${c.current.payments} original charge${c.current.payments === 1 ? "" : "s"} by payment date.`} />)
          : <p className="py-2 text-sm text-muted-foreground">No recorded Whop charges in these 14 days.</p>)
          : <p className="py-2"><Unavailable reason={sc.revenue.reason} /></p>}
        <p className="mt-2 text-[11px] text-muted-foreground">Original charge amounts before fees, with later refunds and disputes still included. Currencies are not added together. Not payouts, and not MRR.</p>
      </CardContent></Card>

      <Card className="border border-card-border"><CardContent className="p-4">
        <div className="mb-3 flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" /><h2 className="text-sm font-semibold">Needs attention</h2>{items > 0 && <span className="ml-auto rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-300">{items}</span>}</div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Payments to review this month</h3>
        {at.needsReview.available ? (at.needsReview.total ? <ul className="mt-1 space-y-1.5">
          {at.needsReview.items.map(p => <li key={p.id} className="text-sm"><span className="font-medium">{p.name || p.email || "Unknown customer"}</span> · {money(p.amountCents, p.currency)} <span className="text-xs text-muted-foreground">{p.reason || "flagged"}</span></li>)}
          {at.needsReview.total > at.needsReview.items.length && <li className="text-xs text-muted-foreground">+{at.needsReview.total - at.needsReview.items.length} more</li>}
        </ul> : <p className="mt-1 text-sm text-muted-foreground">None flagged.</p>) : <p className="mt-1"><Unavailable reason={at.needsReview.reason} /></p>}
        <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Overdue CRM tasks</h3>
        {at.overdueTasks.available ? (at.overdueTasks.total ? <ul className="mt-1 space-y-1.5">
          {at.overdueTasks.items.map(t => <li key={t.id} className="text-sm"><span className="font-medium">{t.title}</span> <span className="text-xs text-muted-foreground">· {t.contact} · due {format(new Date(`${t.dueAt}${/Z|[+-]\d\d:?\d\d$/.test(t.dueAt) ? "" : "Z"}`), "MMM d")}</span></li>)}
          {at.overdueTasks.total > at.overdueTasks.items.length && <li className="text-xs text-muted-foreground">+{at.overdueTasks.total - at.overdueTasks.items.length} more</li>}
        </ul> : <p className="mt-1 text-sm text-muted-foreground">No overdue tasks on active contacts.</p>) : <p className="mt-1"><Unavailable reason={at.overdueTasks.reason} /></p>}
        <p className="mt-3 text-[11px] text-muted-foreground">Open tasks past their due date on contacts that are not archived or marked do-not-contact. <Link href="/admin/crm" className="underline">Open CRM</Link></p>
      </CardContent></Card>
    </section>
  );
}
