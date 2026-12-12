import { useMemo, useState } from "react";
import AdminLayout from "@/components/layout/AdminLayout";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Search, Users, ChevronRight, ShieldCheck } from "lucide-react";
import { REPORTING_TZ } from "@/lib/reportingTimezone";
import { userDetailHref } from "@/lib/userDirectory";

const PLANS = ["all", "free", "starter", "growth", "pro", "elite"];
type SurveyStatus = "submitted" | "not_submitted" | "unavailable";
interface Row {
  id: string; name: string; email: string; phone: string | null; phoneVerified: boolean; role: string; plan: string; planConfirmed: boolean;
  surveyStatus: SurveyStatus; field: string | null; followerCount: string | null; createdAt: string | null;
}
interface Directory { total: number; byRole: Record<string, number>; surveyAvailable: boolean; rows: Row[] }

const dateFmt = new Intl.DateTimeFormat("en-US", { timeZone: REPORTING_TZ.zone, dateStyle: "medium" });
const signedUp = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : "—");
const SURVEY_LABEL: Record<SurveyStatus, { text: string; cls: string }> = {
  submitted: { text: "Survey submitted", cls: "border-emerald-500/40 text-emerald-700 dark:text-emerald-300" },
  not_submitted: { text: "Survey not submitted", cls: "border-zinc-600 text-zinc-500" },
  unavailable: { text: "Survey unavailable", cls: "border-amber-500/50 text-amber-700 dark:text-amber-300" },
};

/** Every account of any role, all-time. This is deliberately NOT the client-only count (see Signups for client signups by day). */
export default function AdminUsers() {
  const { data, isLoading, isError } = useQuery<Directory>({ queryKey: ["/api/admin/users-directory"] });
  const [q, setQ] = useState("");
  const [role, setRole] = useState("all");
  const [plan, setPlan] = useState("all");
  const [survey, setSurvey] = useState("all");

  const rows = data?.rows ?? [];
  const shown = useMemo(() => rows.filter(r =>
    (role === "all" || r.role === role) && (plan === "all" || r.plan === plan) && (survey === "all" || r.surveyStatus === survey) &&
    (!q || [r.name, r.email, r.phone].some(v => v?.toLowerCase().includes(q.toLowerCase())))), [rows, q, role, plan, survey]);
  const clients = data?.byRole?.client ?? 0, admins = data?.byRole?.admin ?? 0;
  const other = data ? data.total - clients - admins : 0;

  return (
    <AdminLayout>
      <div className="p-4 sm:p-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-2"><Users className="w-7 h-7 text-[#2e78ef]" /> Users</h1>
          <p className="text-sm text-zinc-400 mt-1">Every account on the platform, any role. To see client signups by day, open <Link href="/admin/signups" className="text-[#2e78ef] underline">Signups</Link>.</p>
        </div>

        <section aria-label="Account totals" className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="users-totals">
          <Card className="border border-card-border col-span-2 lg:col-span-1 bg-primary/5"><CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">All accounts, all-time</p>
            <p className="text-3xl font-bold text-white tabular-nums" data-testid="users-total">{isError ? "Unavailable" : isLoading || !data ? "…" : data.total}</p>
            <p className="text-xs text-zinc-500 mt-1">Every role. Not a client-only count.</p>
          </CardContent></Card>
          <Card className="border border-card-border"><CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Clients</p>
            <p className="text-2xl font-bold text-white tabular-nums" data-testid="users-clients">{data ? clients : "—"}</p>
            <p className="text-xs text-zinc-500 mt-1">The accounts Signups counts</p>
          </CardContent></Card>
          <Card className="border border-card-border"><CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 flex items-center gap-1"><ShieldCheck className="w-3 h-3" />Admins</p>
            <p className="text-2xl font-bold text-white tabular-nums" data-testid="users-admins">{data ? admins : "—"}</p>
            <p className="text-xs text-zinc-500 mt-1">{data && other > 0 ? `+ ${other} other role${other === 1 ? "" : "s"}` : "Staff accounts"}</p>
          </CardContent></Card>
          <Card className="border border-card-border col-span-2 lg:col-span-1"><CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Finished onboarding</p>
            <p className="text-2xl font-bold text-white tabular-nums" data-testid="users-surveyed">{data ? (data.surveyAvailable ? rows.filter(r => r.surveyStatus === "submitted").length : "Unavailable") : "—"}</p>
            <p className="text-xs text-zinc-500 mt-1">{data && !data.surveyAvailable ? "Survey data could not be read" : "Accounts with a saved survey"}</p>
          </CardContent></Card>
        </section>

        {data && !data.surveyAvailable && (
          <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-xs text-foreground" data-testid="users-survey-unavailable">
            Survey data could not be read right now, so survey status shows as unavailable. This does not mean anyone skipped the survey. Accounts are listed as normal.
          </p>
        )}

        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative w-full sm:w-auto sm:min-w-[220px] sm:flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, email, phone…" aria-label="Search users" className="pl-10 bg-zinc-900 border-zinc-700" data-testid="input-users-search" />
          </div>
          <select aria-label="Role" value={role} onChange={e => setRole(e.target.value)} className="h-10 px-3 text-sm bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-300" data-testid="filter-role">
            <option value="all">All roles</option><option value="client">Clients</option><option value="admin">Admins</option>
          </select>
          <select aria-label="Plan" value={plan} onChange={e => setPlan(e.target.value)} className="h-10 px-3 text-sm bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-300 capitalize" data-testid="filter-plan">
            {PLANS.map(p => <option key={p} value={p}>{p === "all" ? "All plans" : p}</option>)}
          </select>
          <select aria-label="Survey" value={survey} onChange={e => setSurvey(e.target.value)} className="h-10 px-3 text-sm bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-300" data-testid="filter-survey">
            <option value="all">Any survey status</option><option value="submitted">Survey submitted</option><option value="not_submitted">Survey not submitted</option><option value="unavailable">Survey unavailable</option>
          </select>
          {data && <span className="text-xs text-zinc-500 ml-auto" data-testid="users-shown">{shown.length} of {data.total}</span>}
        </div>

        {data && shown.some(r => r.role !== "client") && (
          <p className="text-xs text-zinc-500" data-testid="users-staff-note">Staff accounts are listed for reference only. Client details open from client rows.</p>
        )}

        {isError ? (
          <p role="alert" className="rounded-lg border border-zinc-700 bg-zinc-900/50 p-6 text-sm text-zinc-300" data-testid="users-error">Could not load users, so no total is shown. This is not zero accounts. Refresh to try again.</p>
        ) : isLoading || !data ? (
          <p role="status" className="p-6 text-sm text-zinc-500">Loading…</p>
        ) : !rows.length ? (
          <p className="rounded-lg border border-zinc-800 p-6 text-sm text-zinc-500" data-testid="users-empty">No accounts exist yet.</p>
        ) : !shown.length ? (
          <p className="rounded-lg border border-zinc-800 p-6 text-sm text-zinc-500" data-testid="users-no-match">No accounts match these filters.</p>
        ) : (<>
          <Card className="border border-card-border hidden md:block"><CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead><tr className="text-left text-[11px] uppercase tracking-wider text-zinc-500 border-b border-zinc-800">
                <th className="p-3">Account</th><th className="p-3">Role</th><th className="p-3">Phone</th><th className="p-3">Plan</th><th className="p-3">Survey</th><th className="p-3">Signed up</th><th className="p-3"><span className="sr-only">Details</span></th>
              </tr></thead>
              <tbody>{shown.map(r => (
                <tr key={r.id} className="border-b border-zinc-900 hover:bg-white/[0.02]" data-testid={`user-row-${r.id}`}>
                  <td className="p-3"><p className="font-semibold text-white">{r.name}</p><p className="text-xs text-zinc-500">{r.email}</p></td>
                  <td className="p-3"><span className={`text-[11px] px-2 py-0.5 rounded-full border capitalize ${r.role === "admin" ? "border-[#2e78ef]/60 text-[#2e78ef]" : "border-zinc-700 text-zinc-300"}`}>{r.role}</span></td>
                  <td className="p-3 text-zinc-300">{r.phone ? <>{r.phone}{!r.phoneVerified && <span className="block text-[10px] text-amber-600">not verified</span>}</> : <span className="text-zinc-600">—</span>}</td>
                  <td className="p-3"><span className="text-[11px] px-2 py-0.5 rounded-full border border-zinc-700 text-zinc-300 capitalize">{r.plan}</span>{!r.planConfirmed && <span className="block text-[10px] text-zinc-500 mt-0.5">plan not confirmed</span>}</td>
                  <td className="p-3"><span className={`text-[11px] px-2 py-0.5 rounded-full border ${SURVEY_LABEL[r.surveyStatus].cls}`}>{SURVEY_LABEL[r.surveyStatus].text}</span>{(r.field || r.followerCount) && <span className="block text-[11px] text-zinc-500 mt-0.5">{[r.field, r.followerCount && `${r.followerCount} followers`].filter(Boolean).join(" · ")}</span>}</td>
                  <td className="p-3 text-xs text-zinc-400 whitespace-nowrap">{signedUp(r.createdAt)}</td>
                  <td className="p-3">{userDetailHref(r) && <Link href={userDetailHref(r)!} aria-label={`Open ${r.name}`} className="text-zinc-500 hover:text-white"><ChevronRight className="w-4 h-4" /></Link>}</td>
                </tr>))}</tbody>
            </table>
          </CardContent></Card>

          <ul className="md:hidden space-y-2" aria-label="Users">{shown.map(r => {
            const href = userDetailHref(r);
            const body = (<>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="font-semibold text-white truncate">{r.name}</p><p className="text-xs text-zinc-500 truncate">{r.email}</p></div>
                <span className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full border capitalize ${r.role === "admin" ? "border-[#2e78ef]/60 text-[#2e78ef]" : "border-zinc-700 text-zinc-300"}`}>{r.role}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 items-center">
                <span className="text-[11px] px-2 py-0.5 rounded-full border border-zinc-700 text-zinc-300 capitalize">{r.plan}{!r.planConfirmed && " (unconfirmed)"}</span>
                <span className={`text-[11px] px-2 py-0.5 rounded-full border ${SURVEY_LABEL[r.surveyStatus].cls}`}>{SURVEY_LABEL[r.surveyStatus].text}</span>
              </div>
              <p className="mt-2 text-[11px] text-zinc-500">{[r.phone, `Signed up ${signedUp(r.createdAt)}`].filter(Boolean).join(" · ")}</p>
            </>);
            return (
              <li key={r.id} data-testid={`user-card-${r.id}`}>
                {href
                  ? <Link href={href} className="block rounded-xl border border-card-border p-3 hover:bg-white/[0.02]">{body}</Link>
                  : <div className="rounded-xl border border-card-border p-3" data-testid={`user-card-static-${r.id}`}>{body}</div>}
              </li>);
          })}</ul>
        </>)}
      </div>
    </AdminLayout>
  );
}
