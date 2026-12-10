import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { UserPlus, DollarSign, TrendingUp, TrendingDown, Users, ClipboardCheck, Wallet, AlertTriangle } from "lucide-react";
import { format } from "date-fns";
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

const BLUE = "#2e78ef";
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase(), maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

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
        <p className="text-2xl font-bold text-white leading-none">{value}</p>
        <p className="text-xs text-zinc-400 mt-1.5">{label}</p>
        {sub && <p className="text-[11px] text-zinc-600 mt-0.5">{sub}</p>}
      </CardContent>
    </Card>
  );
}

const tip = { background: "#18181b", border: "1px solid #3f3f46", borderRadius: 8, fontSize: 11 };

/** Signups + Whop money dashboard shown at the top of Elite Members. */
export default function GrowthDashboard() {
  const { data, isLoading } = useQuery<any>({ queryKey: [`/api/admin/growth-summary?tz=${encodeURIComponent(tz)}`], refetchInterval: 60000 });
  if (isLoading || !data) return <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">{Array(8).fill(0).map((_, i) => <Skeleton key={i} className="h-28" />)}</div>;

  const { signups, survey, revenue: rev, plans } = data;
  const delta = signups.prev30 > 0 ? Math.round(((signups.last30 - signups.prev30) / signups.prev30) * 100) : null;
  const surveyPct = survey.total ? Math.round((survey.done / survey.total) * 100) : 0;
  const trend = signups.trend.map((t: any) => ({ ...t, label: format(new Date(`${t.day}T12:00:00`), "MMM d") }));
  const daily = rev.connected ? rev.daily.map((t: any) => ({ label: format(new Date(`${t.day}T12:00:00`), "MMM d"), usd: t.cents / 100 })) : [];

  return (
    <section className="mb-10 space-y-4" data-testid="growth-dashboard">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat icon={UserPlus} label="New signups today" value={String(signups.today)} sub={`${signups.last7} in the last 7 days`} />
        <Stat icon={Users} label="Signups (30 days)" value={String(signups.last30)} sub={`${signups.total} total members`} delta={delta} color="#10b981" />
        <Stat icon={ClipboardCheck} label="Survey completion" value={`${surveyPct}%`} sub={`${survey.done} of ${survey.total} finished`} color="#a855f7" />
        <Stat icon={DollarSign} label="Whop revenue (all time)" value={rev.connected ? money(rev.grossCents, rev.currency) : "—"} sub={rev.connected ? `${rev.payments} payments · ${rev.customers} customers` : "Billing not set up yet"} color="#f59e0b" />
        <Stat icon={Wallet} label="Revenue today" value={rev.connected ? money(rev.todayCents, rev.currency) : "—"} color="#f59e0b" />
        <Stat icon={Wallet} label="Revenue (7 days)" value={rev.connected ? money(rev.last7Cents, rev.currency) : "—"} color="#f59e0b" />
        <Stat icon={Wallet} label="Revenue (30 days)" value={rev.connected ? money(rev.last30Cents, rev.currency) : "—"} sub={rev.connected ? `${money(rev.monthCents, rev.currency)} this month` : undefined} color="#f59e0b" />
        <Stat icon={AlertTriangle} label="Refunded / disputed" value={rev.connected ? money(rev.refundedCents, rev.currency) : "—"} sub={rev.connected && rev.needsReview ? `${rev.needsReview} payment(s) need review` : undefined} color="#ef4444" />
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        <Card className="border border-card-border"><CardContent className="p-4">
          <p className="text-sm font-semibold text-white mb-3">Signups — last 30 days</p>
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
          <p className="text-sm font-semibold text-white mb-3">Whop revenue — last 30 days</p>
          {rev.connected ? (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={daily} margin={{ left: -14, right: 4, top: 4 }}>
                <CartesianGrid stroke="#27272a" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#71717a" }} tickLine={false} axisLine={false} interval={4} />
                <YAxis tick={{ fontSize: 10, fill: "#71717a" }} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v}`} />
                <Tooltip contentStyle={tip} formatter={(v: any) => [`$${Number(v).toFixed(2)}`, "Revenue"]} />
                <Bar dataKey="usd" fill="#f59e0b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="text-xs text-zinc-500 py-12 text-center">Whop billing tables aren't set up yet, so no payments are recorded.</p>}
        </CardContent></Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        <Card className="border border-card-border"><CardContent className="p-4">
          <p className="text-sm font-semibold text-white mb-3">Members by plan</p>
          <div className="space-y-2">
            {plans.map((p: any) => {
              const pct = signups.total ? Math.round((p.count / signups.total) * 100) : 0;
              const paid = rev.connected ? rev.byPlan.find((b: any) => b.plan === p.plan) : null;
              return (
                <div key={p.plan} className="flex items-center gap-3">
                  <span className="text-xs text-zinc-300 w-16">{PLAN_LABEL[p.plan] ?? p.plan}</span>
                  <div className="flex-1 h-2 rounded-full bg-zinc-800 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: BLUE }} /></div>
                  <span className="text-xs text-zinc-500 w-24 text-right">{p.count} ({pct}%){paid ? ` · ${money(paid.cents, rev.currency)}` : ""}</span>
                </div>
              );
            })}
          </div>
        </CardContent></Card>

        <Card className="border border-card-border"><CardContent className="p-4">
          <p className="text-sm font-semibold text-white mb-3">Latest Whop payments</p>
          {rev.connected && rev.recent.length ? (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {rev.recent.map((p: any) => (
                <div key={p.id} className="flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-zinc-200 truncate">{p.name || p.email || "Unknown"}</p>
                    <p className="text-zinc-600">{PLAN_LABEL[p.plan] ?? p.plan}{p.termMonths ? ` · ${p.termMonths} mo` : ""} · {format(new Date(p.paidAt), "MMM d, h:mm a")}{p.status !== "fulfilled" ? ` · ${p.status.replace("_", " ")}` : ""}</p>
                  </div>
                  <span className="font-semibold text-amber-400 shrink-0">{money(p.amountCents, p.currency)}</span>
                </div>
              ))}
            </div>
          ) : <p className="text-xs text-zinc-500 py-8 text-center">No payments yet.</p>}
        </CardContent></Card>
      </div>
    </section>
  );
}
