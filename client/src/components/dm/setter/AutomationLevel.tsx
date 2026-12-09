import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { ShieldCheck, ChevronDown } from "lucide-react";
import { qs } from "./api";

const STEPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

/** Which share of conversations are CLASSIFIED auto-eligible. Classification only: nothing is sent. */
export function AutomationLevel({ clientId }: { clientId?: string }) {
  const { toast } = useToast();
  const key = ["/api/dm/setter/automation", clientId];
  const { data } = useQuery<{ level: number }>({ queryKey: key, queryFn: () => apiRequest("GET", `/api/dm/setter/automation${qs(clientId)}`) });
  const [level, setLevel] = useState(0);
  useEffect(() => { if (data) setLevel(data.level); }, [data]);

  const save = useMutation({
    mutationFn: (l: number) => apiRequest("POST", `/api/dm/setter/automation${qs(clientId)}`, { level: l }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: key }); queryClient.invalidateQueries({ queryKey: ["/api/dm/setter/inbox", clientId] }); },
    onError: (e: any) => toast({ title: "Couldn't save the level", description: e.message, variant: "destructive" }),
  });

  const [open, setOpen] = useState(false);
  return (
    <Card className="border-card-border mb-4" data-testid="setter-automation"><CardContent className="p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="automation-compact">
        <div className="flex items-center gap-2 flex-shrink-0"><ShieldCheck className="w-4 h-4 text-primary" /><p className="text-sm font-semibold whitespace-nowrap">Automation level <span className="text-primary font-bold" data-testid="automation-value">{level}%</span></p></div>
        <div className="flex-1 min-w-[160px] max-w-xs"><Slider min={0} max={100} step={10} value={[level]} onValueChange={v => setLevel(v[0])} onValueCommit={v => save.mutate(v[0])} aria-label="Automation level" data-testid="slider-automation" /></div>
        <p className="text-[11px] font-semibold text-amber-500 flex-1 min-w-[220px]" data-testid="automation-note">Nothing is sent automatically yet. Auto-send is off.</p>
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} data-testid="automation-expand" className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground flex-shrink-0">
          {open ? "Hide details" : "Details"}<ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      {open && (
        <div className="mt-3 space-y-2" data-testid="automation-details">
          <div className="flex justify-between text-[10px] text-muted-foreground px-0.5">{STEPS.map(s => <span key={s}>{s}%</span>)}</div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Choose what share of conversations the setter would handle on its own <em>once auto-send is allowed</em>. The rest always stay suggestion-only. Each conversation keeps the same assignment, and raising the level only adds conversations. Conversations you took over, Unqualified or opted-out leads, and anyone outside the 24-hour window are never auto-eligible. Default is 0% (everything suggestion-only). Auto-send is switched off until Meta approves it.
          </p>
        </div>
      )}
    </CardContent></Card>
  );
}
