import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { UserPlus, TrendingUp, TrendingDown, Users, ClipboardCheck } from "lucide-react";
import { format } from "date-fns";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

const BLUE = "#2e78ef";
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase(), minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100);

const PLAN_LABEL: Record<string, string> = { free: "Free", starter: "Starter", growth: "Growth", pro: "Pro", elite: "Elite", growth_video: "Growth + Video" };

function Stat({ icon: Icon, label, value, sub, color = BLUE, delta }: { icon: any; label: string; value: string; sub?: string; color?: string; delta?: number | null }) {
  return (
    <Card className="border border-card-border">
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-2">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: `${color}20` }}><Icon className="w-4 h-4" style={{ color }} /></div>
          {delta != null && (
            <span className={`text-[11px] font-semibold flex items-center gap-0.5 ${delta >= 0 ? "text-emerald-400" : "text-red-400"}`}>
              {delta >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}{Math.abs(delta)}%
            </span>
          )}
        </div>
        <p className="text-2xl font-bold text-foreground leading-none">{value}</p>
        <p className="text-xs text-muted-foreground mt-1.5">{label}</p>
        {sub && <p className="text-[11px] text-muted-foreground mt-0.5">{sub}</p>}
      </CardContent>
    </Card>
  );
}

const tip = { background: "#18181b", border: "1px solid #3f3f46", borderRadius: 8, fontSize: 11 };

/** Signups + Whop money dashboard shown at the top of Elite Members. */
export default function GrowthDashboard() {
  const { data, isLoading, isError } = useQuery<any>({ queryKey: [`/api/admin/growth-summary?tz=${encodeURIComponent(tz)}`], refetchInterval: 60000 });
  if (isError) return <p role="alert" className="mb-6 text-sm text-muted-foreground">Could not load growth or payments data. Refresh to try again.</p>;
  if (isLoading || !data) return <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">{Array(8).fill(0).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>;

  const { signups, survey, revenue: rev, plans } = data;
  const delta = signups.prev30 > 0 ? Math.round(((signups.last30 - signups.prev30) / signups.prev30) * 100) : null;
  const surveyPct = survey.total ? Math.round((survey.done / survey.total) * 100) : 0;
  const trend = signups.trend.map((t: any) => ({ ...t, label: format(new Date(`${t.day}T12:00:00`), "MMM d") }));

  return (
    <section className="mb-10 space-y-4" data-testid="growth-dashboard">
      <MonthlyPayments monthly={rev.monthly} connected={rev.connected} zone={data.tz || tz} />
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <Stat icon={UserPlus} label="New signups today" value={String(signups.today)} sub={`${signups.last7} in the last 7 days`} />
        <Stat icon={Users} label="Signups (30 days)" value={String(signups.last30)} sub={`${signups.total} total members`} delta={delta} color="#10b981" />
        <Stat icon={ClipboardCheck} label="Survey completion" value={`${surveyPct}%`} sub={`${survey.done} of ${survey.total} finished`} color="#a855f7" />
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        <Card className="border border-card-border"><CardContent className="p-4">
          <p className="text-sm font-semibold text-foreground mb-3">Signups — last 30 days</p>
          <ResponsiveContainer width="100%" height={180}>
            <AreaChart data={trend} margin={{ left: -24, right: 4, top: 4 }}>
              <defs><linearGradient id="gs" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={BLUE} stopOpacity={0.5} /><stop offset="100%" stopColor={BLUE} stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="#27272a" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#71717a" }} tickLine={false} axisLine={false} interval={4} />
              <YAxis tick={{ fontSize: 10, fill: "#71717a" }} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={tip} formatter={(v: any) => [v, "Signups"]} />
              <Area type="monotone" dataKey="signups" stroke={BLUE} fill="url(#gs)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent></Card>

        <Card className="border border-card-border"><CardContent className="p-4">
          <p className="text-sm font-semibold text-foreground mb-3">Members by plan</p>
          <div className="space-y-2">
            {plans.map((p: any) => {
              const pct = signups.total ? Math.round((p.count / signups.total) * 100) : 0;
              return (
                <div key={p.plan} className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground w-16">{PLAN_LABEL[p.plan] ?? p.plan}</span>
                  <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: BLUE }} /></div>
                  <span className="text-xs text-muted-foreground w-24 text-right">{p.count} ({pct}%)</span>
                </div>
              );
            })}
          </div>
        </CardContent></Card>

      </div>
    </section>
  );
}

interface MonthlyPaymentsData {
  month: string;
  totals: { currency: string; grossCents: number; payments: number }[];
  recent: { id: string; amountCents: number; currency: string; status: string; paidAt: string; name?: string; email?: string }[];
}
const paymentStatus: Record<string, string> = {
  fulfilled: "Paid", needs_review: "Paid · needs review", refunded: "Refunded", disputed: "Disputed",
};
function MonthlyPayments({ monthly, connected, zone }: { monthly?: MonthlyPaymentsData; connected: boolean; zone: string }) {
  const label = monthly ? format(new Date(`${monthly.month}-01T12:00:00`), "MMMM yyyy") : null;
  const paidDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: zone });
  const paymentCount = monthly?.totals.reduce((total, row) => total + row.payments, 0);
  return <Card data-testid="monthly-plan-payments"><CardContent className="space-y-4 p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h2 className="text-xl font-semibold">Monthly payments</h2><p className="mt-1 text-sm text-muted-foreground">Oravini plan sales collected through Whop.</p></div>
      {label && <span className="rounded-lg border px-3 py-2 text-xs font-medium text-muted-foreground">{label} · {zone}</span>}
    </div>
    {!connected ? <p className="text-sm text-muted-foreground">The Whop plan billing ledger is unavailable.</p> : !monthly ?
      <p className="text-sm text-muted-foreground">Monthly totals are unavailable. Refresh to try again.</p> : <>
      <div className="grid gap-3 sm:grid-cols-[1.35fr_1fr]">
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-4"><p className="text-sm font-semibold">Collected this month</p>
          {monthly.totals.length ? monthly.totals.map(t => <p key={t.currency} className="mt-1 text-2xl font-bold tabular-nums">{money(t.grossCents, t.currency)} <span className="text-xs font-semibold text-muted-foreground">{t.currency.toUpperCase()}</span></p>) : <p className="mt-2 text-lg font-semibold">No recorded payments</p>}
          <p className="mt-1 text-xs text-muted-foreground">Gross charges before fees, refunds or disputes. Currencies stay separate.</p>
        </div>
        <div className="rounded-lg border p-4"><p className="text-sm font-semibold">Successful charges</p><p className="mt-1 text-2xl font-bold tabular-nums">{paymentCount}</p><p className="mt-1 text-xs text-muted-foreground">Counted on the original payment date.</p></div>
      </div>
      <section className="overflow-hidden rounded-lg border">
        <header className="border-b px-4 py-3"><h3 className="font-semibold">Latest payments this month</h3><p className="text-xs text-muted-foreground">Original charge amount and current status</p></header>
        {monthly.recent.length ? <ul className="divide-y">{monthly.recent.map(p => <li key={p.id} className="grid grid-cols-2 items-center gap-2 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1.5fr)_1fr_1fr_auto]">
          <span className="min-w-0 break-words font-medium">{p.name || p.email || "Unknown customer"}</span>
          <span className="text-muted-foreground">{paidDate.format(new Date(p.paidAt))}</span>
          <span className="text-xs text-muted-foreground">{paymentStatus[p.status] || p.status}</span>
          <span className="text-right font-semibold tabular-nums">{money(p.amountCents, p.currency)} <span className="text-[10px] text-muted-foreground">{p.currency.toUpperCase()}</span></span>
        </li>)}</ul> : <p className="px-4 py-5 text-sm text-muted-foreground">No Whop plan payments recorded this month.</p>}
      </section>
      <p className="text-xs text-muted-foreground">Billing v2 plan sales only. Excludes bank payouts, legacy Whop, merchant and off-Whop payments. Refunds and disputes appear as statuses when recorded; no monthly refund amount is shown.</p>
    </>}
  </CardContent></Card>;
}
