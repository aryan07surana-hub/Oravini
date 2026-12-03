import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import AdminLayout from "@/components/layout/AdminLayout";
import { Input } from "@/components/ui/input";

type Lead = { id: string; name: string; email: string; phone: string | null; niche: string | null; instagramUrl: string | null; createdAt: string; score: number | null; version: number; generatedBy: string | null; status: "lead" | "signed_up"; signedUpAt: string | null };

function Detail({ id }: { id: string }) {
  const { data } = useQuery<any>({ queryKey: [`/api/admin/audit-leads/${id}`] });
  if (!data) return <div className="p-3 text-sm text-muted-foreground">Loading…</div>;
  const a = data.audit || {}, r = a.report || {}, ans = a.answers || a.quiz || {};
  return (
    <div className="p-4 grid md:grid-cols-2 gap-4 text-sm bg-muted/30" data-testid="lead-detail">
      <div>
        <div className="font-semibold mb-1">Answers</div>
        <dl className="space-y-1">{Object.entries(ans).filter(([, v]) => v && (!Array.isArray(v) || v.length)).map(([k, v]) => <div key={k}><dt className="inline text-muted-foreground">{k}: </dt><dd className="inline">{Array.isArray(v) ? v.join(", ") : String(v)}</dd></div>)}</dl>
        {a.igProfile && <div className="mt-2"><span className="text-muted-foreground">Instagram: </span>@{a.igProfile.username} · {a.igProfile.followers} followers · {a.igProfile.following} following · {a.igProfile.posts} posts</div>}
      </div>
      <div>
        <div className="font-semibold mb-1">Report {r.generatedBy === "template" ? "(template fallback)" : ""}</div>
        <div>Score {r.overallScore} · {r.scoreLabel}</div><div className="mt-1">{r.headline}</div><p className="mt-1 text-muted-foreground">{r.topInsight}</p>
        {r.roadmap && <ul className="list-disc pl-5 mt-2">{r.roadmap.map((p: any) => <li key={p.phase}>{p.phase}: {p.focus}</li>)}</ul>}
      </div>
    </div>
  );
}

export default function AdminAuditLeads() {
  const [q, setQ] = useState(""); const [open, setOpen] = useState<string | null>(null);
  const { data, isLoading } = useQuery<{ total: number; signedUp: number; leads: Lead[] }>({ queryKey: [`/api/admin/audit-leads?q=${encodeURIComponent(q)}`] });
  return (
    <AdminLayout>
      <div className="p-6 space-y-4" data-testid="admin-audit-leads">
        <div><h1 className="text-2xl font-bold">Audit leads</h1>
          <p className="text-sm text-muted-foreground">{data ? `${data.total} leads, ${data.signedUp} signed up (${data.total ? Math.round((data.signedUp / data.total) * 100) : 0}%)` : ""}</p></div>
        <Input placeholder="Search name, email or phone" value={q} onChange={e => setQ(e.target.value)} className="max-w-sm" />
        <div className="rounded-xl border border-border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr>{["Name", "Email", "Phone", "Niche", "Score", "Status", "Date"].map(h => <th key={h} className="p-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {isLoading && <tr><td className="p-3" colSpan={7}>Loading…</td></tr>}
              {data?.leads.map(l => (
                <>
                  <tr key={l.id} className="border-t border-border cursor-pointer hover:bg-muted/30" onClick={() => setOpen(open === l.id ? null : l.id)} data-testid={`lead-row-${l.email}`}>
                    <td className="p-2">{l.name}</td><td className="p-2">{l.email}</td><td className="p-2">{l.phone || "–"}</td><td className="p-2">{l.niche || "–"}</td>
                    <td className="p-2">{l.score ?? "–"}{l.version === 1 ? " (old)" : ""}</td>
                    <td className="p-2"><span className={l.status === "signed_up" ? "text-green-600 font-medium" : "text-amber-600"}>{l.status === "signed_up" ? "Signed up" : "Lead only"}</span></td>
                    <td className="p-2">{new Date(l.createdAt).toLocaleDateString()}</td>
                  </tr>
                  {open === l.id && <tr key={l.id + "d"}><td colSpan={7}><Detail id={l.id} /></td></tr>}
                </>
              ))}
              {data && !data.leads.length && <tr><td className="p-4 text-muted-foreground" colSpan={7}>No audit leads yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
