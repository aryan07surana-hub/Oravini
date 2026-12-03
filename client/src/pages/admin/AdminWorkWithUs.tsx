import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import AdminLayout from "@/components/layout/AdminLayout";
import { Input } from "@/components/ui/input";
import { apiRequest, queryClient } from "@/lib/queryClient";

const STATUSES: [string, string][] = [["new", "New"], ["contacted", "Contacted"], ["call_booked", "Call booked"], ["won", "Won"], ["lost", "Lost"]];
const SOURCE_LABEL: Record<string, string> = { direct: "Direct link", audit_teaser: "Audit result", audit_report: "Full audit report", onboarding: "Onboarding", select_plan: "Plan page", dashboard: "Dashboard", pricing: "Pricing", other: "Other" };
type App = { id: string; name: string; email: string; phone: string; goal: string; stage: string; revenue: string; budget: string; timeline: string; tried: string; links: string; source: string; status: string; notes: string | null; createdAt: string };

export default function AdminWorkWithUs() {
  const [q, setQ] = useState(""); const [status, setStatus] = useState(""); const [open, setOpen] = useState<string | null>(null);
  const key = `/api/admin/work-with-us?q=${encodeURIComponent(q)}&status=${status}`;
  const { data, isLoading } = useQuery<{ total: number; counts: Record<string, number>; applications: App[] }>({ queryKey: [key] });
  const save = useMutation({
    mutationFn: (v: { id: string; status: string }) => apiRequest("PATCH", `/api/admin/work-with-us/${v.id}`, { status: v.status }),
    onSuccess: () => queryClient.invalidateQueries({ predicate: (qq) => String(qq.queryKey[0]).startsWith("/api/admin/work-with-us") }),
  });
  return (
    <AdminLayout>
      <div className="p-6 space-y-4" data-testid="admin-wwu">
        <div><h1 className="text-2xl font-bold">Work with us applications</h1>
          <p className="text-sm text-muted-foreground">People who applied to work with the team, from the audit, onboarding, dashboard and pricing.</p></div>
        <div className="flex flex-wrap gap-2 items-center">
          <Input placeholder="Search name, email or phone" value={q} onChange={e => setQ(e.target.value)} className="max-w-sm" />
          <button className={`rounded-full border px-3 py-1 text-sm ${status === "" ? "bg-primary text-primary-foreground" : ""}`} onClick={() => setStatus("")}>All</button>
          {STATUSES.map(([k, l]) => <button key={k} onClick={() => setStatus(k)} data-testid={`wwu-filter-${k}`} className={`rounded-full border px-3 py-1 text-sm ${status === k ? "bg-primary text-primary-foreground" : ""}`}>{l} ({data?.counts?.[k] || 0})</button>)}
        </div>
        <div className="rounded-xl border border-border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr>{["Name", "Email", "Phone", "Budget", "Timeline", "From", "Status", "Date"].map(h => <th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {isLoading && <tr><td className="p-3" colSpan={8}>Loading…</td></tr>}
              {data?.applications.map(a => (
                <>
                  <tr key={a.id} className="border-t border-border cursor-pointer hover:bg-muted/30" onClick={() => setOpen(open === a.id ? null : a.id)} data-testid={`wwu-row-${a.email}`}>
                    <td className="p-2">{a.name}</td><td className="p-2">{a.email}</td><td className="p-2">{a.phone}</td><td className="p-2">{a.budget || "–"}</td><td className="p-2">{a.timeline || "–"}</td>
                    <td className="p-2">{SOURCE_LABEL[a.source] || a.source}</td>
                    <td className="p-2" onClick={e => e.stopPropagation()}>
                      <select value={a.status} data-testid={`wwu-status-${a.email}`} onChange={e => save.mutate({ id: a.id, status: e.target.value })} className="rounded border border-border bg-background px-1 py-1">
                        {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </td>
                    <td className="p-2">{new Date(a.createdAt).toLocaleDateString()}</td>
                  </tr>
                  {open === a.id && (
                    <tr key={a.id + "d"}><td colSpan={8}>
                      <dl className="p-4 grid md:grid-cols-2 gap-3 text-sm bg-muted/30">
                        {([["Goal", a.goal], ["Where they are", a.stage], ["Earns today", a.revenue], ["Tried so far", a.tried], ["Links", a.links]] as [string, string][]).map(([k, v]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd>{v || "–"}</dd></div>)}
                      </dl>
                    </td></tr>
                  )}
                </>
              ))}
              {data && !data.applications.length && <tr><td className="p-4 text-muted-foreground" colSpan={8}>No applications yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
