// /ai-coach — Mochi-style coach chat: thread sidebar, streamed markdown answers, recipe cards.
// Talks only to /api/coach-chat/* (server/routes/coach-chat.ts). Credits: 2 per message or recipe run.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ClientLayout from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest, ApiError } from "@/lib/queryClient";
import {
  Sparkles, Plus, Send, Square, Copy, Check, Pencil, Trash2, MessageSquare, X, AlertCircle, Zap, Gauge, CalendarClock, Repeat,
} from "lucide-react";
import { renderMarkdown } from "./coachMarkdown";
import { scoreArmedReducer } from "./coachScoreMode";

const BLUE = "#2e78ef";
const API = "/api/coach-chat";
const COST = 2;

type Thread = { id: string; title: string; updated_at: string };
type Msg = { id: string; role: "user" | "assistant"; content: string; error?: boolean; credits?: boolean; streaming?: boolean };
type Recipe = { id: string; slug: string | null; title: string; description: string; prompt: string; cadence: "one_time" | "monthly"; custom: boolean; monthly_enabled: boolean };

const uid = () => Math.random().toString(36).slice(2);
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function CopyButton({ text, label = "Copy", testId }: { text: string; label?: string; testId?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); } catch { /* clipboard blocked */ } }}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2e78ef]"
      aria-label={done ? "Copied" : label}
    >
      {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      <span>{done ? "Copied" : label}</span>
    </button>
  );
}

function Bubble({ m }: { m: Msg }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end" data-testid="msg-user">
        <div className="max-w-[85%] select-text whitespace-pre-wrap break-words rounded-2xl rounded-br-md px-4 py-2.5 text-sm text-white shadow-sm" style={{ background: BLUE }}>{m.content}</div>
      </div>
    );
  }
  return (
    <div className="flex gap-3" data-testid="msg-assistant">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white" style={{ background: BLUE }} aria-hidden><Sparkles className="h-4 w-4" /></div>
      <div className="min-w-0 max-w-[92%] flex-1">
        <div className={`select-text rounded-2xl rounded-tl-md border bg-white px-4 py-3 text-sm leading-relaxed text-slate-800 shadow-sm ${m.error ? "border-red-200 bg-red-50" : "border-slate-200"}`}>
          {m.error && <div className="mb-1 flex items-center gap-1.5 font-medium text-red-700"><AlertCircle className="h-4 w-4" />Couldn't finish</div>}
          {m.content ? renderMarkdown(m.content) : <TypingDots />}
          {m.streaming && m.content && <span className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 bg-slate-400 motion-safe:animate-pulse" aria-hidden />}
          {m.credits && (
            <div className="mt-3"><Link href="/credits"><Button size="sm" data-testid="button-topup" style={{ background: BLUE }}><Zap className="mr-1.5 h-3.5 w-3.5" />Get more credits</Button></Link></div>
          )}
        </div>
        {!m.streaming && m.content && !m.error && !m.credits && <div className="mt-1 pl-1"><CopyButton text={m.content} label="Copy answer" testId="button-copy-answer" /></div>}
      </div>
    </div>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1 py-1" role="status" aria-label="Coach is thinking">
      {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 rounded-full bg-slate-400 motion-safe:animate-bounce" style={{ animationDelay: `${i * 120}ms` }} />)}
    </span>
  );
}

export default function CoachChat() {
  const qc = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [newRecipe, setNewRecipe] = useState(false);
  const [rTitle, setRTitle] = useState("");
  const [rPrompt, setRPrompt] = useState("");
  const [recipeErr, setRecipeErr] = useState("");
  const [notice, setNotice] = useState("");
  const [scoreNext, dispatchScore] = useReducer(scoreArmedReducer, false);
  const abortRef = useRef<AbortController | null>(null);
  const skipLoad = useRef<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const textarea = useRef<HTMLTextAreaElement>(null);

  const threadsQ = useQuery<{ threads: Thread[]; limit: number }>({ queryKey: [API + "/threads"] });
  const recipesQ = useQuery<{ recipes: Recipe[] }>({ queryKey: [API + "/recipes"] });
  const threads = threadsQ.data?.threads ?? [];
  const limit = threadsQ.data?.limit ?? 50;
  const recipes = recipesQ.data?.recipes ?? [];
  const active = threads.find((t) => t.id === activeId);

  // Load a thread's messages when it is selected (skipped for a thread we just created while sending).
  useEffect(() => {
    if (!activeId) { setMessages([]); return; }
    if (skipLoad.current === activeId) { skipLoad.current = null; return; }
    let dead = false;
    setLoadingMsgs(true);
    apiRequest("GET", `${API}/threads/${activeId}/messages`)
      .then((d) => { if (!dead) setMessages((d.messages as any[]).map((m) => ({ id: m.id, role: m.role, content: m.content }))); })
      .catch(() => { if (!dead) setNotice("Couldn't load that chat."); })
      .finally(() => { if (!dead) setLoadingMsgs(false); });
    return () => { dead = true; };
  }, [activeId]);

  // Keep the newest text in view unless the reader scrolled up.
  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTo({ top: el.scrollHeight, behavior: reducedMotion() ? "auto" : "smooth" });
  }, [messages]);

  useEffect(() => { const el = textarea.current; if (el) { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 168) + "px"; } }, [input]);

  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: [API + "/threads"] }), [qc]);

  const patchLast = (fn: (m: Msg) => Msg) => setMessages((ms) => ms.map((m, i) => (i === ms.length - 1 ? fn(m) : m)));

  async function ensureThread(): Promise<string | null> {
    if (activeId) return activeId;
    try {
      const d = await apiRequest("POST", `${API}/threads`);
      skipLoad.current = d.thread.id;
      refresh();
      setActiveId(d.thread.id);
      return d.thread.id;
    } catch (e: any) {
      setNotice(e instanceof ApiError && e.data?.code === "thread_limit" ? e.message : "Couldn't start a new chat. Try again.");
      return null;
    }
  }

  async function send(text: string, opts: { recipeSlug?: string | null; mode?: "score" } = {}) {
    const message = text.trim();
    if (!message || busy) return;
    dispatchScore("send"); // any send (typed or a recipe card) uses up the armed Score flag
    setNotice("");
    setBusy(true);
    const tid = await ensureThread();
    if (!tid) { setBusy(false); return; }
    setInput("");
    stick.current = true;
    setMessages((ms) => [...ms, { id: uid(), role: "user", content: message }, { id: uid(), role: "assistant", content: "", streaming: true }]);
    const ctl = new AbortController();
    abortRef.current = ctl;
    try {
      const r = await fetch(`${API}/threads/${tid}/stream`, {
        method: "POST", credentials: "include", signal: ctl.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, recipeSlug: opts.recipeSlug ?? null, mode: opts.mode }),
      });
      if (!r.ok || !r.body) {
        let data: any = {}; try { data = await r.json(); } catch { /* not json */ }
        if (r.status === 402) window.dispatchEvent(new CustomEvent("oravini:credits-exhausted", { detail: data }));
        patchLast((m) => ({ ...m, streaming: false, error: r.status !== 402, credits: r.status === 402, content: data.message || "Something went wrong. Please try again." }));
        return;
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let sawDone = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          let ev: any; try { ev = JSON.parse(line.slice(6)); } catch { continue; }
          if (ev.t) patchLast((m) => ({ ...m, content: m.content + ev.t }));
          else if (ev.error) patchLast((m) => ({ ...m, streaming: false, error: true, content: m.content ? m.content + "\n\n" + ev.error : ev.error }));
          else if (ev.done) { sawDone = true; patchLast((m) => ({ ...m, streaming: false })); }
        }
      }
      if (!sawDone) patchLast((m) => ({ ...m, streaming: false }));
    } catch (e: any) {
      if (e?.name === "AbortError") patchLast((m) => ({ ...m, streaming: false, content: m.content || "Stopped." }));
      else patchLast((m) => ({ ...m, streaming: false, error: true, content: "Connection lost. Please try again." }));
    } finally {
      abortRef.current = null;
      setBusy(false);
      refresh();
    }
  }

  const newChat = () => { dispatchScore("new_chat"); abortRef.current?.abort(); setActiveId(null); setMessages([]); setInput(""); setDrawer(false); setNotice(""); textarea.current?.focus(); };
  const pick = (id: string) => { if (busy) return; setActiveId(id); setDrawer(false); setNotice(""); };

  async function saveRename(id: string) {
    const title = renameVal.trim();
    setRenaming(null);
    if (!title) return;
    try { await apiRequest("PATCH", `${API}/threads/${id}`, { title }); refresh(); } catch { setNotice("Couldn't rename that chat."); }
  }

  async function del(id: string) {
    setConfirmDel(null);
    try {
      await apiRequest("DELETE", `${API}/threads/${id}`);
      if (id === activeId) { setActiveId(null); setMessages([]); }
      refresh();
    } catch { setNotice("Couldn't delete that chat."); }
  }

  async function saveRecipe() {
    setRecipeErr("");
    try {
      await apiRequest("POST", `${API}/recipes`, { title: rTitle, prompt: rPrompt });
      setNewRecipe(false); setRTitle(""); setRPrompt("");
      qc.invalidateQueries({ queryKey: [API + "/recipes"] });
    } catch (e: any) { setRecipeErr(e?.message || "Couldn't save the recipe."); }
  }

  async function toggleMonthly(r: Recipe, enabled: boolean) {
    qc.setQueryData<{ recipes: Recipe[] }>([API + "/recipes"], (d) => d && { recipes: d.recipes.map((x) => (x.id === r.id ? { ...x, monthly_enabled: enabled } : x)) });
    try { await apiRequest("PUT", `${API}/recipes/${r.id}/monthly`, { enabled }); }
    catch { qc.invalidateQueries({ queryKey: [API + "/recipes"] }); setNotice("Couldn't update the monthly run."); }
  }

  async function removeRecipe(r: Recipe) {
    try { await apiRequest("DELETE", `${API}/recipes/${r.id}`); qc.invalidateQueries({ queryKey: [API + "/recipes"] }); } catch { setNotice("Couldn't delete that recipe."); }
  }

  const empty = !activeId && messages.length === 0;
  const onScroll = () => { const el = scroller.current; if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; };
  const canSend = input.trim().length > 0 && !busy;

  const sidebar = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center gap-2 p-3">
        <Button onClick={newChat} className="flex-1 justify-start gap-2" style={{ background: BLUE }} data-testid="button-new-chat"><Plus className="h-4 w-4" />New chat</Button>
        <button className="rounded-md p-2 text-slate-500 hover:bg-slate-100 lg:hidden" onClick={() => setDrawer(false)} aria-label="Close chats"><X className="h-5 w-5" /></button>
      </div>
      <div className="px-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Chats {threads.length > 0 && <span className="font-normal normal-case tracking-normal">· {threads.length}/{limit}</span>}</div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3" aria-label="Chat threads" data-testid="thread-list">
        {threadsQ.isLoading && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="mx-1 my-1.5 h-9 rounded-lg" />)}
        {!threadsQ.isLoading && threads.length === 0 && <p className="px-3 py-6 text-center text-xs text-slate-400">No chats yet. Ask the coach anything to start one.</p>}
        {threads.map((t) => (
          <div key={t.id} className={`group relative rounded-lg ${t.id === activeId ? "bg-[#eef4fe]" : "hover:bg-slate-50"}`} data-testid="thread-item">
            {renaming === t.id ? (
              <Input autoFocus value={renameVal} maxLength={80} onChange={(e) => setRenameVal(e.target.value)} onBlur={() => saveRename(t.id)}
                onKeyDown={(e) => { if (e.key === "Enter") saveRename(t.id); if (e.key === "Escape") setRenaming(null); }} className="h-9 text-sm" aria-label="Chat name" data-testid="input-rename" />
            ) : confirmDel === t.id ? (
              <div className="flex items-center gap-1 px-3 py-2 text-xs"><span className="flex-1 text-slate-600">Delete this chat?</span>
                <Button size="sm" variant="destructive" className="h-7 px-2" onClick={() => del(t.id)} data-testid="button-confirm-delete">Delete</Button>
                <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setConfirmDel(null)}>Keep</Button></div>
            ) : (
              <>
                <button onClick={() => pick(t.id)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 pr-16 text-left text-sm text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2e78ef]" aria-current={t.id === activeId}>
                  <MessageSquare className="h-4 w-4 shrink-0 text-slate-400" /><span className="truncate">{t.title}</span>
                </button>
                <div className="absolute right-1 top-1/2 flex -translate-y-1/2 gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-lg:opacity-100">
                  <button className="rounded p-1.5 text-slate-400 hover:bg-white hover:text-slate-700" aria-label={`Rename ${t.title}`} data-testid="button-rename" onClick={() => { setRenaming(t.id); setRenameVal(t.title); }}><Pencil className="h-3.5 w-3.5" /></button>
                  <button className="rounded p-1.5 text-slate-400 hover:bg-white hover:text-red-600" aria-label={`Delete ${t.title}`} data-testid="button-delete" onClick={() => setConfirmDel(t.id)}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </>
            )}
          </div>
        ))}
      </nav>
    </div>
  );

  const recipeRow = useMemo(() => (
    <div className="mx-auto w-full max-w-3xl px-3 sm:px-4">
      <div className="mb-1.5 flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Recipes</span>
        <span className="text-[11px] text-slate-400">{COST} credits per run</span>
      </div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2" data-testid="recipe-row" role="list">
        {recipesQ.isLoading && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[88px] w-48 shrink-0 rounded-xl" />)}
        {recipes.map((r) => (
          <div key={r.id} role="listitem" className="group relative w-52 shrink-0" data-testid="recipe-card">
            <button disabled={busy} onClick={() => send(r.prompt, { recipeSlug: r.slug ?? `custom:${r.id}` })}
              className="flex h-full w-full flex-col items-start gap-1 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition-colors hover:border-[#2e78ef]/50 hover:bg-[#f5f9ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2e78ef] disabled:opacity-50">
              <span className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold" style={r.cadence === "monthly" ? { background: "#eef4fe", color: BLUE } : { background: "#f1f5f9", color: "#64748b" }}>
                {r.cadence === "monthly" ? <CalendarClock className="h-3 w-3" /> : <Repeat className="h-3 w-3" />}{r.cadence === "monthly" ? "Monthly" : "One-time"}
              </span>
              <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-slate-800">{r.title}</span>
              <span className="line-clamp-2 text-[11px] leading-snug text-slate-500">{r.description || "Custom recipe"}</span>
            </button>
            {r.custom && <button onClick={() => removeRecipe(r)} aria-label={`Delete recipe ${r.title}`} className="absolute right-1.5 top-1.5 rounded p-1 text-slate-300 opacity-0 hover:bg-slate-100 hover:text-red-600 focus-visible:opacity-100 group-hover:opacity-100 max-lg:opacity-100"><X className="h-3.5 w-3.5" /></button>}
            {r.cadence === "monthly" && (
              <label className="mt-1 flex items-center gap-1.5 px-1 text-[11px] text-slate-500"><Switch checked={r.monthly_enabled} onCheckedChange={(v) => toggleMonthly(r, v)} aria-label="Run every month" data-testid="switch-monthly" className="scale-75" />Run every month</label>
            )}
          </div>
        ))}
        <button onClick={() => setNewRecipe(true)} data-testid="recipe-new" className="flex h-[88px] w-32 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-white/60 text-sm font-medium text-slate-500 hover:border-[#2e78ef] hover:text-[#2e78ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2e78ef]">
          <Plus className="h-4 w-4" />New<span className="text-[10px] font-normal">Save a prompt</span>
        </button>
      </div>
    </div>
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [recipes, recipesQ.isLoading, busy, activeId]);

  return (
    <ClientLayout>
      <div className="flex h-[calc(100dvh-3.5rem)] bg-[#f7f9fd] lg:h-dvh" data-testid="coach-chat">
        <aside className="hidden w-72 shrink-0 border-r border-slate-200 lg:block">{sidebar}</aside>
        {drawer && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Chats">
            <div className="absolute inset-0 bg-slate-900/40" onClick={() => setDrawer(false)} />
            <div className="absolute inset-y-0 left-0 w-[85%] max-w-xs shadow-xl motion-safe:animate-in motion-safe:slide-in-from-left">{sidebar}</div>
          </div>
        )}

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5">
            <button className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setDrawer(true)} aria-label="Open chats" data-testid="button-open-chats"><MessageSquare className="h-4 w-4" />Chats</button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-semibold text-slate-900">{active?.title ?? "Content Coach"}</h1>
              <p className="text-[11px] text-slate-500">{COST} credits per message</p>
            </div>
            <Button variant="outline" size="sm" disabled={busy} className="gap-1.5" data-testid="button-score"
              onClick={() => { setInput((v) => v || "Score this: "); textarea.current?.focus(); dispatchScore("arm"); }}>
              <Gauge className="h-4 w-4" /><span className="hidden sm:inline">Score my content</span><span className="sm:hidden">Score</span>
            </Button>
          </header>

          <div ref={scroller} onScroll={onScroll} className="flex-1 overflow-y-auto" data-testid="message-scroll" aria-live="polite" aria-busy={busy}>
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-5 px-3 py-6 sm:px-4">
              {loadingMsgs && <div className="space-y-4"><Skeleton className="h-16 w-2/3 rounded-2xl" /><Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" /><Skeleton className="h-24 w-3/4 rounded-2xl" /></div>}
              {empty && !loadingMsgs && (
                <div className="mt-auto mb-2 flex flex-col items-center text-center sm:mb-[9vh]" data-testid="empty-state">
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-md sm:mb-4 sm:h-14 sm:w-14" style={{ background: BLUE }}><Sparkles className="h-5 w-5 sm:h-7 sm:w-7" /></div>
                  <h2 className="text-lg sm:text-xl font-semibold text-slate-900">What should we work on?</h2>
                  <p className="mt-1.5 max-w-md text-sm text-slate-500">Ask for content ideas, hooks, scripts or a straight-talk review. Pick a recipe below to start fast. I write in your brand voice and remember what matters.</p>
                </div>
              )}
              {messages.map((m) => <Bubble key={m.id} m={m} />)}
              {notice && <div role="alert" className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"><AlertCircle className="h-4 w-4 shrink-0" />{notice}</div>}
            </div>
          </div>

          <div className="border-t border-slate-200 bg-[#f7f9fd] pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
            {recipeRow}
            <form className="mx-auto mt-1 flex w-full max-w-3xl items-end gap-2 px-3 pr-[4.75rem] sm:px-4 sm:pr-[4.75rem]" onSubmit={(e) => { e.preventDefault(); doSend(); }}>
              <div className="flex-1 rounded-2xl border border-slate-300 bg-white shadow-sm focus-within:border-[#2e78ef] focus-within:ring-2 focus-within:ring-[#2e78ef]/20">
                <Textarea ref={textarea} value={input} rows={1} maxLength={4000} disabled={false} data-testid="input-message"
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); doSend(); } }}
                  placeholder="Ask the coach, or paste a script to review…" aria-label="Message the coach"
                  className="min-h-[44px] resize-none border-0 bg-transparent px-4 py-3 text-sm shadow-none focus-visible:ring-0 focus-visible:ring-offset-0" />
              </div>
              {busy
                ? <Button type="button" onClick={() => abortRef.current?.abort()} variant="outline" className="h-11 w-11 shrink-0 rounded-full p-0" aria-label="Stop" data-testid="button-stop"><Square className="h-4 w-4" /></Button>
                : <Button type="submit" disabled={!canSend} className="h-11 w-11 shrink-0 rounded-full p-0" style={{ background: BLUE }} aria-label="Send" data-testid="button-send"><Send className="h-4 w-4" /></Button>}
            </form>
          </div>
        </section>
      </div>

      <Dialog open={newRecipe} onOpenChange={(o) => { setNewRecipe(o); if (!o) setRecipeErr(""); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>New recipe</DialogTitle><DialogDescription>Save a prompt you reuse. Clicking its card sends it to the coach ({COST} credits).</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <Input value={rTitle} maxLength={60} onChange={(e) => setRTitle(e.target.value)} placeholder="Name, e.g. Weekly reel hooks" aria-label="Recipe name" data-testid="input-recipe-title" />
            <Textarea value={rPrompt} maxLength={2000} rows={5} onChange={(e) => setRPrompt(e.target.value)} placeholder="The prompt the coach should run" aria-label="Recipe prompt" data-testid="input-recipe-prompt" />
            {recipeErr && <p role="alert" className="text-sm text-red-600">{recipeErr}</p>}
          </div>
          <DialogFooter><Button variant="ghost" onClick={() => setNewRecipe(false)}>Cancel</Button><Button onClick={saveRecipe} disabled={!rTitle.trim() || rPrompt.trim().length < 5} style={{ background: BLUE }} data-testid="button-save-recipe">Save recipe</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </ClientLayout>
  );

  function doSend() { send(input, scoreNext ? { mode: "score" } : {}); }
}
