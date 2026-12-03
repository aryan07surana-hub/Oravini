import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

const GOLD = "#2e78ef";

const SEGMENTS: { id: string; label: string; color: string }[] = [
  { id: "hot", label: "Hot, not bought", color: "#f87171" },
  { id: "warm", label: "Warm", color: "#fbbf24" },
  { id: "watched", label: "Watched", color: "#34d399" },
  { id: "bought", label: "Bought", color: GOLD },
  { id: "no_show", label: "No-show", color: "#71717a" },
];

function fmtTime(sec: number) {
  if (!sec) return "0m";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : m ? `${m}m` : `${sec}s`;
}

export default function WebinarLeadIntel() {
  const qc = useQueryClient();
  const [seg, setSeg] = useState("hot");
  const { data, isLoading, isError } = useQuery<any>({ queryKey: ["/api/webinar-leads"] });
  const boughtMut = useMutation({
    mutationFn: (contactId: string) => apiRequest("POST", `/api/webinar-leads/${contactId}/mark-bought`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/webinar-leads"] });
      qc.invalidateQueries({ queryKey: ["/api/webinar-contacts"] });
    },
  });
  const leads: any[] = (data?.leads ?? []).filter((l: any) => l.segment === seg);
  const s = data?.summary ?? {};
  const counts: Record<string, number> = { hot: s.hot, warm: s.warm, watched: s.watched, bought: s.bought, no_show: s.noShow };

  return (
    <div className="rounded-xl p-4 space-y-4" style={{ background: "rgba(39,39,42,0.45)", border: `1px solid ${GOLD}22` }} data-testid="webinar-lead-intel">
      <div>
        <p className="text-sm font-bold text-white">Webinar leads, synced to your CRM</p>
        <p className="text-xs text-zinc-400">
          Every registrant with how long they watched, whether they clicked the offer, and whether they bought. Hot leads are tagged in the CRM, buyers move to Won.
        </p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        {SEGMENTS.map((x) => (
          <button
            key={x.id}
            onClick={() => setSeg(x.id)}
            className="text-left p-3 rounded-lg"
            style={{ background: seg === x.id ? `${x.color}18` : "rgba(24,24,27,0.8)", border: `1px solid ${seg === x.id ? x.color + "66" : "#27272a"}` }}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: x.color }}>{x.label}</p>
            <p className="text-2xl font-black text-white">{counts[x.id] ?? 0}</p>
          </button>
        ))}
      </div>
      {isLoading ? (
        <p className="text-xs text-zinc-500">Loading...</p>
      ) : isError ? (
        <p className="text-xs text-red-400">Could not load webinar leads.</p>
      ) : leads.length === 0 ? (
        <p className="text-xs text-zinc-500">No one in this group yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg" style={{ border: "1px solid #27272a" }}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-zinc-500" style={{ background: "rgba(12,12,16,0.98)" }}>
                <th className="px-3 py-2">Person</th>
                <th className="px-3 py-2">Webinar</th>
                <th className="px-3 py-2">Watched</th>
                <th className="px-3 py-2">Offer clicks</th>
                <th className="px-3 py-2">CRM stage</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {leads.map((l: any) => (
                <tr key={l.registrationId}>
                  <td className="px-3 py-2"><p className="text-white font-medium">{l.name}</p><p className="text-[11px] text-zinc-500">{l.email}</p></td>
                  <td className="px-3 py-2 text-xs text-zinc-400">{l.webinarTitle}</td>
                  <td className="px-3 py-2 text-xs text-zinc-200">{fmtTime(l.watchSeconds)} <span className="text-zinc-500">({l.watchPct}%)</span></td>
                  <td className="px-3 py-2 text-xs text-zinc-300">{l.ctaClicks}</td>
                  <td className="px-3 py-2 text-xs text-zinc-300">{l.bought ? "Customer" : l.stage || "Not in pipeline"}</td>
                  <td className="px-3 py-2 text-right">
                    {!l.bought && l.contactId && (
                      <button
                        className="text-[11px] font-semibold px-2 py-1 rounded"
                        style={{ background: `${GOLD}22`, color: GOLD }}
                        disabled={boughtMut.isPending}
                        onClick={() => boughtMut.mutate(l.contactId)}
                      >
                        Mark bought
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
