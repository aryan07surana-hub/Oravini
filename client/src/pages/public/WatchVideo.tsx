import { useState, useEffect, useRef, useCallback } from "react";
import { useParams } from "wouter";
import {
  Lock, Play, Clock, ChevronRight, AlertCircle, Download,
  Loader2, Share2, Check, Copy, Eye, MessageSquare, Subtitles, Send,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AnnotationOverlay, TurnstileOverlay, InteractiveCTAOverlay,
  useActiveInteractive, type InteractiveElement,
} from "@/components/video-marketing/InteractiveOverlays";
import { OraviniBadge, type WatermarkPosition } from "@/components/video-marketing/OraviniBadge";

const GOLD = "#2e78ef";

const REACTION_EMOJIS = ["👍", "❤️", "😂", "🎉", "👏", "🔥"];

function fmtTs(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

// ── Loom-style viewer comments + emoji reactions on the public watch page ────
function WatchComments({ videoId, videoRef, currentTime }: { videoId: string; videoRef: React.RefObject<HTMLVideoElement | null>; currentTime: number }) {
  const [comments, setComments] = useState<any[]>([]);
  const [name, setName] = useState(() => (typeof localStorage !== "undefined" && localStorage.getItem("oravini_viewer_name")) || "");
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);

  const load = useCallback(() => {
    fetch(`/api/screen-recordings/${videoId}/comments`).then(r => r.json()).then(d => { if (Array.isArray(d)) setComments(d); }).catch(() => {});
  }, [videoId]);
  useEffect(() => { load(); }, [load]);

  const post = async (payload: { text?: string; emoji?: string }) => {
    if (posting) return;
    setPosting(true);
    try {
      if (name.trim()) localStorage.setItem("oravini_viewer_name", name.trim());
      const r = await fetch(`/api/screen-recordings/${videoId}/comments`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, name: name.trim() || undefined, timestamp: Math.floor(currentTime) }),
      });
      if (r.ok) { setText(""); load(); }
    } catch {} finally { setPosting(false); }
  };

  const seek = (t: number) => {
    const v = videoRef.current;
    if (v && typeof t === "number") { v.currentTime = t; v.play().catch(() => {}); }
  };

  return (
    <div className="px-5 py-4 space-y-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
      {/* Reactions row */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.25)" }}>React</span>
        {REACTION_EMOJIS.map((e) => (
          <button key={e} onClick={() => post({ emoji: e })}
            className="px-2.5 py-1.5 rounded-lg text-base transition-all hover:scale-110"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}>
            {e}
          </button>
        ))}
      </div>

      {/* Comment form */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name"
            className="bg-zinc-800/60 border-zinc-700/60 text-white h-9 text-xs max-w-[180px]" />
          <span className="text-[10px]" style={{ color: `${GOLD}90` }}>at {fmtTs(currentTime)}</span>
        </div>
        <div className="flex items-center gap-2">
          <Input value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) post({ text: text.trim() }); }}
            placeholder="Add a comment at this moment..."
            className="bg-zinc-800/60 border-zinc-700/60 text-white h-10 text-sm flex-1" />
          <Button onClick={() => text.trim() && post({ text: text.trim() })} disabled={posting || !text.trim()}
            className="h-10 px-4 rounded-lg text-xs font-bold" style={{ background: GOLD, color: "#000" }}>
            {posting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          </Button>
        </div>
      </div>

      {/* Comment list */}
      {comments.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5" style={{ color: "rgba(255,255,255,0.25)" }}>
            <MessageSquare className="w-3 h-3" /> {comments.length} comment{comments.length !== 1 ? "s" : ""}
          </p>
          {comments.map((c: any) => (
            <div key={c.id} className="flex items-start gap-2.5 p-2.5 rounded-xl" style={{ background: "rgba(255,255,255,0.03)" }}>
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold flex-shrink-0"
                style={{ background: `${GOLD}20`, color: GOLD }}>
                {(c.userName || "?").slice(0, 1).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-white">{c.userName || "Anonymous"}</span>
                  <button onClick={() => seek(c.timestamp)}
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded hover:opacity-80"
                    style={{ background: `${GOLD}15`, color: GOLD }}>
                    {fmtTs(c.timestamp || 0)}
                  </button>
                </div>
                {c.text && <p className="text-sm mt-0.5 leading-relaxed" style={{ color: "rgba(255,255,255,0.8)" }}>{c.text}</p>}
              </div>
              {c.emoji && <span className="text-lg flex-shrink-0">{c.emoji}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Transcript panel (from the auto-generated .vtt captions) ─────────────────
function TranscriptPanel({ vttUrl, videoRef, currentTime }: { vttUrl: string; videoRef: React.RefObject<HTMLVideoElement | null>; currentTime: number }) {
  const [cues, setCues] = useState<{ start: number; end: number; text: string }[]>([]);
  useEffect(() => {
    fetch(vttUrl).then(r => r.text()).then((vtt) => {
      const out: { start: number; end: number; text: string }[] = [];
      const blocks = vtt.split(/\n\s*\n/);
      for (const b of blocks) {
        const m = b.match(/(\d+):(\d+):(\d+)\.(\d+)\s*-->\s*(\d+):(\d+):(\d+)\.(\d+)\s*\n([\s\S]+)/);
        if (!m) continue;
        const start = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / 1000;
        const end = (+m[5]) * 3600 + (+m[6]) * 60 + (+m[7]) + (+m[8]) / 1000;
        out.push({ start, end, text: m[9].trim() });
      }
      setCues(out);
    }).catch(() => {});
  }, [vttUrl]);

  if (!cues.length) return null;
  return (
    <div className="px-5 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
      <p className="text-[10px] font-bold uppercase tracking-widest mb-3 flex items-center gap-1.5" style={{ color: "rgba(255,255,255,0.25)" }}>
        <Subtitles className="w-3 h-3" /> Transcript
      </p>
      <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
        {cues.map((c, i) => {
          const active = currentTime >= c.start && currentTime < c.end;
          return (
            <button key={i} onClick={() => { const v = videoRef.current; if (v) { v.currentTime = c.start; v.play().catch(() => {}); } }}
              className="w-full flex items-start gap-3 px-2 py-1.5 rounded-lg text-left transition-all hover:bg-white/[0.04]"
              style={active ? { background: `${GOLD}14` } : undefined}>
              <span className="text-[10px] font-mono mt-0.5 flex-shrink-0" style={{ color: active ? GOLD : "rgba(255,255,255,0.3)" }}>{fmtTs(c.start)}</span>
              <span className="text-xs leading-relaxed" style={{ color: active ? "#fff" : "rgba(255,255,255,0.6)" }}>{c.text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function getEmbedUrl(url: string): string {
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&?/\s]+)/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}?rel=0&modestbranding=1`;
  const vim = url.match(/vimeo\.com\/(\d+)/);
  if (vim) return `https://player.vimeo.com/video/${vim[1]}?dnt=1`;
  return url;
}

function isDirectVideo(url: string): boolean {
  return /\.(mp4|mov|webm|ogg|mkv|m4v)(\?.*)?$/i.test(url);
}

function isEmbedUrl(url: string): boolean {
  return url.includes("youtube.com") || url.includes("youtu.be") ||
    url.includes("vimeo.com") || url.includes("wistia") || url.includes("loom.com");
}

function UrgencyBar({ text, endsAt }: { text: string; endsAt?: string | null }) {
  const [timeLeft, setTimeLeft] = useState("");
  useEffect(() => {
    if (!endsAt) return;
    const tick = () => {
      const diff = new Date(endsAt).getTime() - Date.now();
      if (diff <= 0) { setTimeLeft("00:00:00"); return; }
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      setTimeLeft(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [endsAt]);
  return (
    <div className="flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold" style={{ background: `linear-gradient(90deg, #b45309, ${GOLD}, #b45309)`, color: "#000" }}>
      <Clock className="w-4 h-4 flex-shrink-0" />
      <span>{text.replace("{timer}", timeLeft || "00:00:00")}</span>
    </div>
  );
}

function SocialShare({ title, url }: { title: string; url: string }) {
  const [copied, setCopied] = useState(false);

  const copyLink = () => {
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareX = () => window.open(`https://x.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`, "_blank");
  const shareLinkedIn = () => window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`, "_blank");

  return (
    <div className="flex items-center gap-2">
      <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.2)" }}>Share</span>
      <button onClick={shareX}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all hover:opacity-80"
        style={{ background: "rgba(255,255,255,0.06)", color: "#e1e1e1", border: "1px solid rgba(255,255,255,0.1)" }}>
        𝕏
      </button>
      <button onClick={shareLinkedIn}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all hover:opacity-80"
        style={{ background: "rgba(10,102,194,0.15)", color: "#0a66c2", border: "1px solid rgba(10,102,194,0.25)" }}>
        in
      </button>
      <button onClick={copyLink}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all hover:opacity-80"
        style={{ background: `${GOLD}12`, color: GOLD, border: `1px solid ${GOLD}28` }}>
        {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
        {copied ? "Copied!" : "Copy link"}
      </button>
    </div>
  );
}

export default function WatchVideo() {
  const params = useParams<{ id: string }>();
  const videoId = params?.id;

  const [video, setVideo] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [gateUnlocked, setGateUnlocked] = useState(false);
  const [gateForm, setGateForm] = useState({ name: "", email: "" });
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState("");
  const [chapters, setChapters] = useState<any[]>([]);
  const [ctas, setCtas] = useState<any[]>([]);
  const [ended, setEnded] = useState(false);
  const [viewTracked, setViewTracked] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const viewSessionRef = useRef<number | null>(null);
  const [interactive, setInteractive] = useState<InteractiveElement[]>([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [passedTurnstileIds, setPassedTurnstileIds] = useState<Set<string>>(new Set());
  const [dismissedCtaIds, setDismissedCtaIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!videoId) return;
    fetch(`/api/video/${videoId}/public`)
      .then(r => r.json())
      .then(d => {
        if (d.message) setError(d.message);
        else { setVideo(d); if (!d.leadGateEnabled) setGateUnlocked(true); }
        setLoading(false);
      })
      .catch(() => { setError("Could not load video."); setLoading(false); });
  }, [videoId]);

  useEffect(() => {
    if (!videoId || !gateUnlocked) return;
    fetch(`/api/video/${videoId}/chapters`).then(r => r.json()).then(setChapters).catch(() => {});
    fetch(`/api/video/${videoId}/ctas`).then(r => r.json()).then(setCtas).catch(() => {});
    fetch(`/api/video/${videoId}/interactive`).then(r => r.json()).then(setInteractive).catch(() => {});
  }, [videoId, gateUnlocked]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onTime = () => setCurrentTime(v.currentTime);
    v.addEventListener("timeupdate", onTime);
    return () => v.removeEventListener("timeupdate", onTime);
  }, [gateUnlocked]);

  const interactiveState = useActiveInteractive(interactive, currentTime, passedTurnstileIds, dismissedCtaIds);

  useEffect(() => {
    if (interactiveState.type === "turnstile" && videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
  }, [interactiveState.type]);

  // Per-viewer analytics: start a named session on first play, heartbeat every 5s
  const startViewSession = useCallback(() => {
    if (!videoId || viewSessionRef.current) return;
    let visitor = "";
    try {
      visitor = localStorage.getItem("oravini_viewer_name") || "";
      if (!visitor) {
        let gid = localStorage.getItem("oravini_guest_id");
        if (!gid) { gid = Math.random().toString(36).slice(2, 8); localStorage.setItem("oravini_guest_id", gid); }
        visitor = `Guest-${gid}`;
      }
    } catch { visitor = "Anonymous"; }
    fetch(`/api/video/${videoId}/view-session`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorId: visitor, referrer: document.referrer || null }),
    }).then(r => r.ok ? r.json() : null).then(d => { if (d?.id) viewSessionRef.current = d.id; }).catch(() => {});
  }, [videoId]);

  useEffect(() => {
    const iv = setInterval(() => {
      const v = videoRef.current;
      if (!v || !viewSessionRef.current || !videoId || !v.duration) return;
      fetch(`/api/video/${videoId}/view-session/${viewSessionRef.current}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          watchedSeconds: Math.floor(v.currentTime),
          completionPct: Math.min(100, Math.round((v.currentTime / v.duration) * 100)),
        }),
      }).catch(() => {});
    }, 5000);
    return () => clearInterval(iv);
  }, [videoId]);

  const trackView = useCallback(() => {
    if (!videoId || viewTracked) return;
    setViewTracked(true);
    fetch(`/api/video-events/${videoId}/view`, { method: "POST" }).catch(() => {});
    startViewSession();
  }, [videoId, viewTracked, startViewSession]);

  // Loom-style instant share: a fresh link shows "processing" while the upload lands
  useEffect(() => {
    if (!video || video.videoUrl) return;
    const iv = setInterval(() => {
      fetch(`/api/video/${videoId}/public`).then(r => r.json()).then(d => { if (d && d.videoUrl) setVideo(d); }).catch(() => {});
    }, 4000);
    return () => clearInterval(iv);
  }, [video, videoId]);

  const handleGate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gateForm.name.trim() || !gateForm.email.trim()) { setGateError("Name and email required"); return; }
    setGateLoading(true); setGateError("");
    try {
      const r = await fetch(`/api/video/${videoId}/gate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(gateForm),
      });
      if (!r.ok) { const d = await r.json(); setGateError(d.message || "Failed"); return; }
      setGateUnlocked(true);
    } catch { setGateError("Network error. Try again."); }
    finally { setGateLoading(false); }
  };

  // ─────────────────────────────────────────────────────────────────────────────

  if (loading) return (
    <div className="flex items-center justify-center min-h-screen" style={{ background: "#040406" }}>
      <Loader2 className="w-6 h-6 animate-spin" style={{ color: GOLD }} />
    </div>
  );

  if (error) return (
    <div className="flex flex-col items-center justify-center min-h-screen gap-3" style={{ background: "#040406" }}>
      <AlertCircle className="w-8 h-8 text-zinc-600" />
      <p className="text-zinc-400 text-sm font-medium">{error}</p>
    </div>
  );

  if (!video) return null;

  if (!video.videoUrl) return (
    <div className="flex flex-col items-center justify-center min-h-screen gap-3" style={{ background: "#040406" }}>
      <Loader2 className="w-8 h-8 animate-spin" style={{ color: GOLD }} />
      <p className="text-zinc-300 text-sm font-semibold">{video.title || "Recording"}</p>
      <p className="text-zinc-500 text-xs">This recording is being processed — it usually lands within a minute. This page updates itself.</p>
    </div>
  );

  const isExpired = video.expiresAt && new Date(video.expiresAt) < new Date();
  if (isExpired) return (
    <div className="flex flex-col items-center justify-center min-h-screen gap-3" style={{ background: "#040406" }}>
      <Clock className="w-8 h-8 text-zinc-600" />
      <p className="text-zinc-400 text-sm font-medium">This video has expired.</p>
    </div>
  );

  const embed   = isEmbedUrl(video.videoUrl);
  const direct  = isDirectVideo(video.videoUrl);
  const hasChapters = chapters.length > 0;
  const showWatermark = video.showOraviniWatermark !== false;
  const brandColor = video.brandColor || GOLD;
  const endScreen = (() => { try { const c = JSON.parse(video.endScreenConfig || "{}"); return c && c.enabled ? c : null; } catch { return null; } })();
  const pageUrl = typeof window !== "undefined" ? window.location.href : "";

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "#040406", color: "#fff" }}>
      {video.urgencyText && <UrgencyBar text={video.urgencyText} endsAt={video.urgencyEndsAt} />}

      {/* ── Header strip ── */}
      <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
        <div className="flex items-center gap-2">
          {video.logoUrl ? (
            <img src={video.logoUrl} alt="" className="h-6 max-w-[140px] object-contain rounded" />
          ) : (
            <>
              <div className="w-6 h-6 rounded-md flex items-center justify-center" style={{ background: `linear-gradient(135deg, ${brandColor}, #b8962f)` }}>
                <Play className="w-3 h-3 text-black" />
              </div>
              <span className="text-[11px] font-black tracking-widest uppercase" style={{ color: brandColor }}>ORAVINI</span>
            </>
          )}
        </div>
        {video.views != null && (
          <div className="flex items-center gap-1.5 text-[10px] text-zinc-600">
            <Eye className="w-3 h-3" /> {video.views} view{video.views !== 1 ? "s" : ""}
          </div>
        )}
      </div>

      {/* ── Lead Gate ── */}
      {!gateUnlocked ? (
        <div className="flex-1 flex flex-col items-center justify-center px-4 py-16">
          <div className="w-full max-w-sm">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-6"
              style={{ background: `${brandColor}14`, border: `1px solid ${brandColor}30` }}>
              <Lock className="w-7 h-7" style={{ color: brandColor }} />
            </div>
            <h2 className="text-xl font-black text-white text-center mb-1">{video.title}</h2>
            {video.description && <p className="text-sm text-zinc-500 text-center mb-6 leading-relaxed">{video.description}</p>}
            <p className="text-xs text-zinc-400 text-center mb-5">Enter your details to watch this video free.</p>
            <form onSubmit={handleGate} className="space-y-3">
              <Input placeholder="Your name" value={gateForm.name}
                onChange={e => setGateForm(f => ({ ...f, name: e.target.value }))}
                className="bg-zinc-800 border-zinc-700 text-white h-11" />
              <Input type="email" placeholder="Your email" value={gateForm.email}
                onChange={e => setGateForm(f => ({ ...f, email: e.target.value }))}
                className="bg-zinc-800 border-zinc-700 text-white h-11" />
              {gateError && <p className="text-xs text-red-400">{gateError}</p>}
              <Button type="submit" disabled={gateLoading} className="w-full h-11 font-bold text-sm"
                style={{ background: brandColor, color: "#000" }}>
                {gateLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Play className="w-4 h-4 mr-2" /> Watch Now</>}
              </Button>
            </form>
          </div>
        </div>
      ) : (
        <div className={`flex-1 flex ${hasChapters ? "flex-row" : "flex-col"}`}>

          {/* ── Player area ── */}
          <div className={`${hasChapters ? "flex-1" : "w-full max-w-5xl mx-auto px-0"}`}>

            {/* Video */}
            <div className="relative w-full" style={{ aspectRatio: "16/9", background: "#000" }}>
              {embed ? (
                <iframe src={getEmbedUrl(video.videoUrl)} className="absolute inset-0 w-full h-full"
                  allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                  allowFullScreen title={video.title} onLoad={trackView} />
              ) : direct ? (
                <video ref={videoRef} src={video.videoUrl} className="absolute inset-0 w-full h-full"
                  controls playsInline onPlay={trackView} onEnded={() => setEnded(true)}
                  poster={video.thumbnailUrl || undefined}
                  controlsList={video.allowDownload ? undefined : "nodownload"}
                  crossOrigin="anonymous">
                  {video.captionUrl && <track kind="captions" src={video.captionUrl} label="English" default />}
                </video>
              ) : (
                <iframe src={video.videoUrl} className="absolute inset-0 w-full h-full"
                  allow="autoplay; fullscreen" allowFullScreen title={video.title} onLoad={trackView} />
              )}

              <OraviniBadge position={(video.oraviniWatermarkPosition || "bottom-right") as WatermarkPosition}
                show={showWatermark} variant="player" />

              {ended && endScreen && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-5 text-center px-6"
                  style={{ background: "rgba(0,0,0,0.9)", backdropFilter: "blur(6px)" }}>
                  {endScreen.ctaText && <h3 className="text-xl md:text-2xl font-bold text-white max-w-lg">{endScreen.ctaText}</h3>}
                  <div className="flex items-center gap-3 flex-wrap justify-center">
                    {endScreen.ctaUrl && (
                      <a href={endScreen.ctaUrl} target="_blank" rel="noopener noreferrer"
                        className="px-6 py-3 rounded-xl font-bold text-sm text-white"
                        style={{ background: brandColor }}>
                        {endScreen.ctaButtonText || "Learn more"}
                      </a>
                    )}
                    {endScreen.showReplay !== false && (
                      <button onClick={() => { const v = videoRef.current; if (v) { v.currentTime = 0; v.play().catch(() => {}); } setEnded(false); }}
                        className="px-6 py-3 rounded-xl font-semibold text-sm"
                        style={{ border: "1px solid rgba(255,255,255,0.25)", color: "rgba(255,255,255,0.85)" }}>
                        Watch again
                      </button>
                    )}
                  </div>
                </div>
              )}

              {interactiveState.type === "playing" && interactiveState.annotations?.map((el: any) => (
                <AnnotationOverlay key={el.id} element={el} brandColor={brandColor} videoId={videoId} />
              ))}
              {interactiveState.type === "playing" && interactiveState.cta && (
                <InteractiveCTAOverlay element={interactiveState.cta} brandColor={brandColor} videoId={videoId}
                  onDismiss={() => setDismissedCtaIds(prev => new Set([...Array.from(prev), interactiveState.cta!.id]))} />
              )}
              {interactiveState.type === "turnstile" && (
                <TurnstileOverlay element={interactiveState.element} brandColor={brandColor} videoId={videoId}
                  onPass={() => {
                    setPassedTurnstileIds(prev => new Set([...Array.from(prev), interactiveState.element.id]));
                    videoRef.current?.play();
                  }}
                  onSkip={interactiveState.element.skipAllowed ? () => {
                    setPassedTurnstileIds(prev => new Set([...Array.from(prev), interactiveState.element.id]));
                    videoRef.current?.play();
                  } : undefined} />
              )}
            </div>

            {/* ── Info bar below player ── */}
            <div className="px-5 py-4 space-y-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <h1 className="text-lg font-black text-white leading-tight">{video.title}</h1>
                  {video.description && (
                    <p className="text-sm text-zinc-500 mt-1 leading-relaxed">{video.description}</p>
                  )}
                </div>
                {video.allowDownload && direct && (
                  <a href={video.videoUrl} download
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold flex-shrink-0 transition-all hover:opacity-80"
                    style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "#a1a1aa" }}>
                    <Download className="w-3.5 h-3.5" /> Download
                  </a>
                )}
              </div>

              {/* Social share row */}
              <div className="flex items-center justify-between flex-wrap gap-3">
                <SocialShare title={video.title} url={pageUrl} />
                {video.views != null && (
                  <span className="text-[10px] text-zinc-700 flex items-center gap-1">
                    <Eye className="w-3 h-3" /> {video.views} views
                  </span>
                )}
              </div>
            </div>

            {/* Transcript + viewer comments/reactions (screen recordings) */}
            {video.videoType === "screen_recording" && video.captionUrl && (
              <TranscriptPanel vttUrl={video.captionUrl} videoRef={videoRef} currentTime={currentTime} />
            )}
            {video.videoType === "screen_recording" && (
              <WatchComments videoId={videoId!} videoRef={videoRef} currentTime={currentTime} />
            )}

            {/* Active CTAs */}
            {ctas.filter((c: any) => c.isActive).map((cta: any) => (
              <div key={cta.id} className="mx-5 my-3 flex items-center justify-between gap-3 px-4 py-3 rounded-xl"
                style={{ background: `${brandColor}12`, border: `1px solid ${brandColor}30` }}>
                <p className="text-sm font-semibold text-white truncate">{cta.text}</p>
                <a href={cta.url} target="_blank" rel="noopener noreferrer"
                  onClick={() => fetch(`/api/video-ctas/${cta.id}/click`, { method: "POST" }).catch(() => {})}
                  className="flex-shrink-0 px-4 py-1.5 rounded-lg text-xs font-black hover:opacity-90 transition-all"
                  style={{ background: brandColor, color: "#000" }}>
                  {cta.buttonText || "Learn More"}
                </a>
              </div>
            ))}
          </div>

          {/* ── Chapters sidebar ── */}
          {hasChapters && (
            <div className="w-72 flex-shrink-0 flex flex-col overflow-hidden"
              style={{ borderLeft: "1px solid rgba(255,255,255,0.06)", background: "#0c0c10" }}>
              <div className="px-4 py-3 flex-shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <p className="text-[10px] font-black uppercase tracking-wider" style={{ color: `${brandColor}80` }}>Chapters</p>
              </div>
              <div className="flex-1 overflow-y-auto">
                {chapters.map((ch: any, i: number) => {
                  const start = ch.startSeconds ?? ch.startTimeSec ?? 0;
                  return (
                    <button key={ch.id}
                      onClick={() => { if (videoRef.current && start) videoRef.current.currentTime = start; }}
                      className="w-full flex items-start gap-3 px-4 py-3 text-left transition-all hover:bg-white/[0.04]"
                      style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                      <span className="text-[10px] font-bold mt-0.5 flex-shrink-0" style={{ color: `${brandColor}70` }}>
                        {start != null ? `${Math.floor(start / 60)}:${String(Math.floor(start % 60)).padStart(2, "0")}` : String(i + 1).padStart(2, "0")}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{ch.title}</p>
                        {ch.description && <p className="text-[10px] text-zinc-600 mt-0.5 line-clamp-2">{ch.description}</p>}
                      </div>
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-700 flex-shrink-0 mt-0.5" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Footer ── */}
      <div className="flex items-center justify-center gap-1.5 py-3" style={{ borderTop: "1px solid rgba(255,255,255,0.04)" }}>
        <div className="w-4 h-4 rounded flex items-center justify-center" style={{ background: `linear-gradient(135deg, ${GOLD}, #b8962f)` }}>
          <Play className="w-2 h-2 text-black" />
        </div>
        <span className="text-[10px] text-zinc-700">Powered by <span className="font-bold" style={{ color: `${GOLD}60` }}>Oravini</span></span>
      </div>
    </div>
  );
}
