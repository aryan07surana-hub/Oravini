import { useMemo, useRef, useState } from "react";
import AdminLayout from "@/components/layout/AdminLayout";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ChevronRight, Download, Search } from "lucide-react";
import { format } from "date-fns";
import { scoreLead, HEAT_COLUMNS, TEMP_STYLE, HOT_RULE_TEXT, type LeadHeat, type Temp } from "@/lib/leadHeat";

const FILTERS = ["all", "hot", "warm", "cold"] as const;
type Filter = (typeof FILTERS)[number];
type Survey = {
  user_id: string;
  user_name?: string | null;
  user_email?: string | null;
  user_phone?: string | null;
  user_created_at?: string | null;
  monthly_revenue?: string | null;
  primary_goal?: string | null;
};
const badgeStyle: Record<Temp, string> = {
  hot: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  warm: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  cold: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  none: "bg-muted text-muted-foreground",
};
const notProvided = "Not provided";

function ScoreBadge({ heat }: { heat: LeadHeat }) {
  return <span className={`inline-flex w-fit whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${badgeStyle[heat.temp]}`}>
    {TEMP_STYLE[heat.temp].label}{heat.temp !== "none" && ` · ${heat.score}`}
  </span>;
}

export default function AdminLeadHeatmap() {
  const { data: surveys = [], isLoading, isError } = useQuery<Survey[]>({ queryKey: ["/api/admin/onboarding-surveys"] });
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const rowTrigger = useRef<HTMLButtonElement | null>(null);

  const rows = useMemo(() => surveys.map(s => ({ s, h: scoreLead(s) })).sort((a, b) => b.h.score - a.h.score), [surveys]);
  const counts = useMemo(() => {
    const c = { all: rows.length, hot: 0, warm: 0, cold: 0 };
    rows.forEach(({ h }) => { if (h.temp !== "none") c[h.temp]++; });
    return c;
  }, [rows]);
  const search = q.trim().toLowerCase();
  const shown = rows.filter(({ s, h }) => (filter === "all" || h.temp === filter) &&
    (!search || [s.user_name, s.user_email, s.user_phone].some(v => v?.toLowerCase().includes(search))));
  const selected = rows.find(({ s }) => s.user_id === selectedId);

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["Name", "Email", "Phone", "Temperature", "Score", ...HEAT_COLUMNS.map(c => c.label)];
    const lines = shown.map(({ s, h }) => [s.user_name, s.user_email, s.user_phone, h.temp, h.score, ...h.cells.map(c => c.text)].map(esc).join(","));
    const url = URL.createObjectURL(new Blob([[head.map(esc).join(","), ...lines].join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `lead-heatmap-${format(new Date(), "yyyy-MM-dd")}.csv`; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <AdminLayout>
      <div className="mx-auto max-w-7xl space-y-5 p-4 md:p-8">
        <header>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Admin / Leads</p>
          <h1 className="text-3xl font-bold tracking-tight text-foreground md:text-4xl">Lead Heat Map</h1>
          <p className="mt-2 text-sm text-muted-foreground">Start with the highest scores. Select a lead for contact details and survey answers. {HOT_RULE_TEXT}</p>
        </header>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, email or phone" aria-label="Search leads" className="pl-9" />
          </div>
          <div className="flex flex-wrap gap-1" aria-label="Filter by lead score">
            {FILTERS.map(f => <Button key={f} type="button" variant={filter === f ? "secondary" : "outline"} size="sm" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`capitalize ${filter === f ? "font-semibold" : ""}`}>
              {f} {counts[f]}
            </Button>)}
          </div>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={isLoading || isError || shown.length === 0} className="sm:ml-auto">
            <Download aria-hidden="true" className="mr-2 h-4 w-4" />Export CSV
          </Button>
        </div>

        <Card className="overflow-hidden">
          <CardContent className="p-0">
            {isLoading ? <p role="status" className="p-6 text-sm text-muted-foreground">Loading leads…</p> :
              isError ? <p role="alert" className="p-6 text-sm text-muted-foreground">Couldn't load leads. Refresh to try again.</p> :
              !shown.length ? <p role="status" className="p-6 text-sm text-muted-foreground">No leads match.</p> : <>
                <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1.15fr)_minmax(0,.7fr)_minmax(0,1fr)_minmax(0,1.6fr)_1rem] gap-3 border-b bg-muted/50 px-5 py-3 text-xs font-semibold text-muted-foreground lg:grid">
                  <span>Lead</span><span>Lead score ↓</span><span>Monthly revenue</span><span>Goal</span>
                </div>
                <ul className="divide-y divide-border">
                  {shown.map(({ s, h }) => <li key={s.user_id}>
                    <button type="button" aria-haspopup="dialog" onClick={e => { rowTrigger.current = e.currentTarget; setSelectedId(s.user_id); }}
                      className="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1rem] items-center gap-x-3 gap-y-2 px-4 py-3 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring lg:grid-cols-[minmax(0,1.15fr)_minmax(0,.7fr)_minmax(0,1fr)_minmax(0,1.6fr)_1rem] lg:px-5"
                      data-testid={`heat-row-${s.user_id}`}>
                      <span className="break-words font-semibold">{s.user_name || "Unknown"}</span>
                      <ScoreBadge heat={h} />
                      <span className="col-span-2 col-start-1 row-start-2 break-words lg:col-span-1 lg:col-start-3 lg:row-start-1"><span className="mr-1 text-xs text-muted-foreground lg:sr-only">Monthly revenue:</span>{s.monthly_revenue || notProvided}</span>
                      <span className="col-span-2 col-start-1 row-start-3 break-words lg:col-span-1 lg:col-start-4 lg:row-start-1"><span className="mr-1 text-xs text-muted-foreground lg:sr-only">Goal:</span>{s.primary_goal || notProvided}</span>
                      <ChevronRight aria-hidden="true" className="col-start-3 row-start-1 h-4 w-4 text-muted-foreground lg:col-start-5" />
                    </button>
                  </li>)}
                </ul>
              </>}
          </CardContent>
        </Card>

        <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
          <p aria-live="polite">{shown.length} of {rows.length} leads · Highest score first</p>
          <p>Revenue is self-reported in the survey.</p>
        </div>

        <Sheet open={!!selected} onOpenChange={open => { if (!open) setSelectedId(null); }}>
          <SheetContent className="w-full overflow-y-auto sm:max-w-[28rem]" onCloseAutoFocus={e => { if (rowTrigger.current?.isConnected) { e.preventDefault(); rowTrigger.current.focus(); } }}>
            {selected && <>
              <SheetHeader className="mb-5 pr-6 text-left">
                <SheetDescription className="text-xs font-semibold uppercase tracking-wider">Lead details</SheetDescription>
                <SheetTitle className="break-words text-3xl">{selected.s.user_name || "Unknown"}</SheetTitle>
                <ScoreBadge heat={selected.h} />
              </SheetHeader>
              <Details title="Contact" values={[
                ["Email", selected.s.user_email || notProvided], ["Phone", selected.s.user_phone || notProvided],
                ["Joined", formatJoined(selected.s.user_created_at)],
              ]} />
              <Details title="Survey answers" values={selected.h.cells.filter(c => c.key !== "phone").map(c => [c.label, c.text || notProvided])} />
            </>}
          </SheetContent>
        </Sheet>
      </div>
    </AdminLayout>
  );
}

function formatJoined(value?: string | null) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? format(date, "MMM d, yyyy") : notProvided;
}

function Details({ title, values }: { title: string; values: [string, string][] }) {
  return <section className="mb-5">
    <h2 className="mb-1 font-semibold">{title}</h2>
    <dl className="divide-y divide-border text-sm">{values.map(([label, value]) => <div key={label} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2">
      <dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium">{value}</dd>
    </div>)}</dl>
  </section>;
}
