import WorkWithUsCta from "@/components/workWithUs/WorkWithUsCta";
import { ReelTeaser } from "@/components/audit/ReelAnalysis";
import PhoneInput from "@/components/PhoneInput";
import { useState, useEffect, useRef } from "react";
import { Link, useLocation } from "wouter";

const GOLD = "#2e78ef";
const CALENDLY = "https://calendly.com/aryan07surana/30min";

const CONTENT_TYPES = [
  "Reels & Short Videos",
  "Carousels & Infographics",
  "Long-form Videos",
  "Stories",
  "Live Streams",
  "Blog & Written Content",
  "Podcasts",
  "User-Generated / Collabs",
];

const STRUGGLES = [
  "Not growing fast enough",
  "Don't know what to post",
  "Low engagement on posts",
  "No monetisation strategy",
  "Content burnout & inconsistency",
  "Can't convert followers to buyers",
  "Algorithm keeps changing",
  "No time to create content",
];

const GOALS = [
  "Grow my audience fast",
  "Land brand deals & sponsorships",
  "Sell digital products or courses",
  "Coaching & consulting",
  "Build a personal brand",
  "Replace my 9–5 income",
  "All of the above",
];

interface AuditForm {
  niche: string;
  contentTypes: string[];
  targetAudience: string;
  struggles: string[];
  goals: string[];
  instagramUrl: string;
  stage: string; postingFrequency: string; hoursPerWeek: string; currentRevenue: string; currentOffer: string; pastAttempts: string; competitor: string;
}

interface IgProfile {
  found: boolean;
  username: string;
  fullName?: string;
  followers?: number;
  following?: number;
  posts?: number;
  bio?: string;
  profilePic?: string;
  verified?: boolean;
  isPrivate?: boolean;
}

type Step = "intro" | 1 | 2 | 3 | 4 | 5 | "scanning" | "ig-found" | "extra" | "contact" | "processing" | "report";

const STAGES = ["Just starting (under 3 months)", "Posting but little traction", "Growing steadily", "Already earning from my audience"];
const FREQUENCIES = ["Less than once a week", "1-2 times a week", "3-5 times a week", "Daily or more"];
const HOURS = ["Under 2 hours", "2-5 hours", "5-10 hours", "10+ hours"];
const REVENUE = ["Nothing yet", "Under $500/mo", "$500-$2,000/mo", "$2,000-$10,000/mo", "$10,000+/mo"];

/** Ratio that always fits its tile: 1145530 -> "1.1Mx". */
function ffFmt(followers: number, following: number): string {
  if (!following) return "–";
  const r = followers / following;
  if (r < 100) return `${+r.toFixed(1)}x`;
  return `${r >= 1e6 ? +(r / 1e6).toFixed(1) + "M" : r >= 1e3 ? +(r / 1e3).toFixed(1) + "K" : Math.round(r)}x`;
}

function ProgressBar({ current, total }: { current: number; total: number }) {
  return (
    <div style={{ width: "100%", height: 4, background: "rgba(16,24,40,0.08)", borderRadius: 2, marginBottom: 28, overflow: "hidden" }}>
      <div style={{ height: "100%", background: `linear-gradient(90deg, ${GOLD}, #4f93ff)`, borderRadius: 2, width: `${(current / total) * 100}%`, transition: "width 0.4s ease" }} />
    </div>
  );
}

function MultiChip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{
      padding: "9px 14px", borderRadius: 8,
      border: `1.5px solid ${selected ? GOLD : "rgba(16,24,40,0.1)"}`,
      background: selected ? `${GOLD}18` : "rgba(16,24,40,0.03)",
      color: selected ? GOLD : "rgba(16,24,40,0.77)",
      fontSize: 13, fontWeight: selected ? 700 : 400, cursor: "pointer", transition: "all 0.15s",
      whiteSpace: "nowrap",
    }}>
      {selected ? "✓ " : ""}{label}
    </button>
  );
}

function CheckRow({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{
      width: "100%", textAlign: "left", padding: "13px 16px", borderRadius: 10,
      border: `1.5px solid ${selected ? GOLD : "rgba(16,24,40,0.1)"}`,
      background: selected ? `${GOLD}15` : "rgba(16,24,40,0.03)",
      color: selected ? GOLD : "rgba(16,24,40,0.87)",
      fontSize: 14, fontWeight: selected ? 700 : 500, cursor: "pointer", transition: "all 0.18s",
      display: "flex", alignItems: "center", gap: 10,
    }}>
      <span style={{
        width: 17, height: 17, borderRadius: 4,
        border: `2px solid ${selected ? GOLD : "rgba(16,24,40,0.2)"}`,
        background: selected ? GOLD : "transparent",
        flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {selected && <span style={{ color: "#ffffff", fontSize: 10, fontWeight: 900 }}>✓</span>}
      </span>
      {label}
    </button>
  );
}

function ScanningScreen({ username, profileData }: { username: string; profileData: IgProfile | null }) {
  const [idx, setIdx] = useState(0);
  const steps = [
    "Connecting to Instagram…",
    `Locating @${username}…`,
    "Found profile! Loading data…",
    "Scanning followers & following…",
    "Analyzing post history…",
    "Reading bio & profile info…",
    "Calculating engagement metrics…",
    "Checking content patterns…",
    "Finalizing scan…",
  ];
  useEffect(() => {
    const t = setInterval(() => setIdx(i => Math.min(i + 1, steps.length - 1)), 1400);
    return () => clearInterval(t);
  }, []);
  
  const showProfile = idx >= 2 && profileData?.found;
  
  return (
    <div style={{ textAlign: "center", padding: "40px 0" }}>
      {/* Animated Instagram-style loader */}
      <div style={{ position: "relative", width: 100, height: 100, margin: "0 auto 24px" }}>
        {showProfile && profileData?.profilePic ? (
          <>
            <img 
              src={profileData.profilePic} 
              alt={username}
              style={{ 
                width: 100, 
                height: 100, 
                borderRadius: "50%", 
                objectFit: "cover",
                border: `3px solid ${GOLD}`,
                animation: "fadeIn 0.5s ease"
              }} 
            />
            <div style={{ 
              position: "absolute", 
              inset: -6, 
              borderRadius: "50%", 
              border: `3px solid ${GOLD}30`, 
              borderTop: `3px solid ${GOLD}`, 
              animation: "spin 1.5s linear infinite" 
            }} />
          </>
        ) : (
          <div style={{ 
            width: 100, 
            height: 100, 
            borderRadius: "50%", 
            border: `3px solid ${GOLD}30`, 
            borderTop: `3px solid ${GOLD}`, 
            animation: "spin 1s linear infinite",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(16,24,40,0.03)",
            fontSize: 32
          }}>
            📸
          </div>
        )}
      </div>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
      `}</style>
      
      <h3 style={{ fontSize: 20, fontWeight: 800, color: "#101828", marginBottom: 10 }}>
        {showProfile ? `Scanning @${profileData?.username || username}` : `📡 Connecting to Instagram`}
      </h3>
      
      {showProfile && profileData?.fullName && (
        <p style={{ fontSize: 14, color: "rgba(16,24,40,0.62)", marginBottom: 12 }}>
          {profileData.fullName}
        </p>
      )}
      
      <p style={{ fontSize: 14, color: GOLD, fontWeight: 600, minHeight: 22 }}>{steps[idx]}</p>
      
      {/* Progress indicators */}
      {showProfile && (
        <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 8, maxWidth: 280, margin: "20px auto 0" }}>
          {[
            { label: "Profile Data", done: idx >= 3 },
            { label: "Follower Analysis", done: idx >= 4 },
            { label: "Content Review", done: idx >= 6 },
            { label: "Engagement Metrics", done: idx >= 7 },
          ].map(({ label, done }) => (
            <div key={label} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12 }}>
              <div style={{ 
                width: 16, 
                height: 16, 
                borderRadius: "50%", 
                background: done ? GOLD : "rgba(16,24,40,0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transition: "all 0.3s"
              }}>
                {done && <span style={{ color: "#ffffff", fontSize: 10, fontWeight: 900 }}>✓</span>}
              </div>
              <span style={{ color: done ? "rgba(16,24,40,0.82)" : "rgba(16,24,40,0.42)", transition: "all 0.3s" }}>
                {label}
              </span>
            </div>
          ))}
        </div>
      )}
      
      <p style={{ fontSize: 12, color: "rgba(16,24,40,0.25)", marginTop: 16 }}>Pulling live data from Instagram…</p>
    </div>
  );
}

function ProcessingScreen({ profile, done }: { profile: IgProfile | null; done: boolean }) {
  const [t, setT] = useState(0);
  useEffect(() => { const start = Date.now(); const i = setInterval(() => setT((Date.now() - start) / 1000), 100); return () => clearInterval(i); }, []);
  const has = !!profile?.found;
  const user = profile?.username ? `@${profile.username}` : "your profile";
  // Paced for ~20 seconds: eases toward ~90% by 20s, jumps to 100% when the audit is ready.
  const pct = done ? 100 : Math.min(96, 100 * (1 - Math.exp(-t / 8.5)));
  const stages: { at: number; text: string; done: string }[] = [
    { at: 0, text: `Connecting to ${user}`, done: "Profile connected" },
    { at: 3, text: has ? "Pulling your latest reels" : "Reading your answers", done: has ? "Reels collected" : "Answers read" },
    { at: 7, text: "Reading views, likes and comments", done: "Performance mapped" },
    { at: 11, text: "Finding the hooks that win", done: "Winning patterns found" },
    { at: 14, text: "Benchmarking against your niche", done: "Niche benchmark done" },
    { at: 17, text: "Writing your 90-day plan", done: "Plan written" },
  ];
  const cur = done ? stages.length : stages.filter(x => t >= x.at).length - 1;
  const facts = [
    has && profile?.followers ? `${fmtNum(profile.followers)} followers to analyse` : null,
    has && profile?.posts ? `${fmtNum(profile.posts)} posts on the grid` : null,
    "Checking which hooks hold attention",
    "Comparing your best and worst reels",
    "Looking for your repeatable winners",
  ].filter(Boolean) as string[];
  const fact = facts[Math.floor(t / 3.5) % facts.length];
  return (
    <div style={{ textAlign: "center", padding: "36px 0 28px" }} data-testid="audit-processing">
      <style>{`
        @keyframes oraPulse { 0%{transform:scale(1);opacity:.55} 100%{transform:scale(1.7);opacity:0} }
        @keyframes oraTile { 0%,100%{opacity:.25;transform:scale(.96)} 50%{opacity:1;transform:scale(1)} }
        @keyframes oraScan { 0%{top:-4%} 100%{top:100%} }
        @keyframes oraPop { 0%{transform:scale(.4);opacity:0} 100%{transform:scale(1);opacity:1} }
        @keyframes oraShine { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
      `}</style>
      <div style={{ position: "relative", width: 96, height: 96, margin: "0 auto 22px" }}>
        {[0, 0.8].map(d => <span key={d} style={{ position: "absolute", inset: 0, borderRadius: "50%", border: `2px solid ${GOLD}`, animation: `oraPulse 2.2s ${d}s ease-out infinite` }} />)}
        {profile?.profilePic
          ? <img src={profile.profilePic} alt="" referrerPolicy="no-referrer" style={{ position: "relative", width: 96, height: 96, borderRadius: "50%", objectFit: "cover", border: `3px solid ${GOLD}` }} />
          : <div style={{ position: "relative", width: 96, height: 96, borderRadius: "50%", background: `linear-gradient(135deg, ${GOLD}, #1d5fd6)`, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 36, fontWeight: 900 }}>O</div>}
      </div>
      <h3 style={{ fontSize: 22, fontWeight: 800, color: "#101828", marginBottom: 4 }}>{done ? "Your audit is ready" : `Auditing ${user}`}</h3>
      <p style={{ fontSize: 13, color: "rgba(16,24,40,0.5)", marginBottom: 18, minHeight: 18 }}>{done ? "Opening your results…" : fact}</p>

      {/* reel scanner */}
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6, maxWidth: 360, margin: "0 auto 18px", padding: 8, borderRadius: 14, background: "rgba(46,120,239,0.05)", border: `1px solid ${GOLD}25`, overflow: "hidden" }}>
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} style={{ aspectRatio: "9 / 12", borderRadius: 6, background: `linear-gradient(160deg, ${GOLD}55, ${GOLD}18)`, animation: done ? undefined : `oraTile 2.4s ${(i % 6) * 0.18 + Math.floor(i / 6) * 0.5}s ease-in-out infinite`, opacity: done ? 1 : undefined }} />
        ))}
        {!done && <div style={{ position: "absolute", left: 0, right: 0, height: 3, background: `linear-gradient(90deg, transparent, ${GOLD}, transparent)`, boxShadow: `0 0 12px ${GOLD}`, animation: "oraScan 2s linear infinite" }} />}
      </div>

      {/* progress bar */}
      <div style={{ maxWidth: 360, margin: "0 auto 6px", height: 10, borderRadius: 8, background: "rgba(16,24,40,0.08)", overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", borderRadius: 8, transition: "width .25s linear", background: `linear-gradient(90deg, ${GOLD}, #6ea8ff, ${GOLD})`, backgroundSize: "200% 100%", animation: "oraShine 2.2s linear infinite" }} />
      </div>
      <p style={{ fontSize: 12, fontWeight: 700, color: GOLD, marginBottom: 18 }}>{Math.round(pct)}%</p>

      {/* checklist */}
      <div style={{ display: "flex", flexDirection: "column", gap: 9, maxWidth: 300, margin: "0 auto", textAlign: "left" }}>
        {stages.map((st, i) => {
          const isDone = i < cur, active = i === cur;
          if (i > cur) return null;
          return (
            <div key={st.text} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5, animation: "oraPop .35s ease" }}>
              <span style={{ width: 18, height: 18, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: isDone ? "#16a34a" : "transparent", border: isDone ? "none" : `2px solid ${GOLD}`, borderTopColor: active ? "transparent" : GOLD, color: "#fff", fontSize: 11, fontWeight: 900, animation: active ? "spin 0.9s linear infinite" : undefined }}>{isDone ? "✓" : ""}</span>
              <span style={{ color: isDone ? "rgba(16,24,40,0.55)" : "#101828", fontWeight: active ? 700 : 500 }}>{isDone ? st.done : st.text}</span>
            </div>
          );
        })}
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <p style={{ fontSize: 12, color: "rgba(16,24,40,0.4)", marginTop: 20 }}>About 20 seconds</p>
    </div>
  );
}

function ScoreDial({ score, label }: { score: number; label: string }) {
  const pct = score / 100;
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const dash = pct * circumference;
  const color = score >= 70 ? "#4ade80" : score >= 45 ? GOLD : "#f87171";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
      <svg width="140" height="140" viewBox="0 0 140 140">
        <circle cx="70" cy="70" r={radius} fill="none" stroke="rgba(16,24,40,0.07)" strokeWidth="12" />
        <circle cx="70" cy="70" r={radius} fill="none" stroke={color} strokeWidth="12"
          strokeDasharray={`${dash} ${circumference}`}
          strokeLinecap="round" transform="rotate(-90 70 70)" style={{ transition: "stroke-dasharray 1.2s ease" }} />
        <text x="70" y="65" textAnchor="middle" fill={color} fontSize="28" fontWeight="900">{score}</text>
        <text x="70" y="85" textAnchor="middle" fill="rgba(16,24,40,0.52)" fontSize="11">/100</text>
      </svg>
      <span style={{ fontSize: 14, fontWeight: 700, color, background: `${color}18`, border: `1px solid ${color}40`, borderRadius: 100, padding: "3px 14px" }}>{label}</span>
    </div>
  );
}

function fmtNum(n: number) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return n.toString();
}

function MetricPill({ label, value, note, color }: { label: string; value: string; note?: string; color?: string }) {
  return (
    <div style={{ flex: 1, minWidth: 0, background: "rgba(16,24,40,0.03)", border: "1px solid rgba(16,24,40,0.08)", borderRadius: 12, padding: "14px 12px", textAlign: "center" }}>
      <p style={{ fontSize: 20, fontWeight: 800, color: color || "#101828", marginBottom: 2 }}>{value}</p>
      <p style={{ fontSize: 11, color: "rgba(16,24,40,0.52)", marginBottom: note ? 4 : 0 }}>{label}</p>
      {note && <p style={{ fontSize: 10, color: color || "rgba(16,24,40,0.42)", fontWeight: 600 }}>{note}</p>}
    </div>
  );
}

export default function Audit() {
  const [step, setStep] = useState<Step>("intro");
  const [form, setForm] = useState<AuditForm>({
    niche: "", contentTypes: [], targetAudience: "", struggles: [], goals: [], instagramUrl: "",
    stage: "", postingFrequency: "", hoursPerWeek: "", currentRevenue: "", currentOffer: "", pastAttempts: "", competitor: "",
  });
  const [contact, setContact] = useState({ name: "", email: "", phone: "" });
  const [igProfile, setIgProfile] = useState<IgProfile | null>(null);
  const [report, setReport] = useState<any>(null);
  const [auditDone, setAuditDone] = useState(false);
  const [error, setError] = useState("");
  const topRef = useRef<HTMLDivElement>(null);

  const scrollTop = () => topRef.current?.scrollIntoView({ behavior: "smooth" });
  const setField = (k: keyof AuditForm, v: any) => setForm(f => ({ ...f, [k]: v }));

  const toggleArr = (key: "contentTypes" | "struggles" | "goals", val: string) => {
    setForm(f => {
      const arr = f[key] as string[];
      return { ...f, [key]: arr.includes(val) ? arr.filter(x => x !== val) : [...arr, val] };
    });
  };

  const TOTAL_STEPS = 5;

  const scanInstagram = async () => {
    const raw = form.instagramUrl.trim();
    if (!raw) { setStep("ig-found"); setIgProfile({ found: false, username: "" }); return; }
    const username = raw.replace(/https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/$/, "").split("?")[0].replace(/^@/, "");
    setStep("scanning");
    scrollTop();
    
    // Start fetching immediately and update state as data comes in
    const minDisplayTime = 8000; // Show scanning for at least 8 seconds
    const startTime = Date.now();
    
    try {
      const res = await fetch("/api/leads/scan-ig", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      });
      const data = await res.json();
      
      // Update profile data immediately so it shows during scanning
      setIgProfile(data);
      
      // Wait for remaining time if needed
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, minDisplayTime - elapsed);
      if (remaining > 0) {
        await new Promise(resolve => setTimeout(resolve, remaining));
      }
    } catch {
      setIgProfile({ found: false, username });
      await new Promise(resolve => setTimeout(resolve, Math.max(0, minDisplayTime - (Date.now() - startTime))));
    }
    
    setTimeout(() => { setStep("ig-found"); scrollTop(); }, 800);
  };

  const contactOk = contact.name.trim().length > 1 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact.email.trim()) && contact.phone.replace(/\D/g, "").length >= 7;
  const submitAudit = async () => {
    setError("");
    setAuditDone(false);
    setStep("processing");
    scrollTop();
    try {
      const res = await fetch("/api/audit/submit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: form, contact: { name: contact.name.trim(), email: contact.email.trim(), phone: contact.phone.trim() }, igProfileData: igProfile }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Audit failed");
      try { sessionStorage.setItem("oravini.audit.contact", JSON.stringify({ name: contact.name.trim(), email: contact.email.trim(), phone: contact.phone.trim() })); } catch {}
      setReport(data.teaser);
      setAuditDone(true);
      await new Promise(r => setTimeout(r, 900));
      setStep("report");
      scrollTop();
    } catch (e: any) {
      setError(e.message || "Something went wrong. Please try again.");
      setStep("contact");
    }
  };

  const [, navigate] = useLocation();

  const card: React.CSSProperties = {
    background: "#ffffff", border: "1px solid rgba(16,24,40,0.09)",
    borderRadius: 20, padding: "36px 32px", maxWidth: 560, width: "100%", margin: "0 auto",
  };
  const input: React.CSSProperties = {
    width: "100%", background: "rgba(16,24,40,0.05)", border: "1px solid rgba(16,24,40,0.12)",
    borderRadius: 10, padding: "13px 16px", color: "#101828", fontSize: 15, outline: "none",
  };
  const backBtn: React.CSSProperties = {
    flex: 1, padding: "13px", borderRadius: 10, border: "1px solid rgba(16,24,40,0.1)",
    background: "transparent", color: "rgba(16,24,40,0.67)", fontSize: 14, cursor: "pointer",
  };
  const nextBtn = (active: boolean): React.CSSProperties => ({
    flex: 2, background: active ? GOLD : "rgba(16,24,40,0.08)",
    color: active ? "#ffffff" : "rgba(16,24,40,0.42)",
    fontWeight: 700, fontSize: 14, padding: "13px", borderRadius: 10,
    border: "none", cursor: active ? "pointer" : "not-allowed",
  });

  return (
    <div ref={topRef} style={{ background: "#ffffff", minHeight: "100vh", color: "#101828", fontFamily: "'Inter', -apple-system, sans-serif", padding: "0 16px" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap'); *{box-sizing:border-box;margin:0;padding:0;}`}</style>

      {/* Nav */}
      <nav style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 100, background: "rgba(255,255,255,0.95)", backdropFilter: "blur(20px)", borderBottom: "1px solid rgba(16,24,40,0.06)" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "0 24px", height: 62, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Link href="/">
            <div style={{ display: "flex", alignItems: "center", gap: 9, cursor: "pointer" }}>
              <div style={{ width: 30, height: 30, borderRadius: 7, background: `linear-gradient(135deg, ${GOLD} 0%, #1d5fd6 100%)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 900, color: "#ffffff" }}>O</div>
              <span style={{ fontSize: 16, fontWeight: 700, color: "#101828" }}>Oravini</span>
            </div>
          </Link>
          <Link href="/login"><span style={{ color: "rgba(16,24,40,0.62)", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>Log in</span></Link>
        </div>
      </nav>

      <div style={{ paddingTop: 90, paddingBottom: 80, maxWidth: 620, margin: "0 auto" }}>

        {/* ── INTRO ─────────────────────────────────────────────────── */}
        {step === "intro" && (
          <div style={card}>
            <div style={{ textAlign: "center", marginBottom: 32 }}>
              <div style={{ fontSize: 44, marginBottom: 16 }}>🔍</div>
              <div style={{ display: "inline-block", background: `${GOLD}14`, border: `1px solid ${GOLD}35`, borderRadius: 100, padding: "4px 14px", marginBottom: 16 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: "0.08em", textTransform: "uppercase" as const }}>Free AI Audit · Takes 3 min</span>
              </div>
              <h1 style={{ fontSize: "clamp(24px, 5vw, 32px)", fontWeight: 900, color: "#101828", lineHeight: 1.15, marginBottom: 14 }}>
                Get Your Free<br />
                <span style={{ color: GOLD }}>Instagram Growth Audit</span>
              </h1>
              <p style={{ fontSize: 15, color: "rgba(16,24,40,0.62)", lineHeight: 1.7, marginBottom: 28 }}>
                Answer 5 quick questions, add your Instagram, and our AI builds a personalised growth and monetisation report — backed by your real profile data.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 10, textAlign: "left", marginBottom: 28 }}>
                {[
                  "Deep analysis of your real Instagram profile",
                  "Personalised growth score (0–100) with benchmarks",
                  "3 specific growth opportunities for your niche",
                  "Your 90-day revenue roadmap",
                ].map(item => (
                  <div key={item} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <span style={{ color: GOLD, fontSize: 14 }}>✓</span>
                    <span style={{ fontSize: 14, color: "rgba(16,24,40,0.77)" }}>{item}</span>
                  </div>
                ))}
              </div>
              <button onClick={() => { setStep(1); scrollTop(); }} style={{ width: "100%", background: GOLD, color: "#ffffff", fontWeight: 800, fontSize: 15, padding: "15px", borderRadius: 10, border: "none", cursor: "pointer" }}>
                Start My Free Audit →
              </button>
              <p style={{ fontSize: 11, color: "rgba(16,24,40,0.25)", marginTop: 14 }}>No credit card · No spam · Takes 3 minutes</p>
            </div>
          </div>
        )}

        {/* ── STEP 1: Niche + Content Type (multi-select) ──────────── */}
        {step === 1 && (
          <div style={card}>
            <ProgressBar current={1} total={TOTAL_STEPS} />
            <p style={{ fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 10 }}>Step 1 of {TOTAL_STEPS}</p>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: "#101828", marginBottom: 6, lineHeight: 1.2 }}>Tell us about your content</h2>
            <p style={{ fontSize: 13, color: "rgba(16,24,40,0.52)", marginBottom: 22 }}>We'll use this to personalise your audit and strategy.</p>

            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: "rgba(16,24,40,0.82)", display: "block", marginBottom: 8 }}>What's your niche? <span style={{ color: GOLD }}>*</span></label>
              <input
                type="text"
                value={form.niche}
                onChange={e => setField("niche", e.target.value)}
                placeholder="e.g. fitness, personal finance, beauty, business…"
                style={input}
              />
            </div>

            <div style={{ marginBottom: 24 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: "rgba(16,24,40,0.82)", display: "block", marginBottom: 6 }}>
                What type of content do you create? <span style={{ color: GOLD }}>*</span>
                <span style={{ fontSize: 11, fontWeight: 400, color: "rgba(16,24,40,0.47)", marginLeft: 6 }}>Select all that apply</span>
              </label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {CONTENT_TYPES.map(ct => (
                  <MultiChip key={ct} label={ct} selected={form.contentTypes.includes(ct)} onClick={() => toggleArr("contentTypes", ct)} />
                ))}
              </div>
            </div>

            <button
              onClick={() => { if (form.niche && form.contentTypes.length > 0) { setStep(2); scrollTop(); } }}
              disabled={!form.niche || form.contentTypes.length === 0}
              style={{ width: "100%", ...nextBtn(!!(form.niche && form.contentTypes.length > 0)) }}
            >
              Continue →
            </button>
          </div>
        )}

        {/* ── STEP 2: Target Audience ───────────────────────────────── */}
        {step === 2 && (
          <div style={card}>
            <ProgressBar current={2} total={TOTAL_STEPS} />
            <p style={{ fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 10 }}>Step 2 of {TOTAL_STEPS}</p>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: "#101828", marginBottom: 6, lineHeight: 1.2 }}>Who is your target audience?</h2>
            <p style={{ fontSize: 13, color: "rgba(16,24,40,0.52)", marginBottom: 22 }}>e.g. "women aged 25–35 who want to start investing"</p>
            <input
              type="text"
              value={form.targetAudience}
              onChange={e => setField("targetAudience", e.target.value)}
              placeholder="Describe your ideal follower…"
              style={{ ...input, marginBottom: 20 }}
            />
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => { setStep(1); scrollTop(); }} style={backBtn}>← Back</button>
              <button onClick={() => { if (form.targetAudience) { setStep(3); scrollTop(); } }} disabled={!form.targetAudience}
                style={nextBtn(!!form.targetAudience)}>
                Continue →
              </button>
            </div>
          </div>
        )}

        {/* ── STEP 3: Struggles (multi-select + Next button) ────────── */}
        {step === 3 && (
          <div style={card}>
            <ProgressBar current={3} total={TOTAL_STEPS} />
            <p style={{ fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 10 }}>Step 3 of {TOTAL_STEPS}</p>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: "#101828", marginBottom: 6, lineHeight: 1.2 }}>What's your biggest struggle right now?</h2>
            <p style={{ fontSize: 13, color: "rgba(16,24,40,0.52)", marginBottom: 20 }}>Select all that apply — we'll address each one.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 9, marginBottom: 20 }}>
              {STRUGGLES.map(s => (
                <CheckRow key={s} label={s} selected={form.struggles.includes(s)} onClick={() => toggleArr("struggles", s)} />
              ))}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => { setStep(2); scrollTop(); }} style={backBtn}>← Back</button>
              <button
                onClick={() => { if (form.struggles.length > 0) { setStep(4); scrollTop(); } }}
                disabled={form.struggles.length === 0}
                style={nextBtn(form.struggles.length > 0)}
              >
                Continue →
              </button>
            </div>
          </div>
        )}

        {/* ── STEP 4: Goals (multi-select + Next button) ────────────── */}
        {step === 4 && (
          <div style={card}>
            <ProgressBar current={4} total={TOTAL_STEPS} />
            <p style={{ fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 10 }}>Step 4 of {TOTAL_STEPS}</p>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: "#101828", marginBottom: 6, lineHeight: 1.2 }}>What are your goals?</h2>
            <p style={{ fontSize: 13, color: "rgba(16,24,40,0.52)", marginBottom: 20 }}>Select all that matter to you.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 9, marginBottom: 20 }}>
              {GOALS.map(g => (
                <CheckRow key={g} label={g} selected={form.goals.includes(g)} onClick={() => toggleArr("goals", g)} />
              ))}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => { setStep(3); scrollTop(); }} style={backBtn}>← Back</button>
              <button
                onClick={() => { if (form.goals.length > 0) { setStep(5); scrollTop(); } }}
                disabled={form.goals.length === 0}
                style={nextBtn(form.goals.length > 0)}
              >
                Continue →
              </button>
            </div>
          </div>
        )}

        {/* ── STEP 5: Instagram URL ─────────────────────────────────── */}
        {step === 5 && (
          <div style={card}>
            <ProgressBar current={5} total={TOTAL_STEPS} />
            <p style={{ fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 10 }}>Step 5 of {TOTAL_STEPS}</p>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: "#101828", marginBottom: 8, lineHeight: 1.2 }}>Add your Instagram profile</h2>
            <p style={{ fontSize: 14, color: "rgba(16,24,40,0.52)", marginBottom: 22, lineHeight: 1.6 }}>
              We'll pull your real profile data — follower count, bio, posts — to make your audit specific to <em>your</em> account.
              <br /><span style={{ color: "rgba(16,24,40,0.25)", fontSize: 12 }}>Only public profiles can be fully analysed. You can skip this.</span>
            </p>
            <div style={{ position: "relative", marginBottom: 20 }}>
              <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "rgba(16,24,40,0.42)", fontSize: 13, pointerEvents: "none" }}>instagram.com/</span>
              <input
                type="text"
                value={form.instagramUrl}
                onChange={e => setField("instagramUrl", e.target.value)}
                placeholder="yourusername"
                onKeyDown={e => e.key === "Enter" && scanInstagram()}
                style={{ ...input, paddingLeft: 128 }}
              />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => { setStep(4); scrollTop(); }} style={backBtn}>← Back</button>
              <button onClick={scanInstagram} style={{ ...nextBtn(true), flex: 2 }}>
                {form.instagramUrl.trim() ? "📡 Scan My Profile →" : "Skip & Build My Audit →"}
              </button>
            </div>
          </div>
        )}

        {/* ── SCANNING ──────────────────────────────────────────────── */}
        {step === "scanning" && (
          <div style={card}>
            <ScanningScreen 
              username={form.instagramUrl.replace(/https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/$/, "").split("?")[0].replace(/^@/, "") || "profile"}
              profileData={igProfile}
            />
          </div>
        )}

        {/* ── IG FOUND ──────────────────────────────────────────────── */}
        {step === "ig-found" && (
          <div style={card}>
            {error && <div style={{ background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 8, padding: "10px 14px", color: "#f87171", fontSize: 13, marginBottom: 16 }}>{error}</div>}
            {igProfile?.found ? (
              <>
                <div style={{ textAlign: "center", marginBottom: 24 }}>
                  <div style={{ fontSize: 32, marginBottom: 8, animation: "bounceIn 0.6s ease" }}>✅</div>
                  <style>{`@keyframes bounceIn { 0% { transform: scale(0); } 50% { transform: scale(1.1); } 100% { transform: scale(1); } }`}</style>
                  <h3 style={{ fontSize: 22, fontWeight: 800, color: "#101828", marginBottom: 6 }}>Profile Successfully Scanned!</h3>
                  <p style={{ fontSize: 13, color: "rgba(16,24,40,0.62)", lineHeight: 1.6 }}>We've analyzed your real Instagram data — your audit will be hyper-specific to your account.</p>
                </div>
                
                {/* Enhanced Profile Card */}
                <div style={{ 
                  background: `linear-gradient(135deg, ${GOLD}08 0%, rgba(16,24,40,0.02) 100%)`, 
                  border: `1px solid ${GOLD}25`, 
                  borderRadius: 16, 
                  padding: "24px", 
                  marginBottom: 24,
                  position: "relative",
                  overflow: "hidden"
                }}>
                  {/* Decorative corner accent */}
                  <div style={{ position: "absolute", top: 0, right: 0, width: 80, height: 80, background: `radial-gradient(circle at top right, ${GOLD}15, transparent)`, pointerEvents: "none" }} />
                  
                  <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 18, position: "relative" }}>
                    {igProfile.profilePic
                      ? <img src={igProfile.profilePic} alt={igProfile.username} style={{ width: 72, height: 72, borderRadius: "50%", objectFit: "cover", border: `3px solid ${GOLD}`, boxShadow: `0 4px 12px ${GOLD}30` }} />
                      : <div style={{ width: 72, height: 72, borderRadius: "50%", background: `${GOLD}18`, border: `3px solid ${GOLD}40`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28 }}>📷</div>
                    }
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                        <span style={{ fontSize: 17, fontWeight: 800, color: "#101828" }}>@{igProfile.username}</span>
                        {igProfile.verified && <span style={{ fontSize: 14, color: "#60a5fa" }}>✓</span>}
                      </div>
                      {igProfile.fullName && <p style={{ fontSize: 14, color: "rgba(16,24,40,0.72)", marginBottom: 2 }}>{igProfile.fullName}</p>}
                      {igProfile.isPrivate && (
                        <div style={{ display: "inline-block", background: "rgba(251,191,36,0.15)", border: "1px solid rgba(251,191,36,0.3)", borderRadius: 6, padding: "2px 8px", marginTop: 4 }}>
                          <span style={{ fontSize: 11, color: "#fbbf24", fontWeight: 600 }}>⚠️ Private Account</span>
                        </div>
                      )}
                    </div>
                  </div>
                  
                  {/* Stats Grid */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: igProfile.bio ? 18 : 0 }}>
                    {[
                      { label: "Followers", value: igProfile.followers ? fmtNum(igProfile.followers) : "–", icon: "👥" },
                      { label: "Following", value: igProfile.following ? fmtNum(igProfile.following) : "–", icon: "➕" },
                      { label: "Posts", value: igProfile.posts ? fmtNum(igProfile.posts) : "–", icon: "📸" },
                    ].map(({ label, value, icon }) => (
                      <div key={label} style={{ textAlign: "center", background: "rgba(16,24,40,0.04)", borderRadius: 10, padding: "12px 8px", border: "1px solid rgba(16,24,40,0.06)" }}>
                        <div style={{ fontSize: 16, marginBottom: 4 }}>{icon}</div>
                        <p style={{ fontSize: 18, fontWeight: 800, color: "#101828", marginBottom: 2 }}>{value}</p>
                        <p style={{ fontSize: 11, color: "rgba(16,24,40,0.52)" }}>{label}</p>
                      </div>
                    ))}
                  </div>
                  
                  {/* Follower/Following Ratio Badge */}
                  {igProfile.followers && igProfile.following && (
                    <div style={{ 
                      display: "inline-block", 
                      background: igProfile.followers > igProfile.following ? "rgba(74,222,128,0.12)" : "rgba(251,191,36,0.12)",
                      border: `1px solid ${igProfile.followers > igProfile.following ? "rgba(74,222,128,0.3)" : "rgba(251,191,36,0.3)"}`,
                      borderRadius: 8,
                      padding: "6px 12px",
                      marginBottom: igProfile.bio ? 14 : 0
                    }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: igProfile.followers > igProfile.following ? "#4ade80" : "#fbbf24" }}>
                        {ffFmt(igProfile.followers, igProfile.following)} F/F Ratio — {igProfile.followers > igProfile.following ? "Strong Authority ✓" : "Needs Improvement"}
                      </span>
                    </div>
                  )}
                  
                  {igProfile.bio && (
                    <div style={{ borderTop: "1px solid rgba(16,24,40,0.08)", paddingTop: 14, marginTop: 14 }}>
                      <p style={{ fontSize: 11, fontWeight: 700, color: "rgba(16,24,40,0.52)", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}>Bio</p>
                      <p style={{ fontSize: 13, color: "rgba(16,24,40,0.77)", lineHeight: 1.6 }}>
                        {igProfile.bio.slice(0, 180)}{igProfile.bio.length > 180 ? "…" : ""}
                      </p>
                    </div>
                  )}
                </div>
                
                <button onClick={() => { setStep("extra"); scrollTop(); }} style={{ width: "100%", background: GOLD, color: "#ffffff", fontWeight: 800, fontSize: 15, padding: "15px", borderRadius: 10, border: "none", cursor: "pointer", boxShadow: `0 4px 16px ${GOLD}40` }}>
                  Continue: a few more questions →
                </button>
                <p style={{ fontSize: 11, color: "rgba(16,24,40,0.42)", textAlign: "center", marginTop: 12 }}>This will take 20-40 seconds to analyze everything</p>
              </>
            ) : (
              <>
                <div style={{ textAlign: "center", marginBottom: 20 }}>
                  <div style={{ fontSize: 32, marginBottom: 10 }}>⚡</div>
                  <h3 style={{ fontSize: 20, fontWeight: 800, color: "#101828", marginBottom: 6 }}>
                    {form.instagramUrl.trim() ? "Couldn't reach your profile" : "No profile added"}
                  </h3>
                  <p style={{ fontSize: 13, color: "rgba(16,24,40,0.57)", lineHeight: 1.6 }}>
                    {form.instagramUrl.trim()
                      ? "This can happen with private accounts. We'll build your audit from your answers instead — still very detailed."
                      : "No problem — we'll build a detailed audit from your answers."}
                  </p>
                </div>
                <button onClick={() => { setStep("extra"); scrollTop(); }} style={{ width: "100%", background: GOLD, color: "#ffffff", fontWeight: 800, fontSize: 15, padding: "14px", borderRadius: 10, border: "none", cursor: "pointer", marginBottom: 12 }}>
                  Build My Audit Anyway →
                </button>
                <button onClick={() => { setStep(5); scrollTop(); }} style={{ width: "100%", padding: "11px", borderRadius: 10, border: "1px solid rgba(16,24,40,0.1)", background: "transparent", color: "rgba(16,24,40,0.57)", fontSize: 13, cursor: "pointer" }}>← Try a different username</button>
              </>
            )}
          </div>
        )}

        {/* ── PROCESSING ────────────────────────────────────────────── */}
        {step === "extra" && (
          <div style={card} data-testid="audit-step-extra">
            <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 6 }}>A few more questions</h2>
            <p style={{ fontSize: 13, color: "rgba(16,24,40,0.6)", marginBottom: 20 }}>These make your plan fit your real situation, not a generic one.</p>
            {([["Where are you right now?", "stage", STAGES], ["How often do you post?", "postingFrequency", FREQUENCIES], ["How much time can you give content each week?", "hoursPerWeek", HOURS], ["What do you earn from your audience today?", "currentRevenue", REVENUE]] as [string, keyof AuditForm, string[]][]).map(([q, k, opts]) => (
              <div key={k} style={{ marginBottom: 18 }}>
                <p style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>{q}</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{opts.map(o => <MultiChip key={o} label={o} selected={form[k] === o} onClick={() => setField(k, o)} />)}</div>
              </div>
            ))}
            <input style={{ ...input, marginBottom: 10 }} placeholder="What do you sell or offer today? (optional)" value={form.currentOffer} onChange={e => setField("currentOffer", e.target.value)} data-testid="audit-offer" />
            <input style={{ ...input, marginBottom: 10 }} placeholder="What have you already tried that didn't work? (optional)" value={form.pastAttempts} onChange={e => setField("pastAttempts", e.target.value)} />
            <input style={{ ...input, marginBottom: 20 }} placeholder="One account you want to beat (optional, @handle)" value={form.competitor} onChange={e => setField("competitor", e.target.value)} />
            <div style={{ display: "flex", gap: 10 }}>
              <button style={backBtn} onClick={() => setStep("ig-found")}>← Back</button>
              <button style={nextBtn(!!(form.stage && form.postingFrequency && form.hoursPerWeek && form.currentRevenue))} disabled={!(form.stage && form.postingFrequency && form.hoursPerWeek && form.currentRevenue)} onClick={() => { setStep("contact"); scrollTop(); }} data-testid="audit-extra-next">Next →</button>
            </div>
          </div>
        )}

        {step === "contact" && (
          <div style={card} data-testid="audit-step-contact">
            <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 6 }}>Where should we send your audit?</h2>
            <p style={{ fontSize: 13, color: "rgba(16,24,40,0.6)", marginBottom: 20 }}>Your score and top opportunities show right away. Create a free account to unlock the full report.</p>
            <input style={{ ...input, marginBottom: 10 }} placeholder="Your name" value={contact.name} onChange={e => setContact(c => ({ ...c, name: e.target.value }))} data-testid="audit-name" />
            <input style={{ ...input, marginBottom: 10 }} type="email" placeholder="Email" value={contact.email} onChange={e => setContact(c => ({ ...c, email: e.target.value }))} data-testid="audit-email" />
            <div style={{ marginBottom: 14 }}><PhoneInput testid="audit-phone" value={contact.phone} onChange={v => setContact(c => ({ ...c, phone: v }))} /></div>
            {error && <p style={{ color: "#d92d20", fontSize: 13, marginBottom: 10 }}>{error}</p>}
            <div style={{ display: "flex", gap: 10 }}>
              <button style={backBtn} onClick={() => setStep("extra")}>← Back</button>
              <button style={nextBtn(contactOk)} disabled={!contactOk} onClick={submitAudit} data-testid="audit-generate">Build my audit →</button>
            </div>
          </div>
        )}

        {step === "processing" && (
          <div style={card}>
            <ProcessingScreen profile={igProfile} done={auditDone} />
          </div>
        )}

        {/* ── REPORT ────────────────────────────────────────────────── */}
        {step === "report" && report && (
          <div style={{ maxWidth: 600, margin: "0 auto" }}>

            {/* Score card */}
            <div style={{ background: "#ffffff", border: `1px solid ${GOLD}30`, borderRadius: 20, padding: "36px", marginBottom: 14, textAlign: "center" }}>
              <div style={{ display: "inline-block", background: `${GOLD}14`, border: `1px solid ${GOLD}35`, borderRadius: 100, padding: "4px 14px", marginBottom: 18 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: "0.08em", textTransform: "uppercase" as const }}>Your AI Audit is Ready</span>
              </div>
              <h2 style={{ fontSize: "clamp(20px, 4vw, 26px)", fontWeight: 900, color: "#101828", marginBottom: 24, lineHeight: 1.2 }}>{report.headline}</h2>
              <ScoreDial score={report.overallScore} label={report.scoreLabel} />
              {/* Real IG stats */}
              {report.profile && (
                <div style={{ display: "flex", gap: 10, marginTop: 20, paddingTop: 16, borderTop: "1px solid rgba(16,24,40,0.07)" }}>
                  <MetricPill label="Followers" value={report.profile.followers ? fmtNum(report.profile.followers) : "–"} />
                  <MetricPill label="Following" value={report.profile.following ? fmtNum(report.profile.following) : "–"} />
                  <MetricPill label="Posts" value={report.profile.posts ? fmtNum(report.profile.posts) : "–"} />
                  {report.profile.followers > 0 && report.profile.following > 0 && (
                    <MetricPill
                      label="F/F Ratio"
                      value={ffFmt(report.profile.followers, report.profile.following)}
                      note={report.profile.followers > report.profile.following ? "Great" : "Needs work"}
                      color={report.profile.followers > report.profile.following ? "#4ade80" : GOLD}
                    />
                  )}
                </div>
              )}
              <p style={{ fontSize: 14, color: "rgba(16,24,40,0.67)", marginTop: 20, lineHeight: 1.7, maxWidth: 420, margin: "20px auto 0" }}>
                {report.topInsight}
              </p>
            </div>

            {/* Profile Analysis (if IG data) */}
            {report.profileAnalysis && (
              <div style={{ background: "#ffffff", border: "1px solid rgba(16,24,40,0.08)", borderRadius: 20, padding: "28px", marginBottom: 14 }}>
                <h3 style={{ fontSize: 15, fontWeight: 800, color: "#101828", marginBottom: 14 }}>📊 Profile Analysis</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {Array.isArray(report.profileAnalysis)
                    ? report.profileAnalysis.map((item: string, i: number) => (
                      <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 14px", background: "rgba(16,24,40,0.02)", borderRadius: 10, border: "1px solid rgba(16,24,40,0.06)" }}>
                        <span style={{ color: GOLD, fontSize: 13, flexShrink: 0, marginTop: 1 }}>→</span>
                        <span style={{ fontSize: 14, color: "rgba(16,24,40,0.84)", lineHeight: 1.5 }}>{item}</span>
                      </div>
                    ))
                    : <p style={{ fontSize: 14, color: "rgba(16,24,40,0.82)", lineHeight: 1.6 }}>{report.profileAnalysis}</p>
                  }
                </div>
              </div>
            )}

            <ReelTeaser t={report.reels} />

            {/* Strengths */}
            <div style={{ background: "#ffffff", border: "1px solid rgba(16,24,40,0.08)", borderRadius: 20, padding: "28px", marginBottom: 14 }}>
              <h3 style={{ fontSize: 15, fontWeight: 800, color: "#101828", marginBottom: 14 }}>✅ What You're Doing Right</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {report.strengths?.map((s: string, i: number) => (
                  <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <span style={{ color: "#4ade80", fontSize: 13, flexShrink: 0, marginTop: 1 }}>✓</span>
                    <span style={{ fontSize: 14, color: "rgba(16,24,40,0.82)", lineHeight: 1.5 }}>{s}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Weaknesses */}
            {report.weaknesses && report.weaknesses.length > 0 && (
              <div style={{ background: "#ffffff", border: "1px solid rgba(239,68,68,0.2)", borderRadius: 20, padding: "28px", marginBottom: 14 }}>
                <h3 style={{ fontSize: 15, fontWeight: 800, color: "#101828", marginBottom: 14 }}>⚠️ What's Holding You Back</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {report.weaknesses.map((w: string, i: number) => (
                    <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                      <span style={{ color: "#f87171", fontSize: 13, flexShrink: 0, marginTop: 1 }}>✗</span>
                      <span style={{ fontSize: 14, color: "rgba(16,24,40,0.82)", lineHeight: 1.5 }}>{w}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Engagement Analysis */}
            {report.engagementAnalysis && (
              <div style={{ background: "#ffffff", border: "1px solid rgba(16,24,40,0.08)", borderRadius: 20, padding: "28px", marginBottom: 14 }}>
                <h3 style={{ fontSize: 15, fontWeight: 800, color: "#101828", marginBottom: 14 }}>📊 Engagement Quality</h3>
                <p style={{ fontSize: 14, color: "rgba(16,24,40,0.82)", lineHeight: 1.6, margin: 0 }}>{report.engagementAnalysis}</p>
              </div>
            )}

            {/* Growth Opportunities */}
            <div style={{ background: "#ffffff", border: `1px solid ${GOLD}25`, borderRadius: 20, padding: "28px", marginBottom: 14 }}>
              <h3 style={{ fontSize: 15, fontWeight: 800, color: "#101828", marginBottom: 6 }}>🚀 Your Top Growth Opportunities</h3>
              <p style={{ fontSize: 12, color: "rgba(16,24,40,0.47)", marginBottom: 16 }}>Specific to your profile — act on these first.</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {report.growthOpportunities?.map((w: string, i: number) => (
                  <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "12px 14px", background: `${GOLD}08`, border: `1px solid ${GOLD}20`, borderRadius: 12 }}>
                    <span style={{ color: GOLD, fontSize: 14, flexShrink: 0, fontWeight: 800, marginTop: 1 }}>{i + 1}</span>
                    <span style={{ fontSize: 14, color: "rgba(16,24,40,0.9)", lineHeight: 1.5 }}>{w}</span>
                  </div>
                )) ?? report.quickWins?.map((w: string, i: number) => (
                  <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "12px 14px", background: `${GOLD}08`, border: `1px solid ${GOLD}20`, borderRadius: 12 }}>
                    <span style={{ color: GOLD, fontSize: 14, flexShrink: 0, fontWeight: 800, marginTop: 1 }}>{i + 1}</span>
                    <span style={{ fontSize: 14, color: "rgba(16,24,40,0.9)", lineHeight: 1.5 }}>{w}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Locked: Full roadmap + deep audit */}
            <div style={{ background: "#ffffff", border: `1px solid ${GOLD}35`, borderRadius: 20, padding: "32px", textAlign: "center", position: "relative", overflow: "hidden", marginBottom: 14 }}>
              <div style={{ position: "absolute", inset: 0, background: "rgba(255,255,255,0.7)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1, borderRadius: 20 }}>
                <div style={{ textAlign: "center", padding: "0 28px", width: "100%" }}>
                  <div style={{ fontSize: 28, marginBottom: 10 }}>🔒</div>
                  <h3 style={{ fontSize: 19, fontWeight: 900, color: "#101828", marginBottom: 8 }}>Unlock Your Full Report</h3>
                  <p style={{ fontSize: 13, color: "rgba(16,24,40,0.67)", marginBottom: 20, lineHeight: 1.6, maxWidth: 320, margin: "0 auto 20px" }}>
                    {report.upgradeTeaser}
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 340, margin: "0 auto" }}>
                    <Link href="/login?tab=register&redirect=/audit/report">
                      <button style={{ display: "block", width: "100%", background: GOLD, color: "#ffffff", fontWeight: 800, fontSize: 15, padding: "14px 24px", borderRadius: 10, cursor: "pointer", border: "none" }}>
                        Sign Up to View Full Report →
                      </button>
                    </Link>
                    <Link href="/login?redirect=/audit/report">
                      <button style={{ display: "block", width: "100%", background: "rgba(16,24,40,0.05)", border: "1px solid rgba(16,24,40,0.12)", color: "rgba(16,24,40,0.82)", fontWeight: 600, fontSize: 14, padding: "12px 24px", borderRadius: 10, cursor: "pointer" }}>
                        Already have an account? Login
                      </button>
                    </Link>
                  </div>
                </div>
              </div>
              {/* What the account unlocks */}
              <h3 style={{ fontSize: 15, fontWeight: 800, color: "#101828", marginBottom: 14 }}>🗺️ Your 90-Day Growth Roadmap</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10, filter: "blur(5px)", pointerEvents: "none", userSelect: "none" }} data-testid="locked-preview">
                {(report.roadmapPhases || []).map((p: any) => (
                  <div key={p.phase} style={{ background: "rgba(16,24,40,0.04)", borderRadius: 10, padding: "12px 16px", textAlign: "left" }}>
                    <span style={{ color: GOLD, fontSize: 12, fontWeight: 700 }}>{p.phase}: </span><span style={{ color: "rgba(16,24,40,0.72)", fontSize: 13 }}>{p.focus}</span>
                  </div>
                ))}
              </div>
              <ul style={{ textAlign: "left", fontSize: 13, color: "rgba(16,24,40,0.7)", marginTop: 16, paddingLeft: 18, lineHeight: 1.8 }}>
                {(report.lockedSections || []).map((x: string) => <li key={x}>{x}</li>)}
              </ul>
            </div>

            <WorkWithUsCta source="audit_teaser" />

            <div style={{ textAlign: "center", padding: "0 20px" }}>
              <p style={{ fontSize: 12, color: "rgba(16,24,40,0.2)" }}>Create a free account with the same email ({contact.email}) to see your full report.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
