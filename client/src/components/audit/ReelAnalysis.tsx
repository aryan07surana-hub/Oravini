import { useState } from "react";

const BLUE = "#2e78ef";
const fmt = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : String(n));
const card: React.CSSProperties = { background: "#fff", border: "1px solid rgba(16,24,40,0.08)", borderRadius: 20, padding: 24, marginBottom: 14 };
const h3: React.CSSProperties = { fontSize: 15, fontWeight: 800, color: "#101828", marginBottom: 12 };

/** Instagram image URLs expire and block hotlinking, so they are served through our cached proxy. */
export const igImg = (u?: string | null) => (u && /^https:\/\/[^/]*(cdninstagram\.com|fbcdn\.net)\//.test(u) ? `/api/audit/img?u=${encodeURIComponent(u)}` : u || null);

type ReelLite = { shortCode: string; url: string; thumb: string | null; views: number; likes: number; comments: number; hook: string; durationSec: number | null };

export function ReelCard({ reel, tone, note }: { reel: ReelLite; tone: "good" | "bad" | "neutral"; note?: string }) {
  const [broken, setBroken] = useState(false);
  const ring = tone === "good" ? "#16a34a" : tone === "bad" ? "#dc2626" : "rgba(16,24,40,0.15)";
  return (
    <a href={reel.url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none", color: "inherit", display: "block" }} data-testid={`reel-${reel.shortCode}`}>
      <div style={{ position: "relative", aspectRatio: "9 / 16", borderRadius: 14, overflow: "hidden", border: `2px solid ${ring}`, background: "linear-gradient(160deg,#dbe8ff,#f1f5ff)" }}>
        {reel.thumb && !broken && <img src={igImg(reel.thumb) || undefined} alt={reel.hook ? `Reel: ${reel.hook}` : "Instagram reel"} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
        {(!reel.thumb || broken) && <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, opacity: 0.55 }}>▶</div>}
        <div style={{ position: "absolute", left: 6, bottom: 6, background: "rgba(16,24,40,0.82)", color: "#fff", borderRadius: 8, padding: "3px 8px", fontSize: 12, fontWeight: 800 }}>▶ {fmt(reel.views)}</div>
        {reel.durationSec != null && <div style={{ position: "absolute", right: 6, top: 6, background: "rgba(16,24,40,0.7)", color: "#fff", borderRadius: 8, padding: "2px 6px", fontSize: 10, fontWeight: 700 }}>{reel.durationSec}s</div>}
      </div>
      <p style={{ fontSize: 11, color: "rgba(16,24,40,0.6)", marginTop: 6 }}>♥ {fmt(reel.likes)} · 💬 {fmt(reel.comments)}</p>
      {reel.hook && <p style={{ fontSize: 12, color: "rgba(16,24,40,0.85)", lineHeight: 1.35, marginTop: 2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" as const, overflow: "hidden" }}>"{reel.hook}"</p>}
      {note && <p style={{ fontSize: 11.5, color: tone === "bad" ? "#b91c1c" : "#15803d", lineHeight: 1.35, marginTop: 4, fontWeight: 600 }}>{note}</p>}
    </a>
  );
}

const Findings = ({ title, items, good }: { title: string; items: string[]; good: boolean }) => !items.length ? null : (
  <div style={{ background: good ? "rgba(22,163,74,0.05)" : "rgba(220,38,38,0.05)", border: `1px solid ${good ? "rgba(22,163,74,0.22)" : "rgba(220,38,38,0.2)"}`, borderRadius: 14, padding: "14px 16px", marginBottom: 10 }}>
    <p style={{ fontSize: 13, fontWeight: 800, color: good ? "#15803d" : "#b91c1c", marginBottom: 8 }}>{good ? "✅" : "⚠️"} {title}</p>
    {items.map((x, i) => <p key={i} style={{ fontSize: 13.5, lineHeight: 1.5, color: "rgba(16,24,40,0.85)", marginBottom: 6 }}>{good ? "✓" : "✗"} {x}</p>)}
  </div>
);

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div style={{ flex: 1, minWidth: 0, background: "rgba(16,24,40,0.03)", border: "1px solid rgba(16,24,40,0.07)", borderRadius: 12, padding: "12px 8px", textAlign: "center" }}>
    <p style={{ fontSize: 19, fontWeight: 800, color: "#101828" }}>{value}</p><p style={{ fontSize: 11, color: "rgba(16,24,40,0.55)" }}>{label}</p>
  </div>
);

const grid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 };

/** Shown on the public audit result: the headline numbers, best 3 and worst 2 reels, two findings each. */
export function ReelTeaser({ t }: { t: any }) {
  if (!t) return null;
  return (
    <div style={{ ...card, border: `1px solid ${BLUE}30` }} data-testid="reel-teaser">
      <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", color: BLUE, textTransform: "uppercase", marginBottom: 6 }}>Reel deep-dive</p>
      <h3 style={{ fontSize: 19, fontWeight: 900, color: "#101828", marginBottom: 8 }}>I looked at your last {t.count} reels</h3>
      {t.summary && <p style={{ fontSize: 14, color: "rgba(16,24,40,0.75)", lineHeight: 1.6, marginBottom: 14 }}>{t.summary}</p>}
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <Stat label="Median views" value={fmt(t.medianViews)} /><Stat label="Average views" value={fmt(t.avgViews)} />{t.reelsPerWeek != null && <Stat label="Reels / week" value={String(t.reelsPerWeek)} />}
      </div>
      <Findings title="What's working" items={t.working || []} good />
      <Findings title="What's not working" items={t.notWorking || []} good={false} />
      <p style={{ ...h3, marginTop: 16 }}>🏆 Your best reels</p>
      <div style={grid}>{t.best.map((r: ReelLite) => <ReelCard key={r.shortCode} reel={r} tone="good" />)}</div>
      {t.worst?.length > 0 && <><p style={{ ...h3, marginTop: 18 }}>📉 Your weakest reels</p><div style={grid}>{t.worst.map((r: ReelLite) => <ReelCard key={r.shortCode} reel={r} tone="bad" />)}</div></>}
      {t.lockedCount > 0 && <p style={{ fontSize: 13, color: "rgba(16,24,40,0.6)", marginTop: 16, textAlign: "center" }}>🔒 {t.lockedCount} more reels analysed, with a note on why each one worked or didn't, in your full report.</p>}
    </div>
  );
}

const Bars = ({ rows }: { rows: { label: string; count: number; avgViews: number }[] }) => {
  const max = Math.max(1, ...rows.map(r => r.avgViews));
  return <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{rows.map(r => (
    <div key={r.label} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12.5 }}>
      <span style={{ width: 130, color: "rgba(16,24,40,0.8)" }}>{r.label} <span style={{ color: "rgba(16,24,40,0.4)" }}>({r.count})</span></span>
      <div style={{ flex: 1, background: "rgba(16,24,40,0.06)", borderRadius: 6, height: 10 }}><div style={{ width: `${(r.avgViews / max) * 100}%`, background: BLUE, height: 10, borderRadius: 6 }} /></div>
      <span style={{ width: 52, textAlign: "right", fontWeight: 700 }}>{fmt(r.avgViews)}</span>
    </div>))}</div>;
};

/** Full report: everything, including every reel with its own note. `a` is report.reelAnalysis. */
export function ReelFull({ a }: { a: any }) {
  if (!a?.stats) return null;
  const s = a.stats, ai = a.ai, notes: Record<string, string> = ai?.notes || {};
  const good = new Set((s.best || []).map((r: any) => r.shortCode)), bad = new Set((s.worst || []).map((r: any) => r.shortCode));
  const working = ai?.working?.length ? ai.working : s.working, notWorking = ai?.notWorking?.length ? ai.notWorking : s.notWorking;
  return (
    <div style={{ display: "flex", flexDirection: "column" }} data-testid="reel-full">
      <div style={card}>
        <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", color: BLUE, textTransform: "uppercase", marginBottom: 6 }}>Reel deep-dive</p>
        <h2 style={{ fontSize: 20, fontWeight: 900, color: "#101828", marginBottom: 8 }}>I looked at your last {s.count} reels{s.spanDays ? ` (${s.spanDays} days)` : ""}</h2>
        {ai?.summary && <p style={{ fontSize: 14, color: "rgba(16,24,40,0.75)", lineHeight: 1.6, marginBottom: 14 }}>{ai.summary}</p>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Stat label="Median views" value={fmt(s.medianViews)} /><Stat label="Average views" value={fmt(s.avgViews)} /><Stat label="Avg likes" value={fmt(s.avgLikes)} /><Stat label="Avg comments" value={fmt(s.avgComments)} />
          {s.reelsPerWeek != null && <Stat label="Reels / week" value={String(s.reelsPerWeek)} />}{s.engagementRate != null && <Stat label="Engagement" value={`${s.engagementRate}%`} />}
        </div>
      </div>
      <div style={card}><Findings title="What's working" items={working} good /><Findings title="What's not working" items={notWorking} good={false} /></div>
      {(s.hooks?.length > 0 || s.durations?.length > 0) && (
        <div style={card}>
          <p style={h3}>📊 Average views by pattern</p>
          {s.hooks?.length > 0 && <><p style={{ fontSize: 12, color: "rgba(16,24,40,0.55)", marginBottom: 8 }}>Hook style (how the caption opens)</p><Bars rows={s.hooks} /></>}
          {s.durations?.length > 0 && <><p style={{ fontSize: 12, color: "rgba(16,24,40,0.55)", margin: "14px 0 8px" }}>Reel length</p><Bars rows={s.durations} /></>}
          <p style={{ fontSize: 11, color: "rgba(16,24,40,0.45)", marginTop: 10 }}>Only groups with 3 or more reels are shown.</p>
        </div>
      )}
      <div style={card}>
        <p style={h3}>🎬 All {a.reels.length} reels, newest first</p>
        <div style={grid}>{a.reels.map((r: any) => <ReelCard key={r.shortCode} reel={r} tone={good.has(r.shortCode) ? "good" : bad.has(r.shortCode) ? "bad" : "neutral"} note={notes[r.shortCode]} />)}</div>
        <p style={{ fontSize: 11, color: "rgba(16,24,40,0.45)", marginTop: 12 }}>Green is a top reel, red is a weak one. If a thumbnail is missing, Instagram has expired it. Tap a reel to open it.</p>
      </div>
      {ai?.nextReels?.length > 0 && <div style={card}><p style={h3}>💡 Make these next</p>{ai.nextReels.map((x: string, i: number) => <p key={i} style={{ fontSize: 14, lineHeight: 1.55, color: "rgba(16,24,40,0.85)", marginBottom: 8 }}><b style={{ color: BLUE }}>{i + 1}.</b> {x}</p>)}</div>}
    </div>
  );
}
