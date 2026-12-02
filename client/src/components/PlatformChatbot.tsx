import { useState, useRef, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import { apiRequest } from "@/lib/queryClient";
import { Bot, X, Send, Loader2, ChevronDown, Copy, Check, ThumbsUp, ThumbsDown, MessageSquarePlus, Sparkles } from "lucide-react";

const GOLD = "#d4b461";
const SESSION_KEY = "oravi_chat_v2";

// ── Types ─────────────────────────────────────────────────────────────────────

type Message = {
  role: "user" | "assistant";
  content: string;
  followUps?: string[];
  // A checkout link Oravi proposed. Nothing is created until the user taps Confirm.
  checkoutProposal?: { title: string; price: number; redirectUrl: string; status?: "created" | "cancelled"; link?: string } | null;
};

// ── Session storage ───────────────────────────────────────────────────────────

function loadSession(): Message[] {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Message[]) : [];
  } catch { return []; }
}

function saveSession(msgs: Message[]) {
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(msgs.slice(-40))); } catch { }
}

function clearSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch { }
}

// ── API (streaming) ───────────────────────────────────────────────────────────

async function chatWithOravi(
  messages: { role: string; content: string }[],
  context: string,
  onToken: (token: string) => void
): Promise<{ reply: string; followUps: string[]; checkoutProposal?: Message["checkoutProposal"] }> {
  const r = await fetch("/api/platform/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ messages, context }),
  });
  if (!r.ok) throw new Error("Chat failed");
  if (!r.body) throw new Error("No stream");

  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let reply = "";
  let followUps: string[] = [];
  let checkoutProposal: Message["checkoutProposal"] = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const raw = line.slice(6).trim();
      try {
        const parsed = JSON.parse(raw);
        if (parsed.t) onToken(parsed.t);
        if (parsed.done) { reply = parsed.reply; followUps = parsed.followUps || []; checkoutProposal = parsed.checkoutProposal || null; }
        if (parsed.error) throw new Error(parsed.error);
      } catch { /* ignore parse errors on individual chunks */ }
    }
  }
  return { reply, followUps, checkoutProposal };
}

async function sendFeedback(content: string, vote: "up" | "down", context: string) {
  await fetch("/api/platform/ai/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ messageContent: content, vote, context }),
  }).catch(() => null);
}

async function saveSessionToDB(messages: Message[]) {
  await fetch("/api/platform/chat/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ messages: messages.map(m => ({ role: m.role, content: m.content })) }),
  }).catch(() => null);
}

async function loadSessionFromDB(): Promise<Message[]> {
  try {
    const r = await fetch("/api/platform/chat/session", { credentials: "include" });
    const d = await r.json();
    return (d.messages || []) as Message[];
  } catch { return []; }
}

// ── Markdown renderer ─────────────────────────────────────────────────────────

function inlineFormat(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**"))
      return <strong key={i} className="font-bold text-white">{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2)
      return <em key={i} className="italic text-zinc-300">{part.slice(1, -1)}</em>;
    if (part.startsWith("`") && part.endsWith("`"))
      return <code key={i} className="px-1 py-0.5 rounded text-xs font-mono bg-zinc-700 text-amber-300">{part.slice(1, -1)}</code>;
    return <span key={i}>{part}</span>;
  });
}

function renderMarkdown(text: string): React.ReactNode[] {
  const lines = text.split("\n");
  const nodes: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\d+\.\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) { items.push(lines[i].replace(/^\d+\.\s/, "")); i++; }
      nodes.push(
        <ol key={`ol-${i}`} className="list-none space-y-1.5 my-1.5">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="font-black flex-shrink-0 mt-0.5 text-xs w-4 text-right" style={{ color: GOLD }}>{idx + 1}.</span>
              <span>{inlineFormat(item)}</span>
            </li>
          ))}
        </ol>
      );
      continue;
    }
    if (/^[-•]\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-•]\s/.test(lines[i])) { items.push(lines[i].replace(/^[-•]\s/, "")); i++; }
      nodes.push(
        <ul key={`ul-${i}`} className="list-none space-y-1.5 my-1.5">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="flex-shrink-0 mt-1.5 w-1.5 h-1.5 rounded-full" style={{ background: GOLD }} />
              <span>{inlineFormat(item)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }
    if (/^━+/.test(line) || /^\*\*[^*]+\*\*$/.test(line.trim())) {
      const label = line.replace(/^━+\s*/, "").replace(/\*\*/g, "").trim();
      if (label) nodes.push(<p key={`h-${i}`} className="font-black text-xs mt-3 mb-1" style={{ color: GOLD }}>{label}</p>);
      i++; continue;
    }
    if (/^---+$/.test(line.trim())) { nodes.push(<hr key={`hr-${i}`} className="border-zinc-700 my-2" />); i++; continue; }
    if (line.trim() === "") { nodes.push(<div key={`sp-${i}`} className="h-1" />); i++; continue; }
    nodes.push(<p key={`p-${i}`} className="leading-relaxed">{inlineFormat(line)}</p>);
    i++;
  }
  return nodes;
}

// ── Page metadata ─────────────────────────────────────────────────────────────

type PageMeta = { label: string; greeting: string; questions: { category: string; qs: string[] }[] };

function getPageMeta(pathname: string): PageMeta {
  if (pathname.startsWith("/video-marketing")) return {
    label: "Video Marketing",
    greeting: "You're on Video Marketing. Working on a webinar, uploading a video, or setting up a channel? I can walk you through any of it.",
    questions: [
      { category: "Webinars", qs: ["How do I create and go live with a webinar?", "How do I invite a panelist?", "How do I set up webinar reminder emails?"] },
      { category: "Video Hosting", qs: ["How do I upload and share a video?", "How do I embed a video on my website?", "How do I create a public video channel?"] },
      { category: "Analytics", qs: ["How do I see webinar analytics?", "Why is my video getting 0 views?", "How do I create an automated replay webinar?"] },
    ],
  };
  if (pathname.startsWith("/dm-automation") || pathname.startsWith("/dm-hub") || pathname.startsWith("/dm-tracker")) return {
    label: "DM Automation",
    greeting: "DM Automation — great for growing on Instagram. Setting up keyword triggers, managing conversations, or building a sequence?",
    questions: [
      { category: "Setup", qs: ["How do I connect my Instagram?", "How do I set up a keyword DM trigger?", "How do DM sequences work?"] },
      { category: "Strategy", qs: ["What keywords should I use?", "How do I use DMs to get leads?", "What should my auto-reply say?"] },
    ],
  };
  if (pathname.startsWith("/tracking") || pathname.startsWith("/content-analyser")) return {
    label: "Tracking & Analytics",
    greeting: "Tracking — let's look at what the numbers are telling you. Analysing your own account or a competitor?",
    questions: [
      { category: "Your analytics", qs: ["How do I read my Instagram analytics?", "What is a good engagement rate?", "Why is my YouTube CTR low?"] },
      { category: "Competitors", qs: ["How do I track a competitor?", "What metrics matter most?"] },
    ],
  };
  if (pathname.startsWith("/ai-ideas") || pathname.startsWith("/ai-coach")) return {
    label: "Content Tools",
    greeting: "Content tools — generating ideas, improving what you've written, or researching your niche?",
    questions: [
      { category: "Ideas & research", qs: ["How do I generate content ideas for my niche?", "How do I find stronger content angles?"] },
      { category: "Writing", qs: ["How do I improve my content with AI Coach?", "How do I write a viral hook?"] },
    ],
  };
  if (pathname.startsWith("/ai-design") || pathname.startsWith("/carousel-studio") || pathname.startsWith("/brand-kit") || pathname.startsWith("/story-generator") || pathname.startsWith("/lead-magnet")) return {
    label: "Design Studio",
    greeting: "Design Studio — creating graphics, carousels, a lead magnet, or setting up your brand kit?",
    questions: [
      { category: "Design", qs: ["How do I generate a branded graphic?", "How do I build a carousel post?", "How do I create an Instagram Story?"] },
      { category: "Brand & lead gen", qs: ["How do I set up my Brand Kit?", "How do I create a PDF lead magnet?"] },
    ],
  };
  if (pathname.includes("scheduler")) return {
    label: "Scheduling",
    greeting: "Scheduling — getting your content calendar set up. Which platform are you scheduling for, or is it a setup issue?",
    questions: [
      { category: "Scheduling posts", qs: ["How do I schedule a post?", "Can I schedule for multiple platforms?", "How do I connect my social accounts?"] },
      { category: "Strategy", qs: ["What are the best times to post on Instagram?", "How many times a week should I post?"] },
    ],
  };
  if (pathname.startsWith("/crm")) return {
    label: "CRM",
    greeting: "CRM — managing your pipeline and contacts. What do you need, deal tracking, contact import, or activity logging?",
    questions: [
      { category: "Contacts & deals", qs: ["How do I add a contact to the CRM?", "How do I set up a deal pipeline?", "How do I import contacts from CSV?"] },
      { category: "Tracking", qs: ["How do I log a call or meeting?", "How do I filter contacts by tag?"] },
    ],
  };
  if (pathname.startsWith("/tools")) return {
    label: "Tools",
    greeting: "Tools Hub — building a form or setting up a webinar funnel?",
    questions: [
      { category: "Forms", qs: ["How do I create a lead capture form?", "How do I share my form?", "How do I view form responses?"] },
      { category: "Webinar funnels", qs: ["How do I set up a webinar funnel?", "How do I see webinar registrations?"] },
    ],
  };
  if (pathname.startsWith("/credits")) return {
    label: "Credits",
    greeting: "Credits page — need to understand how credits work or top up your balance?",
    questions: [
      { category: "Credits", qs: ["How do credits work?", "Which AI features use credits?", "How do I buy more credits?", "Why did my credits run out so fast?"] },
    ],
  };
  if (pathname.startsWith("/settings")) return {
    label: "Settings",
    greeting: "Settings — upgrading your plan, connecting accounts, or managing your profile?",
    questions: [
      { category: "Plan & billing", qs: ["How do I upgrade my plan?", "What's included in each plan?", "How do I cancel my subscription?"] },
      { category: "Connections", qs: ["How do I connect my Instagram?", "How do I connect YouTube?", "How do I connect Gmail?"] },
    ],
  };
  if (pathname.startsWith("/dashboard")) return {
    label: "Dashboard",
    greeting: "Hey! I'm Oravi — I know every feature on this platform. What do you want to work on today?",
    questions: [
      { category: "Getting started", qs: ["What should I set up first?", "How do I connect my social accounts?", "Which plan should I be on?"] },
      { category: "Features", qs: ["How do I host a webinar?", "How do I automate Instagram DMs?", "How do I schedule posts?"] },
      { category: "Troubleshooting", qs: ["A feature isn't showing in my sidebar", "My credits ran out", "How do I upgrade my plan?"] },
    ],
  };
  return {
    label: "Oravini",
    greeting: "Hey! I'm Oravi — I know every feature on this platform. Ask me anything and I'll give you a straight answer.",
    questions: [
      { category: "Getting started", qs: ["What should I do first?", "What's included in my plan?", "How do credits work?"] },
      { category: "Features", qs: ["How do I host a webinar?", "How do I automate Instagram DMs?", "How do I schedule posts?"] },
      { category: "Troubleshooting", qs: ["Why aren't my emails sending?", "Why is my delivery rate low?", "A feature isn't in my sidebar"] },
    ],
  };
}

// ── Copy button ───────────────────────────────────────────────────────────────

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  function copy() {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }
  return (
    <button onClick={copy} className="opacity-0 group-hover:opacity-60 hover:!opacity-100 transition-opacity p-1 rounded hover:bg-zinc-700 text-zinc-600 hover:text-zinc-400" title="Copy">
      {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
    </button>
  );
}

// ── Thumbs feedback ───────────────────────────────────────────────────────────

function ThumbsFeedback({ content, context }: { content: string; context: string }) {
  const [voted, setVoted] = useState<"up" | "down" | null>(null);
  function vote(v: "up" | "down") {
    if (voted) return;
    setVoted(v);
    sendFeedback(content, v, context);
  }
  return (
    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-60 transition-opacity">
      <button
        onClick={() => vote("up")}
        className={`p-1 rounded hover:bg-zinc-700 transition-colors ${voted === "up" ? "text-emerald-400 !opacity-100" : "text-zinc-600 hover:text-zinc-400"}`}
        title="Good answer"
      >
        <ThumbsUp className="w-3 h-3" />
      </button>
      <button
        onClick={() => vote("down")}
        className={`p-1 rounded hover:bg-zinc-700 transition-colors ${voted === "down" ? "text-red-400 !opacity-100" : "text-zinc-600 hover:text-zinc-400"}`}
        title="Bad answer"
      >
        <ThumbsDown className="w-3 h-3" />
      </button>
    </div>
  );
}

// ── Message bubble ────────────────────────────────────────────────────────────

// ── Checkout link confirmation (Oravini Payments) ────────────────────────────
function CheckoutProposalCard({ p, onResolve }: { p: NonNullable<Message["checkoutProposal"]>; onResolve: (u: Partial<NonNullable<Message["checkoutProposal"]>>) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const cents = Math.round(p.price * 100);
  const fee = Math.max(1, Math.round((cents * 150) / 10000));
  const usd = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  async function confirm() {
    setBusy(true); setErr("");
    try {
      const status: any = await apiRequest("GET", "/api/whop-platform/status");
      if (!status?.enabled) throw new Error("Payments are not switched on yet.");
      if (!status?.account) throw new Error("Connect your own Whop account on the Oravini Payments page first, then confirm again.");
      const r: any = await apiRequest("POST", "/api/whop-platform/checkouts", { title: p.title, price: p.price, redirectUrl: p.redirectUrl || "" });
      if (!r?.checkout?.link) throw new Error(r?.message || "Could not create the link.");
      onResolve({ status: "created", link: r.checkout.link });
    } catch (e: any) { setErr(e?.message || "Could not create the link."); }
    finally { setBusy(false); }
  }
  if (p.status === "cancelled") return <p className="text-[11px] text-zinc-500 px-1">Link not created.</p>;
  return (
    <div className="rounded-xl p-3 space-y-2 text-xs" style={{ background: `${GOLD}0d`, border: `1px solid ${GOLD}40` }} data-testid="checkout-proposal">
      <p className="font-bold text-zinc-100">{p.status === "created" ? "Checkout link created" : "Confirm this checkout link"}</p>
      <div className="text-zinc-300 space-y-0.5">
        <div className="flex justify-between"><span>Name</span><b>{p.title}</b></div>
        <div className="flex justify-between"><span>Price (one-time, USD)</span><b>{usd(cents)}</b></div>
        <div className="flex justify-between"><span>Oravini fee (1.5%)</span><span>{usd(fee)}</span></div>
        {p.redirectUrl && <div className="flex justify-between gap-2"><span>After payment</span><span className="truncate">{p.redirectUrl}</span></div>}
      </div>
      {p.status === "created" ? (
        <div className="space-y-1">
          <p className="break-all text-zinc-300">{p.link}</p>
          <button className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: GOLD }}
            onClick={async () => { try { await navigator.clipboard.writeText(p.link || ""); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { } }}>
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <button disabled={busy} onClick={confirm} data-testid="button-confirm-proposal" className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-40" style={{ background: GOLD }}>
            {busy ? "Creating..." : "Confirm and create"}
          </button>
          <button disabled={busy} onClick={() => onResolve({ status: "cancelled" })} className="px-3 py-1.5 rounded-lg text-xs text-zinc-300 border border-zinc-700">Cancel</button>
        </div>
      )}
      {err && <p className="text-red-400">{err}</p>}
    </div>
  );
}

function Bubble({ role, content, context }: { role: "user" | "assistant"; content: string; context: string }) {
  const isUser = role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"} items-end gap-1 group`}>
      {!isUser && (
        <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0 mb-0.5" style={{ background: `${GOLD}20` }}>
          <Bot className="w-3 h-3" style={{ color: GOLD }} />
        </div>
      )}
      <div
        className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${isUser ? "rounded-br-sm font-medium" : "rounded-bl-sm bg-zinc-800 text-zinc-300"}`}
        style={isUser ? { background: `linear-gradient(135deg, ${GOLD}, #b8962e)`, color: "#000" } : {}}
      >
        {isUser ? content : renderMarkdown(content)}
      </div>
      {!isUser && (
        <div className="flex flex-col gap-0.5 mb-0.5">
          <CopyButton text={content} />
          <ThumbsFeedback content={content} context={context} />
        </div>
      )}
    </div>
  );
}

// ── Streaming bubble — shows live tokens with blinking cursor ─────────────────

function StreamingBubble({ content }: { content: string }) {
  return (
    <div className="flex items-end gap-1 justify-start">
      <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0 mb-0.5" style={{ background: `${GOLD}20` }}>
        <Bot className="w-3 h-3" style={{ color: GOLD }} />
      </div>
      <div className="max-w-[80%] rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs leading-relaxed bg-zinc-800 text-zinc-300">
        {renderMarkdown(content)}
        <span
          className="inline-block w-0.5 h-3 ml-0.5 align-middle rounded-full animate-pulse"
          style={{ background: GOLD }}
        />
      </div>
    </div>
  );
}

// ── Follow-up chips ───────────────────────────────────────────────────────────

function FollowUpChips({ chips, onSelect }: { chips: string[]; onSelect: (q: string) => void }) {
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5 pl-7 mt-1">
      {chips.map(q => (
        <button
          key={q}
          onClick={() => onSelect(q)}
          className="text-[10px] px-2.5 py-1.5 rounded-lg border transition-all hover:scale-[1.02] active:scale-95 text-left"
          style={{ borderColor: `${GOLD}35`, background: `${GOLD}08`, color: GOLD }}
        >
          {q}
        </button>
      ))}
    </div>
  );
}

// ── Typing indicator (shown before first token arrives) ───────────────────────

function TypingIndicator() {
  return (
    <div className="flex items-end gap-1.5 justify-start">
      <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: `${GOLD}20` }}>
        <Bot className="w-3 h-3" style={{ color: GOLD }} />
      </div>
      <div className="bg-zinc-800 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1">
        <span className="w-1.5 h-1.5 rounded-full bg-zinc-500 animate-bounce" style={{ animationDelay: "0ms" }} />
        <span className="w-1.5 h-1.5 rounded-full bg-zinc-500 animate-bounce" style={{ animationDelay: "150ms" }} />
        <span className="w-1.5 h-1.5 rounded-full bg-zinc-500 animate-bounce" style={{ animationDelay: "300ms" }} />
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function PlatformChatbot() {
  const [location] = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>(() => loadSession());
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [unread, setUnread] = useState(0);
  const [dbLoaded, setDbLoaded] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  if (location.startsWith("/portal") || location === "/login" || location === "/register") return null;

  const meta = getPageMeta(location);
  const hasMessages = messages.length > 0;

  useEffect(() => {
    if (open && !dbLoaded) {
      setDbLoaded(true);
      loadSessionFromDB().then(dbMsgs => {
        if (dbMsgs.length > messages.length) {
          setMessages(dbMsgs);
          saveSession(dbMsgs);
        }
      });
    }
  }, [open]);

  useEffect(() => {
    if (messages.length === 0) return;
    saveSession(messages);
    saveSessionToDB(messages);
  }, [messages]);

  useEffect(() => {
    if (open) {
      setUnread(0);
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [open]);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent, loading, open]);

  const clearChat = useCallback(() => {
    setMessages([]);
    clearSession();
    saveSessionToDB([]);
    setInput("");
  }, []);

  async function send(text?: string) {
    const msg = (text || input).trim();
    if (!msg || loading) return;
    const userMsg: Message = { role: "user", content: msg };
    const newMsgs = [...messages, userMsg];
    setMessages(newMsgs);
    setInput("");
    setLoading(true);
    let streamBuf = "";
    setStreamingContent("");
    try {
      const d = await chatWithOravi(
        newMsgs.map(m => ({ role: m.role, content: m.content })),
        meta.label,
        (token) => {
          streamBuf += token;
          setStreamingContent(streamBuf);
        }
      );
      setStreamingContent("");
      setMessages(prev => [...prev, {
        role: "assistant",
        content: d.reply,
        followUps: d.followUps || [],
        checkoutProposal: d.checkoutProposal || null,
      }]);
      if (!open) setUnread(n => n + 1);
    } catch {
      setStreamingContent("");
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "Something went wrong. Try again — or contact **support@oravini.com** if it keeps happening.",
      }]);
    } finally {
      setLoading(false);
    }
  }

  const lastAssistantIdx = messages.map((m, i) => m.role === "assistant" ? i : -1).filter(i => i >= 0).at(-1) ?? -1;

  return (
    <>
      {/* Floating button */}
      <button
        onClick={() => setOpen(v => !v)}
        title="Ask Oravi — your Oravini assistant"
        className="fixed bottom-6 right-6 w-14 h-14 rounded-full flex items-center justify-center shadow-2xl z-50 transition-all duration-200 hover:scale-110 active:scale-95"
        style={{ background: `linear-gradient(135deg, ${GOLD}, #b8962e)` }}
      >
        {open ? <X className="w-6 h-6 text-black" /> : <Bot className="w-6 h-6 text-black" />}
        {!open && unread > 0 && (
          <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 text-white text-xs flex items-center justify-center font-black">{unread}</span>
        )}
      </button>

      {/* Chat panel */}
      {open && (
        <div
          className="fixed bottom-24 right-6 rounded-2xl border border-zinc-700 shadow-2xl z-50 flex flex-col overflow-hidden"
          style={{ width: 376, height: 560, background: "#080810" }}
        >
          {/* Header */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-zinc-800 flex-shrink-0" style={{ background: `${GOLD}08` }}>
            <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${GOLD}25` }}>
              <Bot className="w-4 h-4" style={{ color: GOLD }} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-white text-sm font-black">Oravi</p>
                <span className="text-[9px] px-1.5 py-0.5 rounded-full font-semibold" style={{ background: `${GOLD}20`, color: GOLD }}>AI</span>
              </div>
              <p className="text-xs text-zinc-500 truncate">
                {loading
                  ? <span style={{ color: GOLD }}>Thinking…</span>
                  : hasMessages
                    ? `${messages.length} message${messages.length !== 1 ? "s" : ""} · ${meta.label}`
                    : `Ask me anything about ${meta.label}`}
              </p>
            </div>
            <div className="flex items-center gap-1">
              {hasMessages && (
                <button onClick={clearChat} title="New chat" className="text-zinc-600 hover:text-zinc-400 transition-colors p-1.5 rounded-lg hover:bg-zinc-800">
                  <MessageSquarePlus className="w-4 h-4" />
                </button>
              )}
              <button onClick={() => setOpen(false)} className="text-zinc-600 hover:text-zinc-400 transition-colors p-1.5 rounded-lg hover:bg-zinc-800">
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {!hasMessages ? (
              <div className="space-y-4">
                {/* Greeting bubble */}
                <div className="flex items-end gap-1.5">
                  <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: `${GOLD}20` }}>
                    <Bot className="w-3 h-3" style={{ color: GOLD }} />
                  </div>
                  <div className="bg-zinc-800 rounded-2xl rounded-bl-sm px-3.5 py-2.5 max-w-[84%]">
                    <p className="text-xs text-zinc-300 leading-relaxed">{meta.greeting}</p>
                  </div>
                </div>

                {/* Capabilities hint */}
                <div className="flex items-center gap-2 px-1">
                  <Sparkles className="w-3 h-3 flex-shrink-0" style={{ color: GOLD }} />
                  <p className="text-[10px] text-zinc-600">I can answer questions, diagnose issues, and give strategy advice — just ask.</p>
                </div>

                {/* Flat questions by category — all visible, no accordion */}
                <div className="space-y-3 pb-1">
                  {meta.questions.map(cat => (
                    <div key={cat.category}>
                      <p className="text-[10px] font-bold uppercase tracking-wider px-1 mb-1.5" style={{ color: `${GOLD}80` }}>{cat.category}</p>
                      <div className="space-y-1">
                        {cat.qs.map(q => (
                          <button
                            key={q}
                            onClick={() => send(q)}
                            disabled={loading}
                            className="w-full text-left text-xs px-3.5 py-2.5 rounded-xl border transition-all hover:border-yellow-500/30 hover:bg-zinc-800/80 active:scale-[0.99] text-zinc-400 hover:text-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed"
                            style={{ borderColor: `${GOLD}18`, background: `${GOLD}04` }}
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((m, i) => (
                  <div key={i} className="space-y-2">
                    <Bubble role={m.role} content={m.content} context={meta.label} />
                    {m.role === "assistant" && m.checkoutProposal && (
                      <CheckoutProposalCard p={m.checkoutProposal} onResolve={(u) => {
                        setMessages(prev => { const next = prev.map((x, k) => k === i && x.checkoutProposal ? { ...x, checkoutProposal: { ...x.checkoutProposal, ...u } } : x); saveSession(next); return next; });
                      }} />
                    )}
                    {m.role === "assistant" && i === lastAssistantIdx && !loading && (m.followUps?.length ?? 0) > 0 && (
                      <FollowUpChips chips={m.followUps!} onSelect={send} />
                    )}
                  </div>
                ))}
                {streamingContent && <StreamingBubble content={streamingContent.split(/\n?CHECKOUT_PROPOSAL:/)[0]} />}
                {loading && !streamingContent && <TypingIndicator />}
              </>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="p-3 border-t border-zinc-800 flex gap-2 flex-shrink-0" style={{ background: `${GOLD}03` }}>
            <input
              ref={inputRef}
              placeholder={loading ? "Oravi is thinking…" : hasMessages ? "Ask a follow-up…" : `Ask anything about ${meta.label}…`}
              value={input}
              onChange={e => setInput(e.target.value)}
              disabled={loading}
              onKeyDown={e => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
              }}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-zinc-700 bg-zinc-900 text-white text-xs focus:outline-none focus:border-yellow-500/50 placeholder-zinc-600 disabled:opacity-50"
            />
            <button
              onClick={() => send()}
              disabled={!input.trim() || loading}
              className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 disabled:opacity-30 transition-all hover:scale-105 active:scale-95"
              style={{ background: `linear-gradient(135deg, ${GOLD}, #b8962e)` }}
            >
              {loading
                ? <Loader2 className="w-3.5 h-3.5 text-black animate-spin" />
                : <Send className="w-3.5 h-3.5 text-black" />}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
