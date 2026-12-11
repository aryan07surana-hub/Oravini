import { Fragment, useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import AdminLayout from "@/components/layout/AdminLayout";
import { Input } from "@/components/ui/input";
import { apiRequest, queryClient } from "@/lib/queryClient";

const STATUSES: [string, string][] = [["new", "New"], ["contacted", "Contacted"], ["call_booked", "Call booked"], ["won", "Won"], ["lost", "Lost"]];
const SOURCE_LABEL: Record<string, string> = { direct: "Direct link", audit_teaser: "Audit result", audit_report: "Full audit report", onboarding: "Onboarding", select_plan: "Plan page", dashboard: "Dashboard", pricing: "Pricing", other: "Other" };
const PAGE_SIZE = 25;
const NOT_CAPTURED = "Not captured";
type App = { id: string; name: string; email: string; phone: string; goal: string; stage: string; revenue: string; budget: string; timeline: string; tried: string; links: string; source: string; status: string; notes: string | null; createdAt: string };
type Resp = { total: number; matched: number; page: number; pages: number; pageSize: number; counts: Record<string, number>; applications: App[] };

export default function AdminWorkWithUs() {
  const [q, setQ] = useState(""); const [status, setStatus] = useState(""); const [page, setPage] = useState(1); const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { setPage(1); setOpen(null); }, [q, status]);
  const key = `/api/admin/work-with-us?q=${encodeURIComponent(q)}&status=${status}&page=${page}&pageSize=${PAGE_SIZE}`;
  const { data, isLoading, isError } = useQuery<Resp>({ queryKey: [key] });
  const save = useMutation({
    mutationFn: (v: { id: string; status: string }) => apiRequest("PATCH", `/api/admin/work-with-us/${v.id}`, { status: v.status }),
    onSuccess: () => queryClient.invalidateQueries({ predicate: (qq) => String(qq.queryKey[0]).startsWith("/api/admin/work-with-us") }),
  });
  const from = data && data.matched ? (data.page - 1) * data.pageSize + 1 : 0;
  const to = data ? Math.min(data.matched, data.page * data.pageSize) : 0;
  const filtered = !!(q.trim() || status);
  return (
    <AdminLayout>
      <div className="p-6 space-y-4" data-testid="admin-wwu">
        <div><h1 className="text-2xl font-bold">Work with us applications</h1>
          <p className="text-sm text-muted-foreground">People who applied to work with the team, from the audit, onboarding, dashboard and pricing.</p>
          {data && <p className="mt-1 text-sm" data-testid="wwu-totals"><strong>{data.total}</strong> applications in total{filtered && <> · <strong>{data.matched}</strong> match your filters</>}</p>}</div>
        <div className="flex flex-wrap gap-2 items-center">
          <Input placeholder="Search name, email or phone" aria-label="Search applications" value={q} onChange={e => setQ(e.target.value)} className="max-w-sm" />
          <button aria-pressed={status === ""} className={`rounded-full border px-3 py-1 text-sm ${status === "" ? "bg-primary text-white" : ""}`} onClick={() => setStatus("")}>All ({data?.total ?? 0})</button>
          {STATUSES.map(([k, l]) => <button key={k} aria-pressed={status === k} onClick={() => setStatus(k)} data-testid={`wwu-filter-${k}`} className={`rounded-full border px-3 py-1 text-sm ${status === k ? "bg-primary text-white" : ""}`}>{l} ({data?.counts?.[k] || 0})</button>)}
        </div>
        {isError && <p role="alert" className="text-sm text-destructive">Could not load applications. Refresh to try again.</p>}
        <div className="rounded-xl border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr>{["Name", "Email", "Phone", "Budget", "Timeline", "From", "Status", "Submitted", "Details"].map(h => <th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {isLoading && <tr><td className="p-3" colSpan={9}>Loading…</td></tr>}
              {data?.applications.map(a => {
                const isOpen = open === a.id;
                return (
                  <Fragment key={a.id}>
                    <tr className="border-t border-border" data-testid={`wwu-row-${a.email}`}>
                      <td className="p-2">{a.name}</td><td className="p-2">{a.email}</td><td className="p-2">{a.phone}</td><td className="p-2">{a.budget || NOT_CAPTURED}</td><td className="p-2">{a.timeline || NOT_CAPTURED}</td>
                      <td className="p-2">{SOURCE_LABEL[a.source] || a.source}</td>
                      <td className="p-2">
                        <select value={a.status} aria-label={`Status for ${a.name}`} data-testid={`wwu-status-${a.email}`} onChange={e => save.mutate({ id: a.id, status: e.target.value })} className="rounded border border-border bg-background px-1 py-1">
                          {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      </td>
                      <td className="p-2 whitespace-nowrap">{new Date(a.createdAt).toLocaleString()}</td>
                      <td className="p-2"><button type="button" aria-expanded={isOpen} aria-controls={`wwu-detail-${a.id}`} data-testid={`wwu-open-${a.email}`} onClick={() => setOpen(isOpen ? null : a.id)} className="rounded border px-2 py-1 text-xs underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2">{isOpen ? "Hide" : "View answers"}</button></td>
                    </tr>
                    {isOpen && (
                      <tr id={`wwu-detail-${a.id}`}><td colSpan={9}>
                        <dl className="p-4 grid md:grid-cols-2 gap-3 text-sm bg-muted/30" data-testid={`wwu-detail-${a.email}`}>
                          {([["Goal (next 90 days)", a.goal], ["Where they are", a.stage], ["Earns from audience today", a.revenue], ["Budget", a.budget], ["Timeline", a.timeline], ["Tried so far", a.tried], ["Links", a.links],
                            ["Submitted", new Date(a.createdAt).toLocaleString()], ["Came from", SOURCE_LABEL[a.source] || a.source], ["Notes", a.notes || ""]] as [string, string][]).map(([k, v]) =>
                            <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="whitespace-pre-wrap break-words">{v || <span className="text-muted-foreground">{NOT_CAPTURED}</span>}</dd></div>)}
                        </dl>
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}
              {data && !data.applications.length && <tr><td className="p-4 text-muted-foreground" colSpan={9}>{data.total ? "No applications match these filters." : "No applications yet."}</td></tr>}
            </tbody>
          </table>
        </div>
        {data && data.matched > 0 && (
          <nav className="flex flex-wrap items-center justify-between gap-2 text-sm" aria-label="Application pages">
            <span data-testid="wwu-range">Showing {from}–{to} of {data.matched}</span>
            <span className="flex items-center gap-2">
              <button type="button" className="rounded border px-3 py-1 disabled:opacity-50" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>Previous</button>
              <span>Page {data.page} of {data.pages}</span>
              <button type="button" className="rounded border px-3 py-1 disabled:opacity-50" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>Next</button>
            </span>
          </nav>
        )}
      </div>
    </AdminLayout>
  );
}
