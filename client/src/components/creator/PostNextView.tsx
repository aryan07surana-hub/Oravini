import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, ExternalLink, AlertTriangle, CheckCircle2, Sparkles, ArrowLeft, Info, PenLine } from "lucide-react";
import type { Platform, TargetFormat } from "@shared/creatorEvidence";
import { DRAFT_LIMITS, formatsOf, platformForFormat, missingForReady } from "@shared/creatorEvidence";
import { useCreatorApi, useCreatorNav, errMsg, postNextPath, PLATFORM_LABEL, FORMAT_LABEL, type Draft, type DraftEdit, type IdeaRow, type PlatformFilter } from "@/lib/creatorApi";
import { PlatformIcon } from "./BreakoutsSection";
import LeadPanel, { OnBlueTabs } from "./LeadPanel";

type Form = Required<DraftEdit>;
const toForm = (d: Draft): Form => ({ angle: d.angle, targetFormat: d.targetFormat, editPlan: d.editPlan, reelHook: d.reelHook, reelCaption: d.reelCaption, shortHook: d.shortHook, shortTitle: d.shortTitle });
const same = (a: Form, b: Form) => (Object.keys(a) as (keyof Form)[]).every((k) => a[k] === b[k]);

const STEPS: Array<{ title: string; help: string }> = [
  { title: "Choose an idea", help: "Pick an evidence-backed idea or start from scratch." },
  { title: "Edit the draft", help: "Write the plan and variants, then save." },
  { title: "Ready to record", help: "Shown only after the server confirms your save." },
  { title: "Post & link", help: "Post it yourself, then paste the live link so Tracking can measure it." },
];
function NextSteps({ current }: { current: number }) {
  return (
    <ol className="space-y-2" data-testid="steps" aria-label="Progress">
      {STEPS.map((s, i) => (
        <li key={s.title} aria-current={i === current ? "step" : undefined} className="flex gap-2 text-xs">
          <span className={`mt-0.5 w-4 h-4 rounded-full text-[10px] flex items-center justify-center shrink-0 ${i < current ? "bg-emerald-500 text-white" : i === current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{i < current ? "✓" : i + 1}</span>
          <span><span className={i === current ? "font-bold text-foreground" : i < current ? "text-emerald-600" : "text-muted-foreground"}>{s.title}</span>{i === current && <span className="block text-muted-foreground">{s.help}</span>}</span>
        </li>
      ))}
    </ol>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block text-xs font-medium">{label}{hint && <span className="text-muted-foreground font-normal"> · {hint}</span>}{children}</label>;
}
const Card = ({ children, className = "", ...rest }: React.HTMLAttributes<HTMLDivElement> & { "data-testid"?: string }) => <div className={`rounded-2xl border border-border bg-card p-4 ${className}`} {...rest}>{children}</div>;

// ── Feed ──────────────────────────────────────────────────────────────────────
function Feed() {
  const api = useCreatorApi(); const nav = useCreatorNav();
  const [filter, setFilter] = useState<PlatformFilter>("all");
  const [showAllMissing, setShowAllMissing] = useState(false);
  const ideas = useQuery({ queryKey: ["creator-ideas", filter], queryFn: () => api.ideas(filter) });
  const drafts = useQuery({ queryKey: ["creator-drafts"], queryFn: () => api.drafts() });
  const start = useMutation({ mutationFn: (body: Record<string, unknown>) => api.createDraft(body), onSuccess: (d) => nav.go(postNextPath(d.id)) });
  const [pending, setPending] = useState<string | null>(null);
  const run = (key: string, body: Record<string, unknown>) => { setPending(key); start.mutate(body); };
  const missing = ideas.data?.insufficient ?? [];
  const open = (drafts.data ?? []).filter((d) => d.status !== "published").slice(0, 5);

  return (
    <div className="space-y-4">
      <LeadPanel icon={<PenLine className="w-5 h-5" />} title="Post Next" subtitle="Ideas backed by real numbers, then a draft you record and post yourself.">
        <OnBlueTabs value={filter} onChange={setFilter} testPrefix="ideas-filter" options={[{ id: "all", label: "All" }, { id: "instagram", label: "Instagram" }, { id: "youtube", label: "YouTube" }]} />
      </LeadPanel>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-3" data-testid="col-ideas">
          {ideas.isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
          {ideas.isError && <p role="alert" className="text-xs text-destructive">Couldn't load ideas: {errMsg(ideas.error)} <button className="underline" onClick={() => ideas.refetch()}>Retry</button></p>}
          {ideas.data && ideas.data.ideas.length === 0 && (
            <div className="rounded-2xl bg-muted/30 border border-dashed border-border p-4 text-xs text-muted-foreground flex gap-2" data-testid="empty-ideas">
              <Info className="w-4 h-4 shrink-0 mt-0.5" /><p>No evidence-backed ideas yet for {filter === "all" ? "any platform" : PLATFORM_LABEL[filter]}. You can still <b className="text-foreground">start from scratch</b>; the reasons are on the right.</p>
            </div>
          )}
          <ul className="grid gap-3" data-testid="list-ideas">
            {ideas.data?.ideas.map((i: IdeaRow) => (
              <li key={i.key} className="rounded-2xl border border-border bg-card p-4 flex gap-3 items-start" data-testid={`idea-${i.source}`}>
                <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0"><PlatformIcon p={i.platform} className="w-4 h-4" /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground" data-testid="idea-source">Competitor Study · {PLATFORM_LABEL[i.platform]}</p>
                  <p className="text-sm font-semibold text-foreground break-words">{i.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5" data-testid="idea-why">{i.why}</p>
                  {i.sourceUrl && <a href={i.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline mt-1"><ExternalLink className="w-3 h-3" />Source</a>}
                </div>
                <Button size="sm" disabled={start.isPending} onClick={() => run(i.key, i.adapt)} data-testid="button-adapt-idea">
                  {pending === i.key && start.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}Adapt
                </Button>
              </li>
            ))}
          </ul>
          {start.isError && <p role="alert" data-testid="text-start-error" className="text-xs text-destructive">Couldn't start the draft: {errMsg(start.error)} Nothing was created — try again.</p>}
        </div>
        <aside className="space-y-3 self-start" data-testid="col-helpers">
          <Card>
            <p className="text-sm font-bold">Have your own idea?</p>
            <p className="text-xs text-muted-foreground mt-0.5 mb-2">Skip the feed. The Content Ideas generator is still on the other tab.</p>
            <Button size="sm" variant="outline" disabled={start.isPending} data-testid="button-scratch" onClick={() => run("scratch", { sourceKind: "scratch", targetFormat: filter === "youtube" ? "short" : "reel" })}>
              {pending === "scratch" && start.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}Start from scratch
            </Button>
          </Card>
          {open.length > 0 && (
            <Card data-testid="list-open-drafts"><p className="text-sm font-bold mb-1.5">Continue a draft</p>
              <ul className="space-y-1">{open.map((d) => (
                <li key={d.id}><button className="text-xs text-primary hover:underline text-left" onClick={() => nav.go(postNextPath(d.id))}>{d.angle || "Untitled draft"} <span className="text-muted-foreground">· {FORMAT_LABEL[d.targetFormat]} · {d.readyAt ? "Ready to record" : "Draft"}</span></button></li>))}</ul></Card>
          )}
          {missing.length > 0 && (
            <Card data-testid="list-insufficient"><p className="text-sm font-bold mb-1.5">Why some ideas aren't here</p>
              <ul className="space-y-1.5 text-xs text-muted-foreground list-disc ml-4">{(showAllMissing ? missing : missing.slice(0, 2)).map((m, n) => <li key={n}>{m.source === "competitor" ? "Competitor Study" : "Your Tracking"} · {PLATFORM_LABEL[m.platform]}: {m.reason}</li>)}</ul>
              {missing.length > 2 && <button className="text-xs underline mt-1.5" onClick={() => setShowAllMissing((v) => !v)}>{showAllMissing ? "Show less" : `Show ${missing.length - 2} more`}</button>}
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}

// ── Draft editor ──────────────────────────────────────────────────────────────
function Editor({ id }: { id: string }) {
  const api = useCreatorApi(); const nav = useCreatorNav(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ["creator-draft", id], queryFn: () => api.getDraft(id) });
  const [saved, setSaved] = useState<Draft | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { if (q.data && !saved) { setSaved(q.data); setForm(toForm(q.data)); } }, [q.data, saved]);

  const dirty = !!(saved && form && !same(form, toForm(saved)));
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const commit = (d: Draft) => { setSaved(d); qc.invalidateQueries({ queryKey: ["creator-drafts"] }); };
  // A failed save never touches `form`; `saved` (what the server has) only changes on success.
  const save = useMutation({ mutationFn: () => api.saveDraft(id, form!), onSuccess: (d) => { commit(d); setNote(null); } });
  const ready = useMutation({
    mutationFn: async () => { const d = await api.saveDraft(id, form!); commit(d); return api.markReady(id); },
    onSuccess: (d) => { commit(d); setNote(null); },
  });
  const write = useMutation({ mutationFn: () => api.writeDraft(id), onSuccess: ({ proposal }) => { setForm((f) => ({ ...f!, ...proposal })); setNote("AI proposal loaded into the fields below. It is not saved until you press Save."); } });

  const miss = useMemo(() => (form ? missingForReady(form) : []), [form]);
  if (q.isLoading || !form || !saved) return q.isError ? <p role="alert" className="text-sm text-destructive">Couldn't load this draft: {errMsg(q.error)} <button className="underline" onClick={() => q.refetch()}>Retry</button></p> : <Loader2 className="w-4 h-4 animate-spin" />;

  const set = (k: keyof Form, v: string) => { setForm({ ...form, [k]: v } as Form); };
  const fm = formatsOf(form.targetFormat);
  const isReady = !!saved.readyAt && !dirty; // Ready is only ever shown for what the server has saved
  const allAttached = fm.every((f) => saved.livePosts.some((l) => l.platform === platformForFormat(f)));
  const step = allAttached ? 3 : isReady ? 2 : 1;
  const locked = saved.livePosts.length > 0;
  const failure = ready.isError ? { kind: "ready" as const, e: ready.error } : save.isError ? { kind: "save" as const, e: save.error } : null;
  const busy = save.isPending || ready.isPending;

  return (
    <div className="space-y-4" data-testid="editor">
      <LeadPanel icon={<PenLine className="w-5 h-5" />} title="Your draft" subtitle={`${FORMAT_LABEL[form.targetFormat]} · ${saved.sourceKind === "scratch" ? "from scratch" : "adapted from Competitor Study"}`}>
        <button className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: "#fff" }} data-testid="button-back"
          onClick={() => { if (!dirty || window.confirm("You have unsaved edits. Leave without saving?")) nav.go(postNextPath()); }}><ArrowLeft className="w-3.5 h-3.5" />All ideas</button>
      </LeadPanel>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <div className="space-y-4" data-testid="col-draft">
          <Card className="space-y-3">
            <Field label="Your original angle"><Textarea value={form.angle} maxLength={DRAFT_LIMITS.angle} rows={2} onChange={(e) => set("angle", e.target.value)} className="mt-1 text-sm" data-testid="input-angle" /></Field>
            <div className="flex items-center gap-2" role="radiogroup" aria-label="Format">
              {(["reel", "short", "both"] as TargetFormat[]).map((f) => (
                <button key={f} role="radio" aria-checked={form.targetFormat === f} disabled={locked} data-testid={`format-${f}`} onClick={() => set("targetFormat", f)}
                  className={`px-3 py-1 text-xs font-semibold rounded-full border disabled:opacity-50 ${form.targetFormat === f ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}>{FORMAT_LABEL[f]}</button>
              ))}
            </div>
          </Card>
          <Card data-testid="block-plan">
            <Field label="Core edit / recording plan" hint={form.targetFormat === "both" ? "one plan shared by the Reel and the Short" : "shots, order, on-screen text, cuts"}>
              <Textarea value={form.editPlan} maxLength={DRAFT_LIMITS.editPlan} rows={6} onChange={(e) => set("editPlan", e.target.value)} className="mt-1 text-sm" data-testid="input-plan" />
            </Field>
          </Card>
          <div className={`grid gap-4 ${fm.length === 2 ? "md:grid-cols-2" : ""}`} data-testid="variants">
            {fm.includes("reel") && (
              <Card className="space-y-3" data-testid="block-reel"><p className="text-xs font-bold flex items-center gap-1.5"><PlatformIcon p="instagram" />Instagram Reel</p>
                <Field label="Reel hook"><Input value={form.reelHook} maxLength={DRAFT_LIMITS.hook} onChange={(e) => set("reelHook", e.target.value)} className="mt-1" data-testid="input-reel-hook" /></Field>
                <Field label="Reel caption"><Textarea value={form.reelCaption} maxLength={DRAFT_LIMITS.caption} rows={4} onChange={(e) => set("reelCaption", e.target.value)} className="mt-1 text-sm" data-testid="input-reel-caption" /></Field></Card>
            )}
            {fm.includes("short") && (
              <Card className="space-y-3" data-testid="block-short"><p className="text-xs font-bold flex items-center gap-1.5"><PlatformIcon p="youtube" />YouTube Short</p>
                <Field label="Short hook"><Input value={form.shortHook} maxLength={DRAFT_LIMITS.hook} onChange={(e) => set("shortHook", e.target.value)} className="mt-1" data-testid="input-short-hook" /></Field>
                <Field label="Short title" hint={`${form.shortTitle.length}/${DRAFT_LIMITS.title}`}><Input value={form.shortTitle} maxLength={DRAFT_LIMITS.title} onChange={(e) => set("shortTitle", e.target.value)} className="mt-1" data-testid="input-short-title" /></Field>
                <p className="text-[11px] text-muted-foreground" data-testid="text-short-note">Competitor Short data isn't available, so this Short has no competitor stats. You'll link it in Tracking yourself after posting.</p></Card>
            )}
          </div>

          {note && <p className="text-xs text-muted-foreground flex items-center gap-1" data-testid="text-note"><Sparkles className="w-3.5 h-3.5" />{note}</p>}
          {write.isError && <p role="alert" data-testid="text-write-error" className="text-xs text-destructive">{errMsg(write.error)}</p>}
          {failure && (
            <div role="alert" data-testid="banner-save-error" className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-xs flex gap-2 items-start">
              <AlertTriangle className="w-4 h-4 text-destructive shrink-0" />
              <div className="flex-1"><p className="font-semibold text-destructive">{failure.kind === "ready" ? "Couldn't finish marking this Ready to record." : "Couldn't save."}</p>
                <p className="text-muted-foreground">{errMsg(failure.e)} Your edits are still here and nothing was lost. {failure.kind === "ready" ? "It is not marked Ready." : "They are not saved yet."}</p></div>
              <Button size="sm" variant="outline" data-testid="button-retry" disabled={busy} onClick={() => (failure.kind === "ready" ? ready.mutate() : save.mutate())}>Retry</Button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => write.mutate()} disabled={write.isPending || busy || locked} data-testid="button-write" title="Uses credits like script generation">{write.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Sparkles className="w-3.5 h-3.5 mr-1" />}Write draft</Button>
            <Button size="sm" onClick={() => save.mutate()} disabled={!dirty || busy} data-testid="button-save">{save.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}{dirty ? "Save" : "Saved"}</Button>
            {!isReady && <Button size="sm" variant="secondary" onClick={() => ready.mutate()} disabled={busy || miss.length > 0} data-testid="button-ready" title={miss.length ? `Still needed: ${miss.join(", ")}` : undefined}>{ready.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}Save &amp; mark Ready to record</Button>}
            {isReady && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600" data-testid="badge-ready"><CheckCircle2 className="w-4 h-4" />Ready to record</span>}
            {dirty && <span className="text-xs text-amber-600" data-testid="text-unsaved">Unsaved edits</span>}
          </div>
          {!isReady && miss.length > 0 && <p className="text-xs text-muted-foreground" data-testid="text-missing">To mark Ready, still needed: {miss.join(", ")}.</p>}
        </div>

        <aside className="space-y-4 self-start lg:sticky lg:top-4" data-testid="col-side">
          {saved.sourceKind !== "scratch" && (
            <Card data-testid="source-box"><p className="font-bold uppercase tracking-wide text-[10px] text-muted-foreground mb-1">Source evidence · Competitor Study</p>
              {saved.sourceRef?.summary && <p className="text-xs">{saved.sourceRef.summary}</p>}
              {saved.sourceUrl && <a href={saved.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline break-all mt-1"><ExternalLink className="w-3 h-3 shrink-0" />{saved.sourceUrl}</a>}</Card>
          )}
          <Card><p className="text-sm font-bold mb-2">Next steps</p><NextSteps current={step} /></Card>
          {isReady && <Publish draft={saved} onDone={commit} />}
        </aside>
      </div>
    </div>
  );
}

function Publish({ draft, onDone }: { draft: Draft; onDone: (d: Draft) => void }) {
  const nav = useCreatorNav();
  const plats = formatsOf(draft.targetFormat).map(platformForFormat);
  return (
    <Card className="space-y-3" data-testid="section-publish">
      <h3 className="text-sm font-bold">Record, post manually, then link it</h3>
      <p className="text-xs text-muted-foreground">Oravini doesn't post for you. The link and date are what you enter; Tracking measures the post after you add it.</p>
      {plats.map((p) => <AttachRow key={p} draft={draft} platform={p} onDone={onDone} onOpen={(path) => nav.go(path)} />)}
    </Card>
  );
}

function AttachRow({ draft, platform, onDone, onOpen }: { draft: Draft; platform: Platform; onDone: (d: Draft) => void; onOpen: (p: string) => void }) {
  const api = useCreatorApi();
  const existing = draft.livePosts.find((l) => l.platform === platform);
  const [url, setUrl] = useState(""); const [date, setDate] = useState("");
  const m = useMutation({ mutationFn: () => api.attachLive(draft.id, { platform, url: url.trim(), postedAt: `${date}T00:00:00.000Z` }), onSuccess: (d) => onDone(d) });
  const path = platform === "instagram" ? "/tracking/content/instagram" : "/tracking/content/youtube";
  if (existing) return (
    <div className="text-xs space-y-1" data-testid={`attached-${platform}`}><p className="flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-600" />{PLATFORM_LABEL[platform]} linked</p>
      <a href={existing.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline break-all block">{existing.url}</a>
      <a href={path} onClick={(e) => { e.preventDefault(); onOpen(path); }} className="font-semibold text-primary hover:underline" data-testid={`link-tracking-${platform}`}>Open {PLATFORM_LABEL[platform]} Tracking →</a></div>
  );
  return (
    <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); if (url.trim() && date) m.mutate(); }} data-testid={`attach-${platform}`}>
      <p className="text-xs font-semibold flex items-center gap-1"><PlatformIcon p={platform} />{PLATFORM_LABEL[platform]} live link</p>
      <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={platform === "instagram" ? "https://www.instagram.com/reel/…" : "https://www.youtube.com/shorts/…"} className="h-9" data-testid={`input-live-${platform}`} />
      <div className="flex gap-2">
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9" aria-label="Date posted" data-testid={`input-date-${platform}`} />
        <Button type="submit" size="sm" disabled={!url.trim() || !date || m.isPending} data-testid={`button-attach-${platform}`}>{m.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}{m.isError ? "Retry" : "Add to Tracking"}</Button>
      </div>
      {m.isError && <p role="alert" className="text-xs text-destructive" data-testid={`text-attach-error-${platform}`}>{errMsg(m.error)} Your link is still here — fix it or retry.</p>}
    </form>
  );
}

export default function PostNextView() {
  const nav = useCreatorNav();
  const id = nav.draftId();
  return <div data-testid="post-next">{id ? <Editor key={id} id={id} /> : <Feed />}</div>;
}
