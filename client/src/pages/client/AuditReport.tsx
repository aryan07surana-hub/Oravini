import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import ClientLayout from "@/components/layout/ClientLayout";
import { Loader2 } from "lucide-react";
import { ReelFull, igImg } from "@/components/audit/ReelAnalysis";
import WorkWithUsCta from "@/components/workWithUs/WorkWithUsCta";

const box = "rounded-xl border border-border bg-card p-5 space-y-3";
const List = ({ items }: { items?: string[] }) => <ul className="list-disc pl-5 space-y-1 text-sm">{(items || []).map((x, i) => <li key={i}>{x}</li>)}</ul>;

const Intro = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-muted-foreground" data-testid="audit-intro">{children}</p>;

export default function AuditReport() {
  const { data, isLoading, error } = useQuery<any>({ queryKey: ["/api/audit/my-report"], retry: false });
  if (isLoading) return <ClientLayout><div className="p-10 flex justify-center"><Loader2 className="animate-spin" /></div></ClientLayout>;
  if (error || !data) {
    return (
      <ClientLayout>
        <div className="max-w-xl mx-auto p-8 space-y-3" data-testid="audit-none">
          <h1 className="text-xl font-bold">No audit found for this account</h1>
          <p className="text-sm text-muted-foreground">Reports are matched by email. Use the same email you gave in the audit, or take the free audit now.</p>
          <Link href="/audit"><span className="text-primary underline cursor-pointer">Start the free audit</span></Link>
        </div>
      </ClientLayout>
    );
  }
  const r = data.report;
  if (data.teaserOnly) {
    return (
      <ClientLayout>
        <div className="max-w-xl mx-auto p-8 space-y-3" data-testid="audit-old">
          <h1 className="text-xl font-bold">Your earlier audit used our old format</h1>
          <p className="text-sm text-muted-foreground">Score {r?.overallScore}. Retake the audit for the full report with the 90-day roadmap and content plan.</p>
          <Link href="/audit"><span className="text-primary underline cursor-pointer">Retake the free audit</span></Link>
        </div>
      </ClientLayout>
    );
  }
  return (
    <ClientLayout>
      <div className="max-w-3xl mx-auto p-6 space-y-5" data-testid="audit-full">
        <div className={box}>
          <div className="flex items-center gap-3" data-testid="audit-header">
            {data.profile?.profilePic ? <img src={igImg(data.profile.profilePic) || undefined} alt="" className="h-14 w-14 rounded-full object-cover border-2 border-primary" onError={e => { e.currentTarget.style.display = "none"; }} /> : null}
            <div><div className="text-xs uppercase tracking-wide text-primary font-semibold">Your full audit</div>{data.profile?.username && <div className="text-sm text-muted-foreground">@{data.profile.username}</div>}</div>
          </div>
          <h1 className="text-2xl font-bold">{r.headline}</h1>
          <div className="flex items-center gap-4"><div className="text-4xl font-black" data-testid="audit-score">{r.overallScore}</div><div className="text-sm text-muted-foreground">/ 100 · {r.scoreLabel}</div></div>
          <p className="text-sm">{r.topInsight}</p>
          {r.generatedBy === "template" && <p className="text-xs text-muted-foreground">This report used our standard template because the AI was unavailable. Retake the audit later for a fully personalised one.</p>}
        </div>
        {!!r.plainSummary?.length && (
          <div className={box + " bg-primary/5"} data-testid="audit-summary">
            <h2 className="font-semibold">The short version</h2>
            <List items={r.plainSummary} />
          </div>
        )}
        <ReelFull a={r.reelAnalysis} />
        <nav className="text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-1" aria-label="Report sections">
          {["Profile analysis", "Strategy", "Monetisation", "90-day roadmap", "30-day plan", "Next steps"].map(x => <span key={x}>{x}</span>)}
        </nav>
        <div className={box}><h2 className="font-semibold">Profile analysis</h2><Intro>What we see on your account today.</Intro><List items={r.profileAnalysis} />
          {data.profile?.followers > 0 && data.profile?.following > 0 && <p className="text-xs text-muted-foreground" data-testid="audit-ff">F/F ratio is followers divided by following. You have {data.profile.followers.toLocaleString()} followers and follow {data.profile.following.toLocaleString()}. A higher ratio usually reads as more authority.</p>}
        </div>
        <div className={box}><h2 className="font-semibold">What you're doing right</h2><Intro>Keep these. They are already working for you.</Intro><List items={r.strengths} /></div>
        <div className={box}><h2 className="font-semibold">Top growth opportunities</h2><Intro>The three moves that should help you most. Start here.</Intro><List items={r.growthOpportunities} /></div>
        <div className={box} data-testid="sec-strategy">
          <h2 className="font-semibold">Content strategy</h2><Intro>What to post about, in what format, and how often. A pillar is a repeating topic your audience learns to expect from you.</Intro><p className="text-sm">{r.contentStrategy.summary}</p>
          {r.contentStrategy.pillars.map((p: any) => <div key={p.name} className="rounded-lg border border-border p-3 text-sm"><div className="font-medium">{p.name}</div><div className="text-muted-foreground">{p.why}</div><List items={p.ideas} /></div>)}
          <p className="text-sm"><b>Formats:</b> {r.contentStrategy.formats}</p><p className="text-sm"><b>Cadence:</b> {r.contentStrategy.cadence}</p>
        </div>
        <div className={box} data-testid="sec-monetisation">
          <h2 className="font-semibold">Monetisation path</h2><Intro>How to turn your audience into income, step by step. No income is promised.</Intro><p className="text-sm">{r.monetisationPath.readiness}</p>
          <p className="text-sm"><b>Best first offer:</b> {r.monetisationPath.primaryOffer}</p><List items={r.monetisationPath.steps} />
        </div>
        <div className={box} data-testid="sec-roadmap">
          <h2 className="font-semibold">90-day roadmap</h2><Intro>Three phases of 30 days. Each has goals (what done looks like) and weekly actions (what to do).</Intro>
          {r.roadmap.map((p: any) => (
            <div key={p.phase} className="rounded-lg border border-border p-3 space-y-1 text-sm">
              <div className="font-medium">{p.phase}: {p.focus}</div>
              <div className="text-muted-foreground">Goals</div><List items={p.goals} /><div className="text-muted-foreground">Weekly actions</div><List items={p.weeklyActions} />
            </div>
          ))}
        </div>
        <div className={box} data-testid="sec-plan">
          <h2 className="font-semibold">30-day content plan</h2><Intro>Four weeks of post ideas. A hook is the first line that makes someone stop scrolling.</Intro>
          {r.contentPlan.map((w: any) => <div key={w.week} className="rounded-lg border border-border p-3 text-sm"><div className="font-medium">Week {w.week}: {w.theme}</div><List items={w.posts} /></div>)}
        </div>
        <div className={box}><h2 className="font-semibold">Your competitive edge</h2><Intro>How to stand out from others in your niche.</Intro><p className="text-sm">{r.competitiveEdge}</p></div>
        <div className={box}><h2 className="font-semibold">KPIs to track</h2><Intro>KPIs are the few numbers to check each week to see if the plan works.</Intro><ul className="text-sm space-y-1">{r.kpis.map((k: any, i: number) => <li key={i}><b>{k.metric}:</b> {k.target}</li>)}</ul></div>
        <div className={box}><h2 className="font-semibold">Do these this week</h2><Intro>Your first five actions. Do these before anything else.</Intro><List items={r.quickStart} /></div>
        <WorkWithUsCta source="audit_report" />
        <p className="text-xs text-muted-foreground">This is a strategy guide based on your answers and public profile data. It is not a promise of results or income.</p>
      </div>
    </ClientLayout>
  );
}
