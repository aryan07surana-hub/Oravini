import { useMemo, useState } from "react";
import AdminLayout from "@/components/layout/AdminLayout";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Search, Users, ChevronRight } from "lucide-react";
import { format } from "date-fns";
import LeadCalendar from "@/components/admin/LeadCalendar";
import { scoreLead, TEMP_STYLE, HOT_RULE_TEXT, type Temp } from "@/lib/leadHeat";

const PLANS = ["all", "free", "starter", "growth", "pro", "elite"];

/** Every account on the platform, any plan, with signup date, phone and lead temperature. */
export default function AdminAllClients() {
  const { data: clients = [], isLoading } = useQuery<any[]>({ queryKey: ["/api/admin/all-clients"] });
  const [q, setQ] = useState("");
  const [plan, setPlan] = useState("all");
  const [temp, setTemp] = useState<Temp | "all">("all");

  const rows = useMemo(() => clients.map(c => ({ c, h: scoreLead(c) })), [clients]);
  const shown = rows.filter(({ c, h }) =>
    (plan === "all" || c.user_plan === plan) && (temp === "all" || h.temp === temp) &&
    (!q || [c.user_name, c.user_email, c.user_phone].some((v: string) => v?.toLowerCase().includes(q.toLowerCase()))));
  const paid = clients.filter(c => c.user_plan && c.user_plan !== "free").length;

  return (
    <AdminLayout>
      <div className="p-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-2"><Users className="w-7 h-7 text-[#2e78ef]" /> All Clients</h1>
          <p className="text-zinc-400 mt-1">
            <span className="text-[#2e78ef] font-semibold">{clients.length}</span> accounts · {paid} on a paid plan · {clients.filter(c => c.survey_completed).length} finished onboarding
          </p>
          <p className="text-xs text-zinc-500 mt-1">{HOT_RULE_TEXT}</p>
        </div>

        <LeadCalendar />

        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative min-w-[240px] flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, email, phone…" className="pl-10 bg-zinc-900 border-zinc-700" data-testid="input-all-clients-search" />
          </div>
          <select value={plan} onChange={e => setPlan(e.target.value)} className="h-10 px-3 text-sm bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-300 capitalize">
            {PLANS.map(p => <option key={p} value={p}>{p === "all" ? "All plans" : p}</option>)}
          </select>
          <select value={temp} onChange={e => setTemp(e.target.value as any)} className="h-10 px-3 text-sm bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-300">
            <option value="all">All temperatures</option><option value="hot">Hot</option><option value="warm">Warm</option><option value="cold">Cold</option><option value="none">No survey</option>
          </select>
          <span className="text-xs text-zinc-500 ml-auto">{shown.length} of {clients.length}</span>
        </div>

        <Card className="border border-card-border"><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <p className="p-8 text-sm text-zinc-500">Loading…</p> : !shown.length ? <p className="p-8 text-sm text-zinc-500">No clients match.</p> : (
            <table className="w-full text-sm min-w-[900px]">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-zinc-500 border-b border-zinc-800">
                  <th className="p-3">Client</th><th className="p-3">Phone</th><th className="p-3">Plan</th><th className="p-3">Niche / followers</th><th className="p-3">Signed up</th><th className="p-3">Lead</th><th />
                </tr>
              </thead>
              <tbody>
                {shown.map(({ c, h }) => {
                  const st = TEMP_STYLE[h.temp];
                  return (
                    <tr key={c.user_id} className="border-b border-zinc-900 hover:bg-white/[0.02]" data-testid={`client-row-${c.user_id}`}>
                      <td className="p-3"><p className="font-semibold text-white">{c.user_name}</p><p className="text-xs text-zinc-500">{c.user_email}</p></td>
                      <td className="p-3 text-zinc-300">{c.user_phone || <span className="text-zinc-600">—</span>}</td>
                      <td className="p-3"><span className="text-[11px] px-2 py-0.5 rounded-full border border-zinc-700 text-zinc-300 capitalize">{c.user_plan}</span></td>
                      <td className="p-3 text-xs text-zinc-400">{[c.field, c.follower_count && `${c.follower_count} followers`].filter(Boolean).join(" · ") || <span className="text-zinc-600">no survey</span>}</td>
                      <td className="p-3 text-xs text-zinc-400">{c.user_created_at ? format(new Date(c.user_created_at), "MMM d, yyyy") : "—"}</td>
                      <td className="p-3"><span className="text-[11px] px-2 py-0.5 rounded-full font-bold" style={{ background: st.bg, color: st.color }}>{st.label}{h.temp !== "none" ? ` · ${h.score}` : ""}</span></td>
                      <td className="p-3"><Link href={`/admin/clients/${c.user_id}`} className="text-zinc-500 hover:text-white"><ChevronRight className="w-4 h-4" /></Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent></Card>
      </div>
    </AdminLayout>
  );
}
