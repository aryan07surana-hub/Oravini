import { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import { SURVEY_NAME, tierLabel, dayKey, groupByDay, countInRange, weekDays, monthCells, addDays, addMonthKey, monthOf, parseAnswers, answerRows, display } from "@/lib/surveyCalendar";

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const pretty = (k: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, { timeZone: "UTC", ...opts }).format(new Date(`${k}T12:00:00Z`));
const prettyKey = (k: string) => k.replace(/([A-Z])/g, " $1").replace(/[_-]+/g, " ").replace(/^./, c => c.toUpperCase());
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Week/Month view of the latest saved Onboarding survey response per user, with drill-down to the answers. */
export default function SurveyCalendar({ surveys }: { surveys: any[] }) {
  const today = dayKey(new Date(), tz)!;
  const [mode, setMode] = useState<"week" | "month">("month");
  const [anchor, setAnchor] = useState(today);
  const [day, setDay] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const g = useMemo(() => groupByDay(surveys, tz), [surveys]);
  const keys = mode === "week" ? weekDays(anchor) : monthCells(anchor).filter(Boolean) as string[];
  const periodCount = countInRange(g, keys);
  const move = (n: number) => { setAnchor(mode === "week" ? addDays(anchor, 7 * n) : addMonthKey(anchor, n)); setDay(null); setUserId(null); };
  const label = mode === "week" ? `${pretty(keys[0], { month: "short", day: "numeric" })} – ${pretty(keys[6], { month: "short", day: "numeric", year: "numeric" })}` : pretty(anchor, { month: "long", year: "numeric" });
  const dayRows = day ? g.byDay[day] ?? [] : [];
  const picked = dayRows.find(r => r.user_id === userId) ?? null;
  const cells = mode === "week" ? keys : monthCells(anchor);

  return (
    <Card className="border border-zinc-800 bg-zinc-900/50" data-testid="survey-calendar">
      <CardContent className="p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-white"><CalendarDays aria-hidden="true" className="h-4 w-4 text-[#2e78ef]" />Response calendar</h2>
            <p className="mt-1 max-w-2xl text-sm text-zinc-400">When each person last saved their {SURVEY_NAME} response, in {tz}. Each user has one row and a repeat save replaces the date, so this is the latest saved response, not a full history and not signup dates.</p>
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Calendar controls">
            {(["week", "month"] as const).map(m => <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setDay(null); setUserId(null); }} className={`h-9 rounded-md border px-3 text-xs font-medium capitalize ${mode === m ? "border-[#2e78ef] bg-[#2e78ef] text-black" : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"}`}>{m}</button>)}
            <button type="button" aria-label={`Previous ${mode}`} onClick={() => move(-1)} className="grid h-9 w-9 place-items-center rounded-md border border-zinc-700 text-zinc-300 hover:bg-zinc-800"><ChevronLeft className="h-4 w-4" /></button>
            <span className="min-w-[10rem] text-center text-sm font-semibold text-white" data-testid="survey-cal-label">{label}</span>
            <button type="button" aria-label={`Next ${mode}`} onClick={() => move(1)} className="grid h-9 w-9 place-items-center rounded-md border border-zinc-700 text-zinc-300 hover:bg-zinc-800"><ChevronRight className="h-4 w-4" /></button>
            <button type="button" onClick={() => { setAnchor(today); setDay(null); setUserId(null); }} className="h-9 rounded-md border border-zinc-700 px-2 text-xs text-zinc-300 hover:bg-zinc-800">Today</button>
          </div>
        </div>

        <p className="text-sm text-zinc-300" data-testid="survey-cal-count"><strong className="text-white">{periodCount}</strong> response{periodCount === 1 ? "" : "s"} saved this {mode}</p>
        {g.undated > 0 && <p className="text-xs text-zinc-500" data-testid="survey-cal-undated">{g.undated} response{g.undated === 1 ? " has" : "s have"} no saved date and cannot be placed on the calendar.</p>}

        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-zinc-500">{DOW.map(d => <span key={d}>{d}</span>)}</div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((k, i) => {
            if (!k) return <span key={`pad-${i}`} aria-hidden="true" />;
            const n = g.byDay[k]?.length ?? 0;
            return <button key={k} type="button" onClick={() => { setDay(k); setUserId(null); }} aria-pressed={day === k} data-testid={`survey-day-${k}`}
              aria-label={`${pretty(k, { weekday: "long", month: "long", day: "numeric" })}: ${n} response${n === 1 ? "" : "s"}`}
              className={`flex ${mode === "week" ? "h-24" : "h-16"} flex-col items-start justify-between rounded-lg border p-2 text-left ${day === k ? "border-[#2e78ef] bg-[#2e78ef]/10" : "border-zinc-800 hover:bg-zinc-800/60"} ${k === today ? "ring-1 ring-zinc-500" : ""}`}>
              <span className="text-xs text-zinc-400">{Number(k.slice(8))}</span>
              <span className={`text-sm font-semibold tabular-nums ${n ? "text-white" : "text-zinc-600"}`}>{n}</span>
            </button>;
          })}
        </div>

        {day && <div className="rounded-xl border border-zinc-800 p-4" data-testid="survey-day-panel">
          <h3 className="text-sm font-semibold text-white">{pretty(day, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · {dayRows.length} response{dayRows.length === 1 ? "" : "s"}</h3>
          {!dayRows.length ? <p className="mt-2 text-sm text-zinc-500">No responses saved this day.</p> : <ul className="mt-2 divide-y divide-zinc-800">
            {dayRows.map(r => <li key={r.user_id}><button type="button" aria-expanded={userId === r.user_id} onClick={() => setUserId(userId === r.user_id ? null : r.user_id)} className="flex w-full flex-wrap items-center justify-between gap-2 py-2 text-left text-sm hover:bg-zinc-800/40" data-testid={`survey-person-${r.user_id}`}>
              <span><span className="font-medium text-white">{r.user_name || "Unnamed"}</span> <span className="text-zinc-500">{r.user_email}</span></span>
              <span className="text-xs text-zinc-400">{tierLabel(r.user_plan)}</span>
            </button></li>)}
          </ul>}
          {picked && <Answers s={picked} />}
        </div>}
      </CardContent>
    </Card>
  );
}

function Answers({ s }: { s: any }) {
  const { entries, unparsed } = parseAnswers(s.answers);
  const rows = answerRows(s);
  return <div className="mt-3 space-y-3 rounded-lg bg-white/[0.03] p-3" data-testid="survey-answers">
    <p className="text-xs text-zinc-400">{SURVEY_NAME} · {tierLabel(s.user_plan)} · {s.user_email || "no email"} · {s.user_phone || "no phone"} · latest saved {s.completed_at ? new Date(s.completed_at).toLocaleString() : "(date unknown)"}</p>
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">{rows.map(r => <div key={r.label}><dt className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{r.label}</dt><dd className="break-words text-sm text-zinc-200">{r.value || <span className="italic text-zinc-600">Not answered</span>}</dd></div>)}</dl>
    {(entries.length > 0 || unparsed) && <div><p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Other stored answers ({unparsed ? 1 : entries.length})</p>
      {unparsed ? <p className="break-words text-sm text-zinc-200">{unparsed} <span className="text-xs text-zinc-500">(older save, could not be read as structured answers)</span></p>
        : <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">{entries.map(([k, v]) => <div key={k}><dt className="text-[10px] text-zinc-500">{prettyKey(k)}</dt><dd className="break-words text-sm text-zinc-200">{display(v) || <span className="italic text-zinc-600">Not answered</span>}</dd></div>)}</dl>}
    </div>}
    {!entries.length && !unparsed && <p className="text-xs italic text-zinc-600">No extra answers stored for this response.</p>}
  </div>;
}
