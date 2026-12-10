import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { ChevronLeft, ChevronRight, CalendarDays, Crown, Mail, Phone } from "lucide-react";
import { format, addMonths, startOfMonth, getDay, getDaysInMonth } from "date-fns";

const BLUE = "#2e78ef";
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

interface Lead {
  id: string; name: string; email: string; phone?: string | null; plan: string; surveyCompleted: boolean;
  field?: string | null; descriptor?: string | null; followers?: string | null; revenue?: string | null;
  goal?: string | null; eliteInterest?: string | null; createdAt: string;
}
interface CalData { month: string; total: number; days: Record<string, { signups: number; surveys: number; hot: number; leads: Lead[] }> }

/** Month calendar showing how many leads signed up each day. Click a day to see who they were. */
export default function LeadCalendar() {
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState<string | null>(format(new Date(), "yyyy-MM-dd"));
  const month = format(cursor, "yyyy-MM");
  const { data, isLoading } = useQuery<CalData>({
    queryKey: [`/api/admin/lead-calendar?month=${month}&tz=${encodeURIComponent(tz)}`],
  });

  const days = data?.days ?? {};
  const max = useMemo(() => Math.max(1, ...Object.values(days).map(d => d.signups)), [days]);
  const lead = getDay(cursor); // 0 = Sunday
  const count = getDaysInMonth(cursor);
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const sel = selected ? days[selected] : undefined;
  const surveyed = Object.values(days).reduce((n, d) => n + d.surveys, 0);

  return (
    <Card className="border border-card-border" data-testid="lead-calendar">
      <CardContent className="p-5">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4" style={{ color: BLUE }} />
            <p className="text-sm font-semibold text-white">Daily Lead Signups</p>
            <span className="text-xs text-zinc-500">
              {data ? `${data.total} signed up · ${surveyed} finished the survey in ${format(cursor, "MMMM")}` : ""}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setCursor(addMonths(cursor, -1))} className="p-1.5 rounded-md hover:bg-white/10 text-zinc-400" aria-label="Previous month"><ChevronLeft className="w-4 h-4" /></button>
            <span className="text-sm font-semibold text-white w-32 text-center">{format(cursor, "MMMM yyyy")}</span>
            <button onClick={() => setCursor(addMonths(cursor, 1))} className="p-1.5 rounded-md hover:bg-white/10 text-zinc-400" aria-label="Next month"><ChevronRight className="w-4 h-4" /></button>
            <button onClick={() => { const t = new Date(); setCursor(startOfMonth(t)); setSelected(format(t, "yyyy-MM-dd")); }} className="ml-2 text-xs px-2 py-1 rounded-md border border-zinc-700 text-zinc-300 hover:bg-white/5">Today</button>
          </div>
        </div>

        <div className="grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-5">
          <div>
            <div className="grid grid-cols-7 gap-1 mb-1">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => (
                <p key={d} className="text-[10px] uppercase tracking-wider text-zinc-500 text-center">{d}</p>
              ))}
            </div>
            <div className={`grid grid-cols-7 gap-1 ${isLoading ? "opacity-50" : ""}`}>
              {cells.map((day, i) => {
                if (!day) return <div key={`b${i}`} />;
                const key = `${month}-${String(day).padStart(2, "0")}`;
                const d = days[key];
                const n = d?.signups ?? 0;
                const isSel = selected === key;
                const isToday = key === format(new Date(), "yyyy-MM-dd");
                return (
                  <button
                    key={key}
                    onClick={() => setSelected(key)}
                    data-testid={`cal-day-${key}`}
                    className="aspect-square rounded-lg p-1.5 text-left flex flex-col justify-between transition-all hover:ring-1 hover:ring-[#2e78ef]/60"
                    style={{
                      background: n ? `rgba(46,120,239,${0.12 + 0.55 * (n / max)})` : "rgba(255,255,255,0.03)",
                      outline: isSel ? `2px solid ${BLUE}` : isToday ? "1px dashed rgba(255,255,255,0.35)" : "none",
                    }}
                  >
                    <span className="text-[11px] text-zinc-400">{day}</span>
                    <span className={`text-lg font-bold leading-none ${n ? "text-white" : "text-zinc-700"}`}>
                      {n || "·"}
                      {d?.hot ? <Crown className="inline w-3 h-3 ml-1 text-amber-300" /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-zinc-600 mt-2">Number = leads who signed up that day. Crown = at least one asked about Tier 5.</p>
          </div>

          <div className="rounded-xl border border-zinc-800 p-3 max-h-[420px] overflow-y-auto">
            <p className="text-xs font-semibold text-zinc-300 mb-2">
              {selected ? format(new Date(`${selected}T12:00:00`), "EEEE, MMM d") : "Pick a day"}
              {sel ? ` — ${sel.signups} signup${sel.signups !== 1 ? "s" : ""}, ${sel.surveys} survey${sel.surveys !== 1 ? "s" : ""}` : ""}
            </p>
            {!sel ? (
              <p className="text-xs text-zinc-600 italic">No signups on this day.</p>
            ) : (
              <div className="space-y-2">
                {sel.leads.map(l => (
                  <div key={l.id} className="rounded-lg bg-white/[0.03] p-2.5" data-testid={`cal-lead-${l.id}`}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-white truncate">{l.name}</p>
                      <span className="text-[10px] px-1.5 rounded-full border border-zinc-700 text-zinc-400">{l.plan}</span>
                      {l.eliteInterest === "yes" && <span className="text-[10px] px-1.5 rounded-full bg-[#2e78ef] text-black font-bold">Hot</span>}
                      {!l.surveyCompleted && <span className="text-[10px] text-amber-400">no survey yet</span>}
                    </div>
                    <p className="text-[11px] text-zinc-500 flex items-center gap-1 truncate"><Mail className="w-3 h-3" />{l.email}</p>
                    {l.phone && <p className="text-[11px] text-zinc-500 flex items-center gap-1"><Phone className="w-3 h-3" />{l.phone}</p>}
                    {(l.field || l.followers || l.revenue || l.goal) && (
                      <p className="text-[11px] text-zinc-400 mt-1">
                        {[l.field, l.followers && `${l.followers} followers`, l.revenue && `earns ${l.revenue}`, l.goal && `goal: ${l.goal}`].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    <p className="text-[10px] text-zinc-600 mt-0.5">{format(new Date(l.createdAt), "h:mm a")}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
