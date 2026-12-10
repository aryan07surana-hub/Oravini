import { useMemo, useState } from "react";
import AdminLayout from "@/components/layout/AdminLayout";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Search, Flame, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { scoreLead, HEAT_COLUMNS, TEMP_STYLE, heatColor, type Temp } from "@/lib/leadHeat";

const FILTERS: (Temp | "all")[] = ["all", "hot", "warm", "cold"];

/** One row per lead, one coloured cell per onboarding answer, and a Hot / Warm / Cold verdict. */
export default function AdminLeadHeatmap() {
  const { data: surveys = [], isLoading } = useQuery<any[]>({ queryKey: ["/api/admin/onboarding-surveys"] });
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Temp | "all">("all");

  const rows = useMemo(
    () => surveys.map(s => ({ s, h: scoreLead(s) })).sort((a, b) => b.h.score - a.h.score),
    [surveys],
  );
  const counts = useMemo(() => {
    const c = { hot: 0, warm: 0, cold: 0 };
    rows.forEach(r => { if (r.h.temp in c) (c as any)[r.h.temp]++; });
    return c;
  }, [rows]);
  const shown = rows.filter(({ s, h }) =>
    (filter === "all" || h.temp === filter) &&
    (!q || [s.user_name, s.user_email, s.user_phone].some((v: string) => v?.toLowerCase().includes(q.toLowerCase()))));

  const exportCsv = () => {
    const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["Name", "Email", "Phone", "Temperature", "Score", ...HEAT_COLUMNS.map(c => c.label)];
    const lines = shown.map(({ s, h }) => [s.user_name, s.user_email, s.user_phone, h.temp, h.score, ...h.cells.map(c => c.text)].map(esc).join(","));
    const url = URL.createObjectURL(new Blob([[head.map(esc).join(","), ...lines].join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `lead-heatmap-${format(new Date(), "yyyy-MM-dd")}.csv`; a.click();
  };

  return (
    <AdminLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-3xl font-bold text-white flex items-center gap-2"><Flame className="w-7 h-7 text-orange-400" /> Lead Heat Map</h1>
            <p className="text-zinc-400 mt-1">Every lead's onboarding answers, colour-coded. Redder = more likely to buy.</p>
          </div>
          <Button variant="outline" size="sm" onClick={exportCsv} className="border-zinc-700"><Download className="w-4 h-4 mr-2" />Export CSV</Button>
        </div>

        <div className="grid grid-cols-3 gap-3 max-w-2xl">
          {(["hot", "warm", "cold"] as const).map(t => (
            <button key={t} onClick={() => setFilter(filter === t ? "all" : t)} className="rounded-xl p-4 text-left border transition"
              style={{ background: TEMP_STYLE[t].bg, borderColor: filter === t ? TEMP_STYLE[t].color : "transparent" }} data-testid={`heat-count-${t}`}>
              <p className="text-3xl font-black" style={{ color: TEMP_STYLE[t].color }}>{counts[t]}</p>
              <p className="text-xs text-zinc-300 mt-1">{TEMP_STYLE[t].label} leads</p>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative min-w-[240px] flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, email, phone…" className="pl-10 bg-zinc-900 border-zinc-700" />
          </div>
          <div className="flex gap-1 bg-zinc-900 border border-zinc-700 rounded-lg p-1">
            {FILTERS.map(f => (
              <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1 rounded-md text-xs font-medium capitalize ${filter === f ? "bg-[#2e78ef] text-black" : "text-zinc-400 hover:text-white"}`}>{f}</button>
            ))}
          </div>
          <span className="text-xs text-zinc-500 ml-auto">{shown.length} of {rows.length}</span>
        </div>

        <Card className="border border-card-border"><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <p className="p-8 text-sm text-zinc-500">Loading…</p> : !shown.length ? <p className="p-8 text-sm text-zinc-500">No leads match.</p> : (
            <table className="w-full text-xs border-separate border-spacing-1 min-w-[1100px]">
              <thead>
                <tr className="text-zinc-500 text-left">
                  <th className="px-2 py-1 font-semibold sticky left-0 bg-background z-10">Lead</th>
                  <th className="px-2 py-1 font-semibold">Verdict</th>
                  {HEAT_COLUMNS.map(c => <th key={c.key} className="px-2 py-1 font-semibold">{c.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {shown.map(({ s, h }) => {
                  const st = TEMP_STYLE[h.temp];
                  return (
                    <tr key={s.user_id} data-testid={`heat-row-${s.user_id}`}>
                      <td className="px-2 py-1.5 sticky left-0 bg-background z-10 min-w-[200px]">
                        <p className="text-sm font-semibold text-white truncate max-w-[200px]">{s.user_name ?? "Unknown"}</p>
                        <p className="text-[11px] text-zinc-500 truncate max-w-[200px]">{s.user_email}</p>
                        <p className="text-[11px] text-zinc-600">{s.user_phone || "no phone"}{s.user_created_at ? ` · joined ${format(new Date(s.user_created_at), "MMM d")}` : ""}</p>
                      </td>
                      <td className="px-2 py-1.5">
                        <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full font-bold" style={{ background: st.bg, color: st.color }}>
                          {st.label} · {h.score}
                        </span>
                      </td>
                      {h.cells.map(c => (
                        <td key={c.key} title={`${c.label}: ${c.text || "not answered"}`} className="px-2 py-1.5 rounded-md align-middle max-w-[150px]"
                          style={{ background: heatColor(c.heat) }}>
                          <span className={`block truncate ${c.text ? "text-zinc-100" : "text-zinc-600"}`}>{c.text || "—"}</span>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent></Card>

        <p className="text-[11px] text-zinc-600 max-w-3xl">
          Score = weighted average of answered questions (Tier 5 interest counts most, then revenue, followers, goal). Hot = score 60+ or said "Yes" to Tier 5; Warm = 35–59; Cold = under 35. Hover a cell for the full answer.
        </p>
      </div>
    </AdminLayout>
  );
}
