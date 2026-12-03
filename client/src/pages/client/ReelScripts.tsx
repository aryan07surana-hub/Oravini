import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import ClientLayout from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, Clapperboard, CalendarDays, Trash2 } from "lucide-react";

export const ANALYSIS_KEY = "oravini.reelScripts.analysis";
type Script = { id: string; title: string; hook: string; durationSeconds: number; beats: { time: string; onScreen: string; voiceover: string }[]; cta: string; caption: string; hashtags: string[]; basedOn: string };
type Plan = { weekObjective: string; weekTheme: string; executionNote: string; days: { day: string; role: string; format: string; idea: string; hook: string; goal: string; scriptId?: string | null }[] };

export default function ReelScripts() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [niche, setNiche] = useState("");
  const [analysis, setAnalysis] = useState<any>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  useEffect(() => { try { const s = sessionStorage.getItem(ANALYSIS_KEY); if (s) setAnalysis(JSON.parse(s)); } catch {} }, []);
  const list = useQuery<{ scripts: Script[] }>({ queryKey: ["/api/reel-scripts"] });
  const scripts = list.data?.scripts ?? [];
  const onError = (e: any) => toast({ title: "That didn't work", description: e?.message || "Try again.", variant: "destructive" });
  const gen = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reel-scripts/generate", { analysis, niche, count: 3 }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/reel-scripts"] }), onError,
  });
  const makePlan = useMutation({
    mutationFn: () => apiRequest("POST", "/api/reel-scripts/weekly-plan", { analysis, niche, days: 5, scriptIds: scripts.slice(0, 5).map(s => s.id) }),
    onSuccess: (d: any) => setPlan(d.plan), onError,
  });
  const del = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/reel-scripts/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/reel-scripts"] }), onError,
  });
  const canRun = !!analysis || niche.trim().length > 0;
  return (
    <ClientLayout>
      <div className="max-w-4xl mx-auto p-6 space-y-6" data-testid="reel-scripts-page">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Clapperboard className="w-6 h-6" /> Reel scripts and weekly plan</h1>
          <p className="text-sm text-muted-foreground mt-1">Turn an analysis into ready-to-shoot reel scripts, then into a week of content. Scripts cost 3 credits, the plan costs 5.</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="text-sm">{analysis ? <span data-testid="analysis-loaded">Analysis loaded from the analyser.</span> : "No analysis loaded. Run the analyser first, or just enter your niche."}</div>
          <Input placeholder="Your niche (e.g. fitness coaching for busy dads)" value={niche} onChange={e => setNiche(e.target.value)} data-testid="input-niche" />
          <div className="flex gap-2">
            <Button disabled={!canRun || gen.isPending} onClick={() => gen.mutate()} data-testid="btn-gen-scripts">
              {gen.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}Write 3 reel scripts
            </Button>
            <Button variant="outline" disabled={!niche.trim() || makePlan.isPending} onClick={() => makePlan.mutate()} data-testid="btn-make-plan">
              {makePlan.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <CalendarDays className="w-4 h-4 mr-2" />}Build weekly plan
            </Button>
          </div>
          {!niche.trim() && analysis && <p className="text-xs text-muted-foreground">The weekly plan needs your niche.</p>}
        </div>
        {plan && (
          <div className="rounded-xl border border-border bg-card p-4 space-y-3" data-testid="week-plan">
            <div className="font-semibold">{plan.weekTheme}</div>
            <div className="text-sm text-muted-foreground">{plan.weekObjective}</div>
            {plan.days.map(d => (
              <div key={d.day} className="rounded-lg border border-border p-3 text-sm" data-testid={`plan-day-${d.day}`}>
                <div className="flex justify-between font-medium"><span>{d.day} · {d.format}</span><span className="text-muted-foreground">{d.role}</span></div>
                <div className="mt-1">{d.idea}</div>
                <div className="mt-1 italic">"{d.hook}"</div>
                {d.scriptId && <div className="mt-1 text-xs text-primary">Uses your script</div>}
              </div>
            ))}
            <div className="text-xs text-muted-foreground">{plan.executionNote}</div>
          </div>
        )}
        <div className="space-y-3">
          {scripts.map(s => (
            <div key={s.id} className="rounded-xl border border-border bg-card p-4 space-y-2" data-testid="script-card">
              <div className="flex justify-between items-start">
                <div><div className="font-semibold">{s.title}</div><div className="text-xs text-muted-foreground">{s.durationSeconds}s · {s.basedOn}</div></div>
                <Button size="icon" variant="ghost" onClick={() => del.mutate(s.id)} aria-label="Delete script"><Trash2 className="w-4 h-4" /></Button>
              </div>
              <div className="text-sm"><b>Hook:</b> {s.hook}</div>
              <ol className="text-sm space-y-1 list-decimal pl-5">
                {s.beats.map((b, i) => <li key={i}><span className="text-muted-foreground">{b.time}</span> {b.voiceover}{b.onScreen ? <span className="text-muted-foreground"> [on screen: {b.onScreen}]</span> : null}</li>)}
              </ol>
              <div className="text-sm"><b>CTA:</b> {s.cta}</div>
              <div className="text-xs text-muted-foreground">{s.hashtags.map(h => `#${h}`).join(" ")}</div>
            </div>
          ))}
        </div>
      </div>
    </ClientLayout>
  );
}
