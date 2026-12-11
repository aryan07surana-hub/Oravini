import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link, useLocation, useRoute } from "wouter";
import ClientLayout from "@/components/layout/ClientLayout";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { apiRequest, ApiError } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft, Brain, Check, Copy, Loader2, Maximize2, Minus, MousePointer2, Play, Plus, Send, Sparkles,
  Spline, StickyNote, Link2, AlignLeft, Trash2, X, PanelRightClose, PanelRightOpen, Video,
} from "lucide-react";
import {
  DEFAULT_SIZE, PLACE_GAP, computeFit, findFreeSpot, MAX_BOARD_TITLE_CHARS, MAX_CONTENT_CHARS, MAX_ITEMS_PER_BOARD, MAX_MEMORY_CHARS, MAX_MESSAGE_CHARS,
  MAX_TITLE_CHARS, SIZE_LIMITS, normalizeUrl, youtubeId, youtubeThumb,
  boardReadiness, guidedMessage, createSerialQueue, type GuidedFormat,
  type Board, type BoardItem, type BoardLink, type CopilotCard, type ItemKind, type Rect,
} from "@shared/boards";
import { BOARDS_CSS } from "./boardsStyles";
import { BoardGuide } from "./BoardGuide";

// ── Types / constants ────────────────────────────────────────────────────────
interface ChatMsg { id?: string; role: "user" | "assistant" | "notice"; content: string; cards?: CopilotCard[] }
interface LoadResp { board: Board; items: BoardItem[]; links: BoardLink[]; chat: { id: string; role: string; content: string }[]; hasBrandVoice: boolean; copilot: { dailyLimit: number; used: number } }
interface Geo { x: number; y: number; w: number; h: number }
type SaveState = "saved" | "saving" | "error";

const MIN_K = 0.15, MAX_K = 2.5;
const SWATCHES: { key: string | null; bg: string }[] = [
  { key: null, bg: "#ffffff" }, { key: "blue", bg: "#cfe0fb" }, { key: "green", bg: "#c9ebd7" },
  { key: "amber", bg: "#f6e6b0" }, { key: "rose", bg: "#f7cfd5" }, { key: "violet", bg: "#dccff7" },
];
// `needsRef`: the prompt is about the board's references, so with nothing readable it goes to guided recovery instead of the AI.
const STARTERS: { text: string; needsRef: boolean }[] = [
  { text: "Write 5 hooks from the winners on this board", needsRef: true },
  { text: "Turn my best video into a 30-second script", needsRef: true },
  { text: "Give me 3 content angles for my offer", needsRef: false },
  { text: "Draft captions for a post based on these cards", needsRef: true },
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const errMsg = (e: any) => (e instanceof ApiError || e?.message ? e.message : "Something went wrong");

function badgeFor(it: BoardItem): string {
  if (it.color === "ai") return "AI";
  if (it.kind === "video") return youtubeId(it.url) ? "YT" : "VID";
  return it.kind === "note" ? "NOTE" : it.kind === "link" ? "LINK" : "TX";
}
function tintClass(it: BoardItem): string {
  if (it.color) return `c-${it.color}`;
  return it.kind === "note" ? "c-amber" : "";
}
function hostOf(url: string | null): string { try { return url ? new URL(url).hostname.replace(/^www\./, "") : ""; } catch { return ""; } }

/** Classify pasted/dropped text into a card. */
function classifyText(raw: string): { kind: ItemKind; title: string; url?: string; content?: string } {
  const t = raw.trim();
  if (!/\s/.test(t) && normalizeUrl(t).ok && t) {
    return { kind: youtubeId(t) ? "video" : "link", title: hostOf(t), url: t };
  }
  return { kind: "text", title: "Pasted text", content: t.slice(0, MAX_CONTENT_CHARS) };
}

// ── Link geometry (shared by React render + imperative updates) ──────────────
function anchors(a: Geo, b: Geo) {
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = bc.x - ac.x, dy = bc.y - ac.y;
  let p1, p2, c1, c2;
  if (Math.abs(dx) * 0.7 >= Math.abs(dy)) {
    p1 = { x: dx >= 0 ? a.x + a.w : a.x, y: ac.y }; p2 = { x: dx >= 0 ? b.x : b.x + b.w, y: bc.y };
    const o = Math.max(50, Math.abs(p2.x - p1.x) / 2) * (dx >= 0 ? 1 : -1);
    c1 = { x: p1.x + o, y: p1.y }; c2 = { x: p2.x - o, y: p2.y };
  } else {
    p1 = { x: ac.x, y: dy >= 0 ? a.y + a.h : a.y }; p2 = { x: bc.x, y: dy >= 0 ? b.y : b.y + b.h };
    const o = Math.max(50, Math.abs(p2.y - p1.y) / 2) * (dy >= 0 ? 1 : -1);
    c1 = { x: p1.x, y: p1.y + o }; c2 = { x: p2.x, y: p2.y - o };
  }
  return { p1, p2, c1, c2 };
}
function linkPath(a: Geo, b: Geo): string {
  const { p1, p2, c1, c2 } = anchors(a, b);
  return `M${p1.x} ${p1.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${p2.x} ${p2.y}`;
}
function linkMid(a: Geo, b: Geo) {
  const { p1, p2, c1, c2 } = anchors(a, b);
  return { x: 0.125 * p1.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * p2.x, y: 0.125 * p1.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * p2.y };
}

// ── Tiny, safe markdown renderer (React elements only) ───────────────────────
function inline(s: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const t = m[0];
    out.push(t.startsWith("**") ? <strong key={`${key}${i++}`}>{t.slice(2, -2)}</strong> : t.startsWith("`") ? <code key={`${key}${i++}`}>{t.slice(1, -1)}</code> : <em key={`${key}${i++}`}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  let i = 0, k = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    const h = l.match(/^#{1,4}\s+(.*)$/);
    if (h) { blocks.push(<h4 key={k++}>{inline(h[1], `h${k}`)}</h4>); i++; continue; }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const ordered = /^\s*\d+[.)]/.test(l); const items: ReactNode[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) { items.push(<li key={i}>{inline(lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, ""), `l${i}`)}</li>); i++; }
      blocks.push(ordered ? <ol key={k++}>{items}</ol> : <ul key={k++}>{items}</ul>); continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^#{1,4}\s/.test(lines[i]) && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) para.push(lines[i++]);
    blocks.push(<p key={k++}>{para.map((p, j) => <span key={j}>{j > 0 && <br />}{inline(p, `p${k}${j}`)}</span>)}</p>);
  }
  return <div className="cp-md">{blocks}</div>;
}

// ── Data + autosave hook ─────────────────────────────────────────────────────
function useBoardData(boardId: string) {
  const { toast } = useToast();
  const [data, setData] = useState<LoadResp | null>(null);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [items, setItems] = useState<BoardItem[]>([]);
  const [links, setLinks] = useState<BoardLink[]>([]);
  const [save, setSave] = useState<SaveState>("saved");
  const itemsRef = useRef<BoardItem[]>([]); itemsRef.current = items;
  const pending = useRef(new Map<string, Record<string, any>>());
  const boardPending = useRef<Record<string, string>>({});
  const timer = useRef<any>(null);
  const inflight = useRef(0);
  const running = useRef(new Set<Promise<void>>());
  const failedLast = useRef(false);
  const serial = useRef(createSerialQueue()); // one save batch at a time, so an older batch can never land after a newer one

  useEffect(() => {
    let alive = true;
    setData(null); setLoadError(null);
    apiRequest("GET", `/api/boards/${boardId}`).then((r: LoadResp) => {
      if (!alive) return;
      setData(r); setBoard(r.board); setItems(r.items); setLinks(r.links);
    }).catch((e: any) => alive && setLoadError({ status: e?.status ?? 0, message: errMsg(e) }));
    return () => { alive = false; };
  }, [boardId]);

  const flushNow = useCallback(async () => {
    clearTimeout(timer.current);
    const batch = new Map(pending.current); pending.current = new Map();
    const bp = boardPending.current; boardPending.current = {};
    if (!batch.size && !Object.keys(bp).length) return;
    inflight.current++; setSave("saving");
    let failed = false;
    const jobs: Promise<any>[] = [...batch].map(async ([id, patch]) => {
      try { await apiRequest("PATCH", `/api/boards/${boardId}/items/${id}`, patch); }
      catch (e: any) { if (e?.status !== 404) { failed = true; pending.current.set(id, { ...patch, ...pending.current.get(id) }); } }
    });
    if (Object.keys(bp).length) jobs.push(apiRequest("PATCH", `/api/boards/${boardId}`, bp).catch(() => { failed = true; boardPending.current = { ...bp, ...boardPending.current }; }));
    await Promise.all(jobs);
    inflight.current--;
    failedLast.current = failed;
    if (failed) setSave("error");
    else if (!pending.current.size && !inflight.current && !Object.keys(boardPending.current).length) setSave("saved");
  }, [boardId]);

  const flush = useCallback((): Promise<void> => {
    const p = serial.current(flushNow); running.current.add(p); p.finally(() => running.current.delete(p)); return p;
  }, [flushNow]);

  /** Resolves true only when every edit made so far is on the server. Used before the guided copilot reads the board. */
  const ensureSaved = useCallback(async (): Promise<boolean> => {
    for (let n = 0; n < 4; n++) {
      await flush();
      await Promise.all([...running.current]);
      if (!pending.current.size && !Object.keys(boardPending.current).length) return true;
      if (failedLast.current) return false;
    }
    return false;
  }, [flush]);

  const schedule = useCallback(() => { setSave("saving"); clearTimeout(timer.current); timer.current = setTimeout(flush, 600); }, [flush]);

  useEffect(() => {
    const onHide = () => { if (pending.current.size || Object.keys(boardPending.current).length) flush(); };
    window.addEventListener("pagehide", onHide);
    return () => { window.removeEventListener("pagehide", onHide); onHide(); clearTimeout(timer.current); };
  }, [flush]);

  const patchItem = useCallback((id: string, patch: Partial<BoardItem>, persist: Record<string, any> | null = patch) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
    if (persist) { pending.current.set(id, { ...pending.current.get(id), ...persist }); schedule(); }
  }, [schedule]);

  const setBoardField = useCallback((field: "title" | "audience" | "offer" | "voice_notes", value: string) => {
    setBoard((b) => (b ? { ...b, [field]: value } : b));
    if (field === "title" && !value.trim()) return;
    boardPending.current = { ...boardPending.current, [field]: field === "title" ? value.trim() : value };
    schedule();
  }, [schedule]);

  const addItem = useCallback(async (body: Partial<BoardItem> & { kind: ItemKind }): Promise<BoardItem | null> => {
    if (itemsRef.current.length >= MAX_ITEMS_PER_BOARD) { toast({ title: `This board is full (${MAX_ITEMS_PER_BOARD} cards)`, description: "Delete a few cards to add more.", variant: "destructive" }); return null; }
    try {
      const r = await apiRequest("POST", `/api/boards/${boardId}/items`, body);
      setItems((p) => [...p, r.item]);
      return r.item as BoardItem;
    } catch (e: any) { toast({ title: "Couldn't add the card", description: errMsg(e), variant: "destructive" }); return null; }
  }, [boardId, toast]);

  const deleteItem = useCallback(async (id: string) => {
    const snapshot = { items: itemsRef.current, links };
    pending.current.delete(id);
    setItems((p) => p.filter((i) => i.id !== id)); setLinks((p) => p.filter((l) => l.from_item !== id && l.to_item !== id));
    try { await apiRequest("DELETE", `/api/boards/${boardId}/items/${id}`); }
    catch (e: any) { if (e?.status !== 404) { setItems(snapshot.items); setLinks(snapshot.links); toast({ title: "Couldn't delete the card", description: errMsg(e), variant: "destructive" }); } }
  }, [boardId, links, toast]);

  const addLink = useCallback(async (from: string, to: string) => {
    if (from === to) return;
    if (links.some((l) => (l.from_item === from && l.to_item === to) || (l.from_item === to && l.to_item === from))) return;
    try { const r = await apiRequest("POST", `/api/boards/${boardId}/links`, { from_item: from, to_item: to }); setLinks((p) => (p.some((l) => l.id === r.link.id) ? p : [...p, r.link])); }
    catch (e: any) { toast({ title: "Couldn't connect the cards", description: errMsg(e), variant: "destructive" }); }
  }, [boardId, links, toast]);

  const deleteLink = useCallback(async (id: string) => {
    const prev = links; setLinks((p) => p.filter((l) => l.id !== id));
    try { await apiRequest("DELETE", `/api/boards/${boardId}/links/${id}`); } catch { setLinks(prev); }
  }, [boardId, links]);

  return { data, loadError, board, items, links, save, flush, ensureSaved, patchItem, setBoardField, addItem, deleteItem, addLink, deleteLink };
}

// ── Card view (memoised: only re-renders when its own item/selection changes) ─
interface CardApi {
  reg(id: string, el: HTMLElement | null): void;
  down(e: React.PointerEvent, id: string): void;
  resizeDown(e: React.PointerEvent, id: string): void;
  handleDown(e: React.PointerEvent, id: string): void;
  change(id: string, patch: Partial<BoardItem>): void;
}

const CardView = memo(function CardView({ item, selected, api }: { item: BoardItem; selected: boolean; api: CardApi }) {
  const yt = item.kind === "video" ? youtubeId(item.url) : null;
  const badge = badgeFor(item);
  const urlOk = !item.url || normalizeUrl(item.url).ok;
  const stop = (e: React.PointerEvent) => e.stopPropagation();
  return (
    <div
      ref={(el) => api.reg(item.id, el)}
      data-card-id={item.id}
      className={`bc-card ${tintClass(item)} ${selected ? "sel" : ""}`}
      style={{ transform: `translate(${item.x}px, ${item.y}px)`, width: item.w, height: item.h, zIndex: item.z }}
      onPointerDown={(e) => api.down(e, item.id)}
    >
      <div className="bc-in">
        <div className="bc-chead">
          <span className={`bc-badge ${badge}`}>{badge}</span>
          <input className="bc-ctitle" value={item.title} maxLength={MAX_TITLE_CHARS} placeholder={item.kind === "note" ? "Note title" : item.kind === "video" ? "Video title" : item.kind === "link" ? "Page title" : "Title"}
            onChange={(e) => api.change(item.id, { title: e.target.value })} />
        </div>
        {item.kind === "video" && (
          <div className="bc-thumb">
            {yt ? <img src={youtubeThumb(yt)} alt="" loading="lazy" draggable={false} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} /> : null}
            {yt ? <span className="play"><Play size={16} fill="currentColor" /></span> : <span>Paste a YouTube link for a thumbnail, or any video link.</span>}
          </div>
        )}
        {(item.kind === "link" || item.kind === "video") && (
          <div className={`bc-url ${urlOk ? "" : "bad"}`}>
            <Link2 size={12} />
            <input value={item.url ?? ""} placeholder="Paste a link (https://…)" onChange={(e) => api.change(item.id, { url: e.target.value })} onPointerDown={stop} />
          </div>
        )}
        <textarea className="bc-ta" value={item.content} maxLength={MAX_CONTENT_CHARS}
          placeholder={item.kind === "video" ? "Paste the transcript or your notes. We don't fetch videos, so the copilot only sees what you add here."
            : item.kind === "link" ? "Paste the page text or your notes. We don't fetch links, so the copilot only sees what you add here."
            : item.kind === "note" ? "Write a note…" : "Paste text here…"}
          onChange={(e) => api.change(item.id, { content: e.target.value })} />
      </div>
      <span className="bc-handle" data-nodrag title="Drag to another card to connect" onPointerDown={(e) => api.handleDown(e, item.id)} />
      <span className="bc-grip" data-nodrag onPointerDown={(e) => api.resizeDown(e, item.id)}>
        <svg width="12" height="12" viewBox="0 0 12 12"><path d="M11 1 1 11M11 6 6 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </span>
    </div>
  );
});

// ── Copilot panel (own state so typing never re-renders the canvas) ──────────
function CopilotPanel({ boardId, initial, board, hasVoice, dailyLimit, used0, items, save, ensureSaved, onAdd, onAddReference, onAddContext, onClose }: {
  boardId: string; initial: ChatMsg[]; board: Board; hasVoice: boolean; dailyLimit: number; used0: number; items: BoardItem[]; save: SaveState;
  ensureSaved: () => Promise<boolean>; onAdd: (c: CopilotCard) => Promise<boolean>; onAddReference: (k: ItemKind) => void; onAddContext: (id: string, content: string) => void; onClose?: () => void;
}) {
  const cardCount = items.length;
  const readable = useMemo(() => boardReadiness(items).readable, [items]);
  const itemsRef = useRef(items); itemsRef.current = items;
  const [guideErr, setGuideErr] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(readable === 0);
  const guideRef = useRef<HTMLDivElement>(null);
  const revealDraft = useRef(false);
  const firstScroll = useRef(true);
  const [msgs, setMsgs] = useState<ChatMsg[]>(initial);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [used, setUsed] = useState(used0);
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  // New answer: show it from its first line. Anything else (your message, typing dots): stay at the bottom.
  useEffect(() => {
    const box = scrollRef.current; if (!box) return;
    if (guideErr) {
      const alert = guideRef.current?.querySelector<HTMLElement>(".gd-err[role=alert]");
      if (alert) alert.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (firstScroll.current) {
      firstScroll.current = false;
      if (guideOpen) return;
    }
    const last = msgs[msgs.length - 1];
    const el = box.querySelector<HTMLElement>("[data-last-ai]");
    const top = (n: HTMLElement) => n.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    // A guided answer: bring the first draft (with its "Add to board" button) into view, not just the start of the reply.
    const firstDraft = revealDraft.current && el ? el.querySelector<HTMLElement>(".cp-sugcard") : null;
    if (!busy && last?.role === "assistant" && el) { box.scrollTo({ top: Math.max(0, top(firstDraft ?? el) - 14), behavior: "smooth" }); revealDraft.current = false; }
    else box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [msgs, busy, guideErr]);
  useEffect(() => { const t = taRef.current; if (t) { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 120) + "px"; } }, [text]);

  const send = async (override?: string, guided?: GuidedFormat) => {
    const message = (override ?? text).trim();
    if (!message || busy) return;
    if (!guided) setText("");
    setBusy(true);
    setMsgs((m) => [...m, { role: "user", content: message }]);
    try {
      const r = await apiRequest("POST", `/api/boards/${boardId}/copilot`, guided ? { message, guided } : { message });
      if (guided) revealDraft.current = true;
      setMsgs((m) => [...m, { role: "assistant", content: r.reply, cards: r.cards }]);
      if (r.copilot) setUsed(r.copilot.used);
    } catch (e: any) {
      if (e?.status === 429) setUsed(dailyLimit);
      setMsgs((m) => [...m, { role: "notice", content: errMsg(e) }]);
    } finally { setBusy(false); }
  };

  /** Guided draft: make sure the copilot will read what's on screen (pending edits saved), then use the normal copilot route. */
  const runGuided = async (format: GuidedFormat) => {
    if (busy) return;
    setGuideErr(null); setBusy(true);
    let saved = false;
    try { saved = await ensureSaved(); } catch { saved = false; }
    setBusy(false);
    if (!saved) { setGuideErr("Your latest edits couldn't be saved, so the copilot would read an older version of the board. Check your connection and try again. Nothing was used from your daily limit."); return; }
    if (boardReadiness(itemsRef.current).readable === 0) { setGuideErr("Add a transcript or notes to at least one reference card first."); return; }
    await send(guidedMessage(format), format);
  };
  const starter = (s: { text: string; needsRef: boolean }) => {
    if (s.needsRef && readable === 0) {
      setGuideErr("That prompt writes from your references, and none of your cards has text the copilot can read yet. Paste a transcript or notes into a card below, then generate.");
      setGuideOpen(true);
      setTimeout(() => guideRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 0);
      return;
    }
    void send(s.text);
  };
  const draftsReady = msgs.reduce((n, m) => n + (m.cards?.length ?? 0), 0);

  const empty = msgs.length === 0;
  return (
    <aside className="cp">
      <div className="cp-head">
        <div className="cp-ava"><Sparkles size={15} /></div>
        <div style={{ flex: 1 }}><h3>Copilot</h3><small>Reads your whole board · drafts only</small></div>
        {onClose && <button className="bd-icon-btn" onClick={onClose} aria-label="Hide copilot"><PanelRightClose size={16} /></button>}
      </div>
      <div className="cp-ctx">
        <span className={`bd-chip ${hasVoice ? "on" : ""}`} title={hasVoice ? "Using your saved brand voice" : "No saved brand voice yet. Add notes under Board memory."}>Your voice <b>{hasVoice ? "on" : board.voice_notes ? "notes" : "off"}</b></span>
        <span className={`bd-chip ${board.offer ? "on" : ""}`}>Your offer <b>{board.offer ? "set" : "not set"}</b></span>
        <span className="bd-chip"><b>{cardCount}</b> {cardCount === 1 ? "card" : "cards"}</span>
        <span className={`bd-chip ${readable > 0 ? "on" : ""}`} title="Cards with transcript or notes the copilot can read. Links, titles and thumbnails alone don't count."><b>{readable}</b> readable</span>
      </div>
      <div className="cp-scroll" ref={scrollRef}>
        <div ref={guideRef}>
  <BoardGuide items={items} save={save} busy={busy} limitReached={used >= dailyLimit} draftsReady={draftsReady} error={guideErr}
        open={guideOpen} onOpenChange={setGuideOpen} onAddReference={onAddReference} onAddContext={onAddContext} onGenerate={runGuided} />
        </div>
        {empty && !(guideOpen && readable === 0) && (
          <div className="cp-empty">
            <div className="glyph"><Sparkles size={20} /></div>
            <h4>Write from your board</h4>
            <p>{cardCount === 0 ? "Drop a few cards onto the canvas first, then ask for hooks, scripts, captions or angles. The more of your winners it can read, the better the drafts." : "Ask for hooks, scripts, captions or angles. Drafts come back as cards you can add to the board with one click."}</p>
            <div className="cp-starters">
              {STARTERS.map((s) => <button key={s.text} className="cp-starter" onClick={() => starter(s)}>{s.text}</button>)}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} data-last-ai={i === msgs.length - 1 && m.role === "assistant" ? "" : undefined} className={`cp-msg ${m.role === "user" ? "user" : m.role === "notice" ? "notice" : "ai"}`}>
            {m.role === "assistant" ? <Markdown text={m.content} /> : m.content}
            {m.cards && m.cards.length > 0 && (
              <div className="cp-sug">
                {m.cards.map((c, j) => {
                  const key = `${i}-${j}`;
                  return (
                    <div key={key} className="cp-sugcard">
                      <div className="t"><span className="bc-badge AI">AI</span>{c.title}</div>
                      <div className="b">{c.content}</div>
                      <div className="a">
                        <button className="bd-btn sm primary" disabled={added[key]} onClick={async () => { if (await onAdd(c)) setAdded((a) => ({ ...a, [key]: true })); }}>
                          {added[key] ? <><Check size={13} /> Added</> : <><Plus size={13} /> Add to board</>}
                        </button>
                        <button className="bd-btn sm ghost" onClick={() => navigator.clipboard?.writeText(c.content)}><Copy size={12} /> Copy</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
        {busy && <div className="cp-msg ai"><span className="cp-typing"><i /><i /><i /></span></div>}
      </div>
      <div className="cp-compose">
        <div className="cp-box">
          <textarea ref={taRef} rows={1} value={text} maxLength={MAX_MESSAGE_CHARS} placeholder="Ask the copilot to write from this board…"
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <button className="cp-send" onClick={() => send()} disabled={!text.trim() || busy} aria-label="Send">{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}</button>
        </div>
        <div className="cp-foot"><span>Free to use</span><span>{used}/{dailyLimit} messages today</span></div>
      </div>
    </aside>
  );
}

// ── Board memory strip ───────────────────────────────────────────────────────
function MemoryStrip({ board, hasVoice, onChange }: { board: Board; hasVoice: boolean; onChange: (f: "audience" | "offer" | "voice_notes", v: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", h); return () => window.removeEventListener("pointerdown", h);
  }, [open]);
  const chip = (label: string, v: string) => <button className={`bd-chip ${v ? "on" : ""}`} onClick={() => setOpen((o) => !o)}>{label}<b>{v || "add"}</b></button>;
  return (
    <div ref={ref} style={{ position: "relative", display: "flex", gap: 6, alignItems: "center" }}>
      <Brain size={15} color="#8a91a3" />
      {chip("Audience ", board.audience)}{chip("Offer ", board.offer)}
      <button className={`bd-chip ${hasVoice || board.voice_notes ? "on" : ""}`} onClick={() => setOpen((o) => !o)}>Voice <b>{hasVoice ? "saved profile" : board.voice_notes || "add"}</b></button>
      {open && (
        <div className="bc-float bc-mem">
          <div style={{ fontWeight: 650, fontSize: 13.5 }}>Board memory</div>
          <div><label>Audience</label><textarea value={board.audience} maxLength={MAX_MEMORY_CHARS} placeholder="Who is this content for?" onChange={(e) => onChange("audience", e.target.value)} /></div>
          <div><label>Offer</label><textarea value={board.offer} maxLength={MAX_MEMORY_CHARS} placeholder="What are you selling or promoting?" onChange={(e) => onChange("offer", e.target.value)} /></div>
          <div><label>Voice notes</label><textarea value={board.voice_notes} maxLength={MAX_MEMORY_CHARS} placeholder="Tone, phrases to use or avoid…" onChange={(e) => onChange("voice_notes", e.target.value)} /></div>
          <div className="note">{hasVoice ? "Your saved brand voice profile is also used automatically." : "No saved brand voice profile found, so the copilot relies on these notes."} The copilot reads this on every message.</div>
        </div>
      )}
    </div>
  );
}

// ── Canvas ───────────────────────────────────────────────────────────────────
function Canvas({ boardId }: { boardId: string }) {
  const st = useBoardData(boardId);
  const { items, links, board } = st;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLink, setSelectedLink] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [narrow, setNarrow] = useState(typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches);

  const rootRef = useRef<HTMLDivElement>(null);
  const vpRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const tbRef = useRef<HTMLDivElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  const tempRef = useRef<SVGPathElement>(null);
  const cam = useRef({ x: 0, y: 0, k: 1 });
  const geo = useRef(new Map<string, Geo & { z: number }>());
  const cardEls = useRef(new Map<string, HTMLElement>());
  const linkEls = useRef(new Map<string, { hit: SVGPathElement; ln: SVGPathElement }>());
  const sel = useRef<{ item: string | null; link: string | null }>({ item: null, link: null });
  sel.current = { item: selectedId, link: selectedLink };
  const rafId = useRef(0);
  const anim = useRef(0);
  const connectRef = useRef<string | null>(null); connectRef.current = connectFrom;
  const loaded = useRef(false);
  const dragging = useRef(false);

  // Page height = what's left of the window below wherever the layout puts us.
  useLayoutEffect(() => {
    const fit = () => { const el = rootRef.current; if (!el) return; el.style.height = Math.max(420, window.innerHeight - el.getBoundingClientRect().top) + "px"; };
    fit(); window.addEventListener("resize", fit); const t = setTimeout(fit, 200);
    return () => { window.removeEventListener("resize", fit); clearTimeout(t); };
  });
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)"); const h = () => setNarrow(mq.matches);
    mq.addEventListener("change", h); return () => mq.removeEventListener("change", h);
  }, []);

  // keep live geometry in sync with committed state (never during a drag)
  useLayoutEffect(() => {
    if (dragging.current) return;
    const ids = new Set<string>();
    for (const i of items) { geo.current.set(i.id, { x: i.x, y: i.y, w: i.w, h: i.h, z: i.z }); ids.add(i.id); }
    for (const id of [...geo.current.keys()]) if (!ids.has(id)) geo.current.delete(id);
  }, [items]);

  // ── imperative render path ──
  const positionToolbar = useCallback(() => {
    const tb = tbRef.current; if (!tb) return;
    const { x, y, k } = cam.current;
    let sx: number, sy: number, below = false;
    if (sel.current.item && geo.current.has(sel.current.item)) {
      const g = geo.current.get(sel.current.item)!;
      sx = x + (g.x + g.w / 2) * k; sy = y + g.y * k - 12;
      if (sy < 56) { sy = y + (g.y + g.h) * k + 12; below = true; }
    } else if (sel.current.link) {
      const l = links.find((q) => q.id === sel.current.link); const a = l && geo.current.get(l.from_item), b = l && geo.current.get(l.to_item);
      if (!a || !b) { tb.style.display = "none"; return; }
      const m = linkMid(a, b); sx = x + m.x * k; sy = y + m.y * k - 14;
    } else { tb.style.display = "none"; return; }
    tb.style.display = "flex";
    tb.style.transform = `translate(${Math.round(sx)}px, ${Math.round(sy)}px) translate(-50%, ${below ? "0" : "-100%"})`;
  }, [links]);

  const applyCamera = useCallback(() => {
    rafId.current = 0;
    const vp = vpRef.current, world = worldRef.current; if (!vp || !world) return;
    const { x, y, k } = cam.current;
    world.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${k})`;
    let s = 24 * k; while (s < 12) s *= 2;
    vp.style.backgroundSize = `${s}px ${s}px`; vp.style.backgroundPosition = `${x}px ${y}px`;
    if (pctRef.current) pctRef.current.textContent = Math.round(k * 100) + "%";
    positionToolbar();
  }, [positionToolbar]);
  const schedule = useCallback(() => { if (!rafId.current) rafId.current = requestAnimationFrame(applyCamera); }, [applyCamera]);
  useEffect(() => () => { cancelAnimationFrame(rafId.current); cancelAnimationFrame(anim.current); }, []);
  useLayoutEffect(() => { applyCamera(); }, [selectedId, selectedLink, items, links, applyCamera]);

  const updateLinksFor = useCallback((id: string) => {
    for (const l of links) {
      if (l.from_item !== id && l.to_item !== id) continue;
      const a = geo.current.get(l.from_item), b = geo.current.get(l.to_item), els = linkEls.current.get(l.id);
      if (a && b && els) { const d = linkPath(a, b); els.hit.setAttribute("d", d); els.ln.setAttribute("d", d); }
    }
  }, [links]);

  const tweenTo = useCallback((to: { x: number; y: number; k: number }, ms = 280) => {
    cancelAnimationFrame(anim.current);
    const from = { ...cam.current }; const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 3);
      cam.current = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k: from.k + (to.k - from.k) * e };
      applyCamera();
      if (t < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, [applyCamera]);

  const fitView = useCallback((animate = true) => {
    const vp = vpRef.current; if (!vp) return;
    const W = vp.clientWidth, H = vp.clientHeight;
    const target = computeFit([...geo.current.values()], { w: W, h: H });
    if (animate) tweenTo(target); else { cam.current = target; applyCamera(); }
  }, [applyCamera, tweenTo]);

  // first fit once data is here
  useLayoutEffect(() => {
    if (!st.data || loaded.current || !vpRef.current) return;
    loaded.current = true;
    geo.current.clear(); for (const i of items) geo.current.set(i.id, { x: i.x, y: i.y, w: i.w, h: i.h, z: i.z });
    fitView(false);
  }, [st.data, items, fitView, narrow]);

  const zoomAt = useCallback((factor: number, px?: number, py?: number) => {
    const vp = vpRef.current; if (!vp) return;
    const { x, y, k } = cam.current;
    const cx = px ?? vp.clientWidth / 2, cy = py ?? vp.clientHeight / 2;
    const nk = clamp(k * factor, MIN_K, MAX_K), r = nk / k;
    cam.current = { k: nk, x: cx - (cx - x) * r, y: cy - (cy - y) * r };
    schedule();
  }, [schedule]);

  // wheel zoom (non-passive so the page doesn't scroll)
  useEffect(() => {
    const vp = vpRef.current; if (!vp || narrow) return;
    const onWheel = (e: WheelEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest && t.closest("[data-ui]")) return;
      const ta = t.closest?.("textarea") as HTMLTextAreaElement | null;
      if (ta && ta.scrollHeight > ta.clientHeight + 1 && !e.ctrlKey) return; // let long text scroll
      e.preventDefault();
      cancelAnimationFrame(anim.current);
      const rect = vp.getBoundingClientRect();
      if (e.shiftKey && !e.ctrlKey) { cam.current.x -= e.deltaY; schedule(); return; }
      const unit = e.deltaMode === 1 ? 16 : 1;
      zoomAt(Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - rect.left, e.clientY - rect.top);
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [zoomAt, schedule, narrow, st.data]);

  // ── pointer interactions ──
  const selectItem = useCallback((id: string | null) => { setSelectedId(id); setSelectedLink(null); }, []);
  const maxZ = () => Math.max(0, ...[...geo.current.values()].map((g) => g.z));

  const api = useMemo<CardApi>(() => ({
    reg: (id, el) => { if (el) cardEls.current.set(id, el); else cardEls.current.delete(id); },
    change: (id, patch) => {
      if (patch.url !== undefined) {
        const ok = !patch.url || normalizeUrl(patch.url).ok;
        st.patchItem(id, patch, ok ? { url: patch.url ? patch.url.trim() : null } : null);
      } else st.patchItem(id, patch);
    },
    down: (e, id) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (connectRef.current && connectRef.current !== id) { st.addLink(connectRef.current, id); setConnectFrom(null); selectItem(id); return; }
      selectItem(id);
      const g0 = geo.current.get(id)!;
      if (g0.z < maxZ()) { const z = maxZ() + 1; g0.z = z; cardEls.current.get(id)!.style.zIndex = String(z); st.patchItem(id, { z }); }
      if ((e.target as HTMLElement).closest("input,textarea,button,a,[data-nodrag]")) return;
      const el = cardEls.current.get(id)!;
      // NB: the z bump above re-syncs geo with a fresh object, so always look the geometry up again (never hold the old one).
      const sx = e.clientX, sy = e.clientY, ox = g0.x, oy = g0.y; let moved = false, last: PointerEvent | null = null, fx = ox, fy = oy;
      const tick = () => {
        rafPending = false; if (!last) return;
        const k = cam.current.k, nx = Math.round((ox + (last.clientX - sx) / k) * 10) / 10, ny = Math.round((oy + (last.clientY - sy) / k) * 10) / 10;
        fx = nx; fy = ny; const g = geo.current.get(id); if (g) { g.x = nx; g.y = ny; }
        el.style.transform = `translate(${nx}px, ${ny}px)`; updateLinksFor(id); positionToolbar();
      };
      let rafPending = false;
      const move = (ev: PointerEvent) => {
        if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        if (!moved) { moved = true; dragging.current = true; el.classList.add("drag"); }
        last = ev; if (!rafPending) { rafPending = true; requestAnimationFrame(tick); }
      };
      const up = () => {
        window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
        if (moved) { tick(); el.classList.remove("drag"); dragging.current = false; st.patchItem(id, { x: fx, y: fy }); }
      };
      window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    },
    resizeDown: (e, id) => {
      if (e.button !== 0) return; e.stopPropagation(); e.preventDefault(); selectItem(id);
      const g0 = geo.current.get(id)!, el = cardEls.current.get(id)!;
      const sx = e.clientX, sy = e.clientY, ow = g0.w, oh = g0.h; let last: PointerEvent | null = null, pend = false, fw = ow, fh = oh;
      dragging.current = true;
      const tick = () => {
        pend = false; if (!last) return; const k = cam.current.k;
        fw = Math.round(clamp(ow + (last.clientX - sx) / k, SIZE_LIMITS.wMin, SIZE_LIMITS.wMax)); fh = Math.round(clamp(oh + (last.clientY - sy) / k, SIZE_LIMITS.hMin, SIZE_LIMITS.hMax));
        const g = geo.current.get(id); if (g) { g.w = fw; g.h = fh; }
        el.style.width = fw + "px"; el.style.height = fh + "px"; updateLinksFor(id); positionToolbar();
      };
      const move = (ev: PointerEvent) => { last = ev; if (!pend) { pend = true; requestAnimationFrame(tick); } };
      const up = () => {
        window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
        tick(); dragging.current = false; st.patchItem(id, { w: fw, h: fh });
      };
      window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    },
    handleDown: (e, id) => {
      if (e.button !== 0) return; e.stopPropagation(); e.preventDefault(); selectItem(id);
      const g = { ...geo.current.get(id)! }, temp = tempRef.current!; let target: string | null = null;
      const start = { x: g.x + g.w, y: g.y + g.h / 2 };
      const move = (ev: PointerEvent) => {
        const vp = vpRef.current!.getBoundingClientRect(), { x, y, k } = cam.current;
        const wx = (ev.clientX - vp.left - x) / k, wy = (ev.clientY - vp.top - y) / k;
        temp.setAttribute("d", `M${start.x} ${start.y} C${start.x + 60} ${start.y} ${wx - 60} ${wy} ${wx} ${wy}`);
        const hit = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest("[data-card-id]") as HTMLElement | null;
        const tid = hit && hit.dataset.cardId !== id ? hit.dataset.cardId! : null;
        if (tid !== target) { if (target) cardEls.current.get(target)?.classList.remove("target"); if (tid) cardEls.current.get(tid)?.classList.add("target"); target = tid; }
      };
      const up = () => {
        window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
        temp.setAttribute("d", ""); rootRef.current?.classList.remove("linking");
        if (target) { cardEls.current.get(target)?.classList.remove("target"); st.addLink(id, target); }
      };
      rootRef.current?.classList.add("linking");
      window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [st.patchItem, st.addLink, updateLinksFor, positionToolbar, selectItem]);

  // background: pan
  const onVpDown = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-card-id],[data-ui]") || (e.button !== 0 && e.button !== 1)) return;
    cancelAnimationFrame(anim.current);
    const vp = vpRef.current!; vp.setPointerCapture(e.pointerId); vp.classList.add("panning");
    const sx = e.clientX, sy = e.clientY, ox = cam.current.x, oy = cam.current.y; let moved = false;
    const move = (ev: PointerEvent) => { if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return; moved = true; cam.current.x = ox + ev.clientX - sx; cam.current.y = oy + ev.clientY - sy; schedule(); };
    const up = () => {
      vp.removeEventListener("pointermove", move); vp.removeEventListener("pointerup", up); vp.removeEventListener("pointercancel", up); vp.classList.remove("panning");
      if (!moved) { selectItem(null); setConnectFrom(null); (document.activeElement as HTMLElement | null)?.blur?.(); }
    };
    vp.addEventListener("pointermove", move); vp.addEventListener("pointerup", up); vp.addEventListener("pointercancel", up);
  };

  // ── adding cards ──
  const viewCenterWorld = useCallback(() => {
    const vp = vpRef.current!, { x, y, k } = cam.current;
    return { x: (vp.clientWidth / 2 - x) / k, y: (vp.clientHeight / 2 - y) / k };
  }, []);
  // Short-lived reservations so two quick adds (before the first POST returns) can't pick the same spot.
  const reserved = useRef(new Map<number, Rect>());
  const reserveId = useRef(0);
  const place = useCallback(async (kind: ItemKind, extra: Partial<BoardItem> = {}, opts: { at?: { x: number; y: number }; focus?: boolean } = {}) => {
    const vp = vpRef.current, { x: cx, y: cy, k } = cam.current;
    const d = { w: extra.w ?? DEFAULT_SIZE[kind].w, h: extra.h ?? DEFAULT_SIZE[kind].h };
    const view: Rect | null = vp ? { x: -cx / k, y: -cy / k, w: vp.clientWidth / k, h: vp.clientHeight / k } : null;
    // Anchor: a drop point, else right next to the selected card (if it's on screen), else the viewport centre.
    let anchor = opts.at ?? viewCenterWorld();
    const sg = sel.current.item ? geo.current.get(sel.current.item) : null;
    if (!opts.at && sg && view && sg.x < view.x + view.w && sg.x + sg.w > view.x && sg.y < view.y + view.h && sg.y + sg.h > view.y) {
      anchor = { x: sg.x + sg.w + PLACE_GAP + d.w / 2, y: sg.y + d.h / 2 };
    }
    const rects: Rect[] = [...geo.current.values(), ...reserved.current.values()];
    const spot = findFreeSpot(rects, d, anchor);
    const rid = ++reserveId.current; reserved.current.set(rid, { ...spot, ...d });
    let it: BoardItem | null = null;
    try { it = await st.addItem({ kind, x: spot.x, y: spot.y, w: d.w, h: d.h, ...extra }); }
    finally { setTimeout(() => reserved.current.delete(rid), 300); }
    if (it) {
      selectItem(it.id);
      if (opts.focus !== false) setTimeout(() => (cardEls.current.get(it!.id)?.querySelector("input,textarea") as HTMLElement | null)?.focus(), 30);
      // Bring it into view if it landed off screen (pan only, keep the zoom).
      if (vp && view) {
        const m = 40, inside = spot.x >= view.x + m / k && spot.y >= view.y + m / k && spot.x + d.w <= view.x + view.w - m / k && spot.y + d.h <= view.y + view.h - m / k;
        if (!inside) tweenTo({ k, x: vp.clientWidth / 2 - (spot.x + d.w / 2) * k, y: vp.clientHeight / 2 - (spot.y + d.h / 2) * k });
      }
    }
    return it;
  }, [st.addItem, viewCenterWorld, selectItem, tweenTo]);

  // paste / drop => cards
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input,textarea,[contenteditable]"))) return;
      const txt = e.clipboardData?.getData("text/plain"); if (!txt?.trim()) return;
      e.preventDefault(); const c = classifyText(txt); place(c.kind, { title: c.title, url: c.url ?? null, content: c.content ?? "" } as any);
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null; const typing = !!t?.closest?.("input,textarea,[contenteditable]");
      if (e.key === "Escape") { setConnectFrom(null); if (!typing) selectItem(null); (t as HTMLElement | null)?.blur?.(); }
      if (!typing && (e.key === "Delete" || e.key === "Backspace")) {
        if (sel.current.item) { st.deleteItem(sel.current.item); selectItem(null); } else if (sel.current.link) { st.deleteLink(sel.current.link); setSelectedLink(null); }
      }
    };
    window.addEventListener("paste", onPaste); window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("paste", onPaste); window.removeEventListener("keydown", onKey); };
  }, [place, st.deleteItem, st.deleteLink, selectItem]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const txt = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain"); if (!txt?.trim()) return;
    const vp = vpRef.current!.getBoundingClientRect(), { x, y, k } = cam.current; const c = classifyText(txt.split("\n")[0].startsWith("http") ? txt.split("\n")[0] : txt);
    place(c.kind, { title: c.title, url: c.url ?? null, content: c.content ?? "" } as any, { at: { x: (e.clientX - vp.left - x) / k, y: (e.clientY - vp.top - y) / k } });
  };

  const addFromCopilot = useCallback(async (c: CopilotCard) => {
    const draft = { title: c.title, content: c.content, color: "ai", w: 340, h: 240 };
    if (narrow) return !!(await st.addItem({ ...draft, kind: "text", x: 0, y: items.length * 20 }));
    return !!(await place("text", draft, { focus: false }));
  }, [narrow, items.length, st.addItem, place]);

  // ── derived ──
  const selItem = items.find((i) => i.id === selectedId) ?? null;
  const counts = useMemo(() => {
    const n = (k: ItemKind) => items.filter((i) => i.kind === k).length;
    return [[n("video"), "video"], [n("link"), "link"], [n("note"), "note"], [n("text"), "text"]].filter(([c]) => (c as number) > 0).map(([c, l]) => `${c} ${l}${c === 1 ? "" : "s"}`).join(" · ");
  }, [items]);

  if (st.loadError) {
    return (
      <div className="bd" style={{ padding: 60, textAlign: "center" }}><style>{BOARDS_CSS}</style>
        <h2 style={{ fontSize: 20, fontWeight: 650, margin: "0 0 8px" }}>{st.loadError.status === 404 ? "Board not found" : "Couldn't open this board"}</h2>
        <p style={{ color: "#5f6677", margin: "0 0 18px" }}>{st.loadError.status === 404 ? "It may have been deleted, or it belongs to another account." : st.loadError.message}</p>
        <Link href="/boards"><span className="bd-btn primary" style={{ cursor: "pointer" }}><ArrowLeft size={14} /> Back to boards</span></Link>
      </div>
    );
  }
  if (!st.data || !board) return <div className="bd" style={{ display: "flex", justifyContent: "center", padding: 80 }}><style>{BOARDS_CSS}</style><Loader2 className="animate-spin" size={22} color="#2e78ef" /></div>;

  const initialChat: ChatMsg[] = st.data.chat.map((c) => ({ role: c.role === "user" ? "user" : "assistant", content: c.content }));
  const copilot = <CopilotPanel boardId={boardId} initial={initialChat} board={board} hasVoice={st.data.hasBrandVoice} dailyLimit={st.data.copilot.dailyLimit} used0={st.data.copilot.used} items={items} save={st.save} ensureSaved={st.ensureSaved} onAdd={addFromCopilot}
    onAddReference={(k) => { if (narrow) void st.addItem({ kind: k, x: 0, y: items.length * 20, w: DEFAULT_SIZE[k].w, h: DEFAULT_SIZE[k].h }); else void place(k, {}, { focus: false }); }}
    onAddContext={(id, content) => st.patchItem(id, { content })} onClose={narrow ? undefined : () => setPanelOpen(false)} />;
  const topBar = (
    <div className="bc-top" data-ui>
      <Link href="/boards"><span className="bd-btn ghost sm" style={{ cursor: "pointer" }}><ArrowLeft size={14} /> Boards</span></Link>
      <input className="bc-title" value={board.title} maxLength={MAX_BOARD_TITLE_CHARS} aria-label="Board title" onChange={(e) => st.setBoardField("title", e.target.value)} />
      <span className={`bc-status ${st.save}`} onClick={() => st.save === "error" && st.flush()} style={{ cursor: st.save === "error" ? "pointer" : "default" }}>
        <span className="dot" />{st.save === "saved" ? "Saved" : st.save === "saving" ? "Saving…" : "Not saved. Retry"}
      </span>
      <span className="bc-spacer" />
      {!narrow && !panelOpen && <button className="bd-btn sm" onClick={() => setPanelOpen(true)}><PanelRightOpen size={14} /> Copilot</button>}
    </div>
  );
  const memRow = narrow ? null : (
    <div className="bc-memrow" data-ui>
      <MemoryStrip board={board} hasVoice={st.data.hasBrandVoice} onChange={st.setBoardField} />
      <span className="bc-spacer" />
      {counts ? <span style={{ fontSize: 12, color: "#8a91a3" }}>{counts} on this board</span> : <span style={{ fontSize: 12, color: "#8a91a3" }}>Nothing on this board yet</span>}
    </div>
  );

  // ── Mobile: list fallback ──
  if (narrow) return <MobileBoard rootRef={rootRef} topBar={topBar} st={st} place={(k) => st.addItem({ kind: k, x: 0, y: items.length * 20, w: DEFAULT_SIZE[k].w, h: DEFAULT_SIZE[k].h })} copilot={copilot} />;

  const empty = items.length === 0;
  const selLink = selectedLink ? links.find((l) => l.id === selectedLink) : null;
  return (
    <div ref={rootRef} className="bd bc-root">
      <style>{BOARDS_CSS}</style>
      {topBar}
      {memRow}
      <div className="bc-body">
        <div ref={vpRef} className={`bc-vp ${connectFrom ? "connecting" : ""}`} onPointerDown={onVpDown} onDragOver={(e) => e.preventDefault()} onDrop={onDrop} tabIndex={-1}>
          <div ref={worldRef} className="bc-world">
            <svg className="bc-links" aria-hidden>
              <defs><marker id="bc-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1 9 5 1 9z" fill="#9aa7c4" /></marker></defs>
              {links.map((l) => {
                const a = geo.current.get(l.from_item) ?? items.find((i) => i.id === l.from_item), b = geo.current.get(l.to_item) ?? items.find((i) => i.id === l.to_item);
                if (!a || !b) return null; const d = linkPath(a, b);
                return (
                  <g key={l.id} ref={(g) => { if (g) linkEls.current.set(l.id, { hit: g.children[0] as SVGPathElement, ln: g.children[1] as SVGPathElement }); else linkEls.current.delete(l.id); }}>
                    <path className="hit" d={d} onPointerDown={(e) => { e.stopPropagation(); setSelectedLink(l.id); setSelectedId(null); }} />
                    <path className={`ln ${selectedLink === l.id ? "sel" : ""}`} d={d} markerEnd="url(#bc-arrow)" />
                  </g>
                );
              })}
              <path ref={tempRef} className="temp" d="" />
            </svg>
            {items.map((it) => <CardView key={it.id} item={it} selected={it.id === selectedId} api={api} />)}
          </div>

          {empty && (
            <div className="bc-float bc-empty" data-ui>
              <div className="glyph"><Sparkles size={22} /></div>
              <h3>Drop your first winner</h3>
              <p>Add a video, link, note or pasted text that's already working for you. Then ask the copilot to write from it.</p>
              <div className="row">
                <button className="bd-btn primary" onClick={() => place("video")}><Video size={14} /> Video link</button>
                <button className="bd-btn" onClick={() => place("link")}><Link2 size={14} /> Link</button>
                <button className="bd-btn" onClick={() => place("note")}><StickyNote size={14} /> Note</button>
                <button className="bd-btn" onClick={() => place("text")}><AlignLeft size={14} /> Pasted text</button>
              </div>
              <div className="tip">or paste a link anywhere with <kbd>Ctrl</kbd> <kbd>V</kbd></div>
            </div>
          )}

          {connectFrom && <div className="bc-float bc-banner" data-ui><Spline size={14} color="#2e78ef" /> Click the card to connect to <button className="bd-btn sm ghost" onClick={() => setConnectFrom(null)}>Cancel</button></div>}

          <div ref={tbRef} className="bc-float bc-sel" data-ui onPointerDown={(e) => e.stopPropagation()}>
            {selItem && !selLink && (<>
              {SWATCHES.map((s) => <button key={s.key ?? "none"} className={`sw ${(selItem.color === "ai" ? "violet" : selItem.color) === s.key || (!selItem.color && s.key === null) ? "on" : ""}`} style={{ background: s.bg }} aria-label={`Colour ${s.key ?? "white"}`} onClick={() => st.patchItem(selItem.id, { color: s.key })} />)}
              <span className="div" />
              <button className="bd-icon-btn" title="Connect to another card" onClick={() => setConnectFrom(selItem.id)}><Spline size={15} /></button>
              <button className="bd-icon-btn danger" title="Delete card" onClick={() => { st.deleteItem(selItem.id); selectItem(null); }}><Trash2 size={15} /></button>
            </>)}
            {selLink && <button className="bd-btn sm ghost" onClick={() => { st.deleteLink(selLink.id); setSelectedLink(null); }}><X size={13} /> Remove connection</button>}
          </div>

          <div className="bc-float bc-add" data-ui>
            <button onClick={() => place("note")}><span className="ic note"><StickyNote size={13} /></span><span className="lbl">Note</span></button>
            <button onClick={() => place("link")}><span className="ic link"><Link2 size={13} /></span><span className="lbl">Link</span></button>
            <button onClick={() => place("video")}><span className="ic video"><Video size={13} /></span><span className="lbl">Video</span></button>
            <button onClick={() => place("text")}><span className="ic text"><AlignLeft size={13} /></span><span className="lbl">Text</span></button>
          </div>

          <div className="bc-float bc-zoom" data-ui>
            <button className="bd-icon-btn" onClick={() => { cancelAnimationFrame(anim.current); zoomAt(1 / 1.2); }} aria-label="Zoom out"><Minus size={15} /></button>
            <span className="pct" ref={pctRef}>100%</span>
            <button className="bd-icon-btn" onClick={() => { cancelAnimationFrame(anim.current); zoomAt(1.2); }} aria-label="Zoom in"><Plus size={15} /></button>
            <span className="bc-sep" style={{ margin: "0 4px" }} />
            <button className="bd-icon-btn" onClick={() => fitView(true)} aria-label="Fit to screen" title="Fit to screen"><Maximize2 size={14} /></button>
          </div>
          {!empty && <div className="bc-float bc-hint" data-ui style={{ display: panelOpen ? "none" : "block" }}><MousePointer2 size={11} style={{ display: "inline", marginRight: 6 }} />Drag to pan · scroll to zoom</div>}
        </div>
        {panelOpen && copilot}
      </div>
    </div>
  );
}

// ── Mobile fallback: a list, not a canvas ────────────────────────────────────
function MobileBoard({ rootRef, topBar, st, place, copilot }: { rootRef: React.RefObject<HTMLDivElement>; topBar: ReactNode; st: ReturnType<typeof useBoardData>; place: (k: ItemKind) => void; copilot: ReactNode }) {
  const [tab, setTab] = useState<"cards" | "copilot">("cards");
  return (
    <div ref={rootRef} className="bd bc-root" style={{ overflow: "auto" }}>
      <style>{BOARDS_CSS}</style>
      {topBar}
      <div className="bm">
        <div className="bm-note">Phone view shows your cards as a list. Arranging on the canvas, resizing, zooming and connecting cards need a larger screen.</div>
        <div className="bm-tabs">
          <button className={`bd-btn ${tab === "cards" ? "primary" : ""}`} onClick={() => setTab("cards")}>Cards ({st.items.length})</button>
          <button className={`bd-btn ${tab === "copilot" ? "primary" : ""}`} onClick={() => setTab("copilot")}><Sparkles size={13} /> Copilot</button>
        </div>
        {tab === "cards" ? (<>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(["note", "link", "video", "text"] as ItemKind[]).map((k) => <button key={k} className="bd-btn sm" onClick={() => place(k)}><Plus size={12} /> {k === "text" ? "Text" : k[0].toUpperCase() + k.slice(1)}</button>)}
          </div>
          {st.items.length === 0 && <div className="bm-note" style={{ textAlign: "center", padding: 26 }}><b>Drop your first winner</b><br />Add a note, link, video or pasted text.</div>}
          {[...st.items].reverse().map((it) => (
            <div key={it.id} className={`bm-card bc-card ${tintClass(it)}`} style={{ position: "relative", transform: "none" }}>
              <div className="bc-chead"><span className={`bc-badge ${badgeFor(it)}`}>{badgeFor(it)}</span>
                <input className="bc-ctitle" value={it.title} maxLength={MAX_TITLE_CHARS} placeholder="Title" onChange={(e) => st.patchItem(it.id, { title: e.target.value })} />
                <button className="bd-icon-btn danger" aria-label="Delete card" onClick={() => st.deleteItem(it.id)}><Trash2 size={15} /></button></div>
              {(it.kind === "link" || it.kind === "video") && <div className={`bc-url ${!it.url || normalizeUrl(it.url).ok ? "" : "bad"}`}><Link2 size={12} /><input value={it.url ?? ""} placeholder="Paste a link (https://…)" onChange={(e) => { const v = e.target.value; st.patchItem(it.id, { url: v }, !v || normalizeUrl(v).ok ? { url: v.trim() || null } : null); }} /></div>}
              <textarea className="bc-ta" value={it.content} maxLength={MAX_CONTENT_CHARS} placeholder="Notes, transcript or text…" onChange={(e) => st.patchItem(it.id, { content: e.target.value })} />
            </div>
          ))}
        </>) : <div style={{ height: "70vh", display: "flex" }}><div style={{ flex: 1, display: "flex" }} className="cp-wrap">{copilot}</div></div>}
      </div>
      <style>{`.cp-wrap .cp{ width:100%; border:1px solid #e6e9f0; border-radius:16px; }`}</style>
    </div>
  );
}

export default function BoardCanvas() {
  const [, params] = useRoute("/boards/:id");
  const [, navigate] = useLocation();
  const id = params?.id;
  useEffect(() => { if (!id) navigate("/boards"); }, [id, navigate]);
  return (
    <ClientLayout>
      <ErrorBoundary>{id ? <Canvas key={id} boardId={id} /> : null}</ErrorBoundary>
    </ClientLayout>
  );
}
