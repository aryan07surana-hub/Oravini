import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import ClientLayout from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Film, Youtube, CheckCircle, AlertTriangle } from "lucide-react";

type Item = {
  id: string; position: number; title: string; start_seconds: string; end_seconds: string; clip_url: string | null;
  hook: string | null; caption: string | null; status: string; scheduled_at: string | null; error: string | null; captions: boolean | null;
};
type Batch = { batch: { id: string; status: string; source_label: string }; items: Item[] };

const LABEL: Record<string, string> = { draft: "Draft", rendering: "Rendering…", scheduled: "Scheduled", failed: "Failed" };

function ItemCard({ it, locked }: { it: Item; locked: boolean }) {
  const qc = useQueryClient();
  const [hook, setHook] = useState(it.hook ?? "");
  const [caption, setCaption] = useState(it.caption ?? "");
  useEffect(() => { setHook(it.hook ?? ""); setCaption(it.caption ?? ""); }, [it.id]); // keep local edits across polls
  const save = useMutation({
    mutationFn: () => apiRequest("PATCH", `/api/clip-pipeline/items/${it.id}`, { hook, caption }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/clip-pipeline/batch"] }),
  });
  const dirty = hook !== (it.hook ?? "") || caption !== (it.caption ?? "");
  return (
    <div className="rounded-xl border border-border bg-card p-4 flex gap-4" data-testid={`clip-item-${it.position}`}>
      <div className="w-28 flex-shrink-0">
        {it.clip_url ? (
          <video src={it.clip_url} controls preload="metadata" className="w-28 aspect-[9/16] rounded-lg bg-black object-cover" />
        ) : (
          <div className="w-28 aspect-[9/16] rounded-lg bg-muted flex items-center justify-center text-muted-foreground">
            {it.status === "rendering" ? <Loader2 className="w-5 h-5 animate-spin" /> : <Film className="w-5 h-5" />}
          </div>
        )}
      </div>
      <div className="flex-1 min-w-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold truncate">{it.title}</p>
          <span className="text-[11px] text-muted-foreground flex items-center gap-1"><Youtube className="w-3 h-3" /> {LABEL[it.status] ?? it.status}</span>
        </div>
        <Input value={hook} onChange={(e) => setHook(e.target.value)} disabled={locked} placeholder="Hook (becomes the Short's title)" maxLength={92} />
        <Textarea value={caption} onChange={(e) => setCaption(e.target.value)} disabled={locked} placeholder="Caption / description" rows={2} />
        {it.error && <p className="text-xs text-red-400 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> {it.error}</p>}
        {it.captions === false && <p className="text-[11px] text-yellow-400">Rendered without burned-in captions on this server.</p>}
        {it.scheduled_at && <p className="text-[11px] text-green-400 flex items-center gap-1"><CheckCircle className="w-3 h-3" /> Posts {new Date(it.scheduled_at).toLocaleString()}</p>}
        {!locked && dirty && <Button size="sm" variant="outline" onClick={() => save.mutate()} disabled={save.isPending}>Save edits</Button>}
      </div>
    </div>
  );
}

export default function ClipAutopost() {
  const id = new URLSearchParams(window.location.search).get("batch");
  const { toast } = useToast();
  const qc = useQueryClient();
  const key = ["/api/clip-pipeline/batch", id];
  const q = useQuery<Batch>({
    queryKey: key, enabled: !!id,
    queryFn: () => apiRequest("GET", `/api/clip-pipeline/batches/${id}`),
    refetchInterval: (query) => ((query.state.data as Batch | undefined)?.items.some((i) => i.status === "rendering") ? 3000 : false),
    retry: false,
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ["/api/clip-pipeline/batch"] }); };
  const render = useMutation({
    mutationFn: () => apiRequest("POST", `/api/clip-pipeline/batches/${id}/render`, {}),
    onSuccess: refresh, onError: (e: any) => toast({ title: "Could not start rendering", description: e.message, variant: "destructive" }),
  });
  const approve = useMutation({
    mutationFn: () => apiRequest("POST", `/api/clip-pipeline/batches/${id}/approve`, {}),
    onSuccess: (r: any) => { refresh(); toast({ title: `${r.scheduled} clips scheduled`, description: r.failed ? `${r.failed} failed, see the cards.` : "They post to YouTube on the times shown." }); },
    onError: (e: any) => toast({ title: "Could not schedule", description: e.message, variant: "destructive" }),
  });

  const data = q.data;
  const items = data?.items ?? [];
  const approved = data?.batch.status === "approved";
  const rendering = items.some((i) => i.status === "rendering");
  const needRender = items.some((i) => !i.clip_url && i.status === "draft");
  const ready = !approved && !rendering && !needRender && items.length > 0;

  return (
    <ClientLayout>
      <div className="max-w-3xl mx-auto p-6 space-y-5">
        <div>
          <h1 className="text-xl font-black">Auto-post clips</h1>
          <p className="text-sm text-muted-foreground">Review every clip, then approve. Nothing posts until you click Approve.</p>
        </div>
        {!id && <p className="text-sm text-muted-foreground">Open this from Clip Finder after analysing an uploaded video.</p>}
        {q.isLoading && <Loader2 className="w-5 h-5 animate-spin" />}
        {q.isError && <p className="text-sm text-red-400">Could not load this batch. Auto-posting may not be enabled yet.</p>}
        {data && (
          <>
            <div className="flex items-center gap-2 flex-wrap">
              {needRender && !approved && <Button onClick={() => render.mutate()} disabled={render.isPending || rendering}>Render {items.filter((i) => !i.clip_url).length} clips</Button>}
              {ready && <Button onClick={() => approve.mutate()} disabled={approve.isPending}>Approve and schedule to YouTube</Button>}
              {rendering && <span className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Rendering, this takes a minute per clip</span>}
              {approved && <span className="text-sm text-green-400">Approved</span>}
            </div>
            <div className="space-y-3">{items.map((it) => <ItemCard key={it.id} it={it} locked={approved || rendering} />)}</div>
          </>
        )}
      </div>
    </ClientLayout>
  );
}
