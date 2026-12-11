import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { ChevronLeft, ChevronRight, CalendarDays, Crown, Mail, Phone } from "lucide-react";
import { format, addMonths, startOfMonth, getDay, getDaysInMonth } from "date-fns";

import { REPORTING_TZ, reportingZoneLabel } from "@/lib/reportingTimezone";

const tz = REPORTING_TZ.zone;

interface Lead {
  id: string; name: string; email: string; phone?: string | null; plan: string; surveyCompleted: boolean;
  field?: string | null; descriptor?: string | null; followers?: string | null; revenue?: string | null;
  goal?: string | null; eliteInterest?: string | null; createdAt: string;
}
interface CalData { month: string; tz: string; total: number; days: Record<string, { signups: number; surveys: number; hot: number; leads: Lead[] }> }

/** Month calendar showing how many leads signed up each day. Click a day to see who they were. */
export default function LeadCalendar() {
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState<string | null>(format(new Date(), "yyyy-MM-dd"));
  const month = format(cursor, "yyyy-MM");
  const { data, isLoading, isError } = useQuery<CalData>({
    queryKey: [`/api/admin/lead-calendar?month=${month}&tz=${encodeURIComponent(tz)}`],
  });

  const days = data?.days ?? {};
  const today = format(new Date(), "yyyy-MM-dd");
  const effectiveSelected = selected?.startsWith(`${month}-`) ? selected : `${month}-01`;
  const moveMonth = (offset: number) => {
    const next = addMonths(cursor, offset);
    setCursor(next);
    setSelected(format(next, "yyyy-MM") === today.slice(0, 7) ? today : format(next, "yyyy-MM-dd"));
  };
  const lead = getDay(cursor); // 0 = Sunday
  const count = getDaysInMonth(cursor);
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const sel = days[effectiveSelected];
  const surveyed = Object.values(days).reduce((n, d) => n + d.surveys, 0);
  const completion = data?.total ? `${Math.round((surveyed / data.total) * 100)}%` : "Not applicable";

  return (
    <Card className="border border-card-border" data-testid="lead-calendar">
      <CardContent className="p-5">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-semibold"><CalendarDays aria-hidden="true" className="h-4 w-4 text-primary" />Signup calendar</h2>
            <p className="mt-1 text-sm text-muted-foreground">See how many new client accounts joined each day. Days are in {reportingZoneLabel()}.</p>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => moveMonth(-1)} className="grid h-10 w-10 place-items-center rounded-md border text-muted-foreground hover:bg-muted" aria-label="Previous month"><ChevronLeft className="w-4 h-4" /></button>
            <span className="text-center text-sm font-semibold text-foreground">{format(cursor, "MMMM yyyy")}</span>
            <button onClick={() => moveMonth(1)} className="grid h-10 w-10 place-items-center rounded-md border text-muted-foreground hover:bg-muted" aria-label="Next month"><ChevronRight className="w-4 h-4" /></button>
            <button onClick={() => { const t = new Date(); setCursor(startOfMonth(t)); setSelected(format(t, "yyyy-MM-dd")); }} className="ml-1 h-10 rounded-md border px-2 text-xs text-foreground hover:bg-muted">Today</button>
          </div>
        </div>

        {isError ? <p role="alert" className="py-4 text-sm text-muted-foreground">Could not load signups for this month. Refresh to try again.</p> : !data || isLoading ?
          <p role="status" className="py-4 text-sm text-muted-foreground">Loading signups…</p> : <>
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Summary label="New signups" value={String(data.total)} note="Client accounts" primary />
          <Summary label="Completed onboarding" value={String(surveyed)} note="From this signup group" />
          <Summary label="Completion rate" value={completion} note="From this signup group" />
        </div>
        <div className="grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-5">
          <div>
            <div className="grid grid-cols-7 gap-1 mb-1">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => (
                <p key={d} className="text-[10px] uppercase tracking-wider text-muted-foreground text-center">{d}</p>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((day, i) => {
                if (!day) return <div key={`b${i}`} />;
                const key = `${month}-${String(day).padStart(2, "0")}`;
                const d = days[key];
                const n = d?.signups ?? 0;
                const isSel = effectiveSelected === key;
                const isToday = key === today;
                const future = key > today;
                return (
                  <button
                    key={key}
                    onClick={() => setSelected(key)}
                    data-testid={`cal-day-${key}`}
                    type="button" aria-pressed={isSel} aria-current={isToday ? "date" : undefined}
                    aria-label={`${format(new Date(`${key}T12:00:00`), "MMMM d, yyyy")}: ${future ? "future date" : `${n} ${n === 1 ? "signup" : "signups"}`}`}
                    className={`flex min-h-12 min-w-0 flex-col justify-between rounded-md border p-1 text-left transition-colors sm:min-h-14 sm:p-2 ${isSel ? "border-primary bg-primary/15" : n ? "border-transparent bg-primary/10 hover:border-primary/50" : future ? "border-transparent hover:bg-muted/50" : "border-transparent bg-muted/65 hover:border-border"}`}
                  >
                    <span className="text-[11px] leading-none text-muted-foreground">{day}</span>
                    {!future && <span className="flex w-full flex-wrap items-center gap-0.5 text-sm font-bold leading-none tabular-nums sm:text-base">
                      {n}
                      {d?.hot ? <Crown aria-label="Tier 5 interest" className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-300" /> : null}
                    </span>}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">Number = new client accounts that day. Future days have no count. Crown = self-reported Tier 5 interest (not HOT).</p>
          </div>

          <div className="rounded-xl border border-border p-3 max-h-[420px] overflow-y-auto">
            <div className="mb-3 border-b pb-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Selected day</p>
              <p className="mt-1 text-base font-semibold">{format(new Date(`${effectiveSelected}T12:00:00`), "EEEE, MMM d")}</p>
              {effectiveSelected <= today && <p className="mt-1 text-sm text-muted-foreground">{sel?.signups ?? 0} signups · {sel?.surveys ?? 0} completed onboarding</p>}
            </div>
            {!sel ? (
              <p className="text-sm text-muted-foreground">{effectiveSelected > today ? "This date is in the future." : "No signups on this day."}</p>
            ) : (
              <div className="space-y-2">
                {sel.leads.map(l => (
                  <div key={l.id} className="rounded-lg bg-muted/40 p-2.5" data-testid={`cal-lead-${l.id}`}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-foreground truncate">{l.name}</p>
                      <span className="text-[10px] px-1.5 rounded-full border border-border text-muted-foreground">{l.plan}</span>
                      {l.eliteInterest === "yes" && <span className="text-[10px] px-1.5 rounded-full bg-[#2e78ef] text-black font-bold">Tier 5 interest</span>}
                      {!l.surveyCompleted && <span className="text-[10px] text-amber-700 dark:text-amber-300">no survey yet</span>}
                    </div>
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1 truncate"><Mail className="w-3 h-3" />{l.email}</p>
                    {l.phone && <p className="text-[11px] text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3" />{l.phone}</p>}
                    {(l.field || l.followers || l.revenue || l.goal) && (
                      <p className="text-[11px] text-muted-foreground mt-1">
                        {[l.field, l.followers && `${l.followers} followers`, l.revenue && `earns ${l.revenue}`, l.goal && `goal: ${l.goal}`].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    <p className="text-[10px] text-muted-foreground mt-0.5">{format(new Date(l.createdAt), "h:mm a")}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">Timezone: {data.tz || tz}. Onboarding counts follow the signup group, not the completion date.</p>
        </>}
      </CardContent>
    </Card>
  );
}

function Summary({ label, value, note, primary = false }: { label: string; value: string; note: string; primary?: boolean }) {
  return <div className={`rounded-lg border p-3 sm:p-4 ${primary ? "border-primary/20 bg-primary/5" : ""}`}>
    <p className="text-xs font-semibold sm:text-sm">{label}</p><p className="mt-1 break-words text-xl font-bold tabular-nums sm:text-2xl">{value}</p><p className="mt-1 text-xs text-muted-foreground">{note}</p>
  </div>;
}
