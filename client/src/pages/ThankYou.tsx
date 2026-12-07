import { useState } from "react";
import { Redirect, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { OraviniMark } from "@/components/OraviniLogo";
import { THANK_YOU_VIDEO } from "@/config/thankYou";

const BLUE = "#2e78ef";
const PAID_PLANS = ["starter", "growth", "pro", "elite"];
// Where a verified purchase went before this page existed.
const NEXT = "/work-with-us?src=select_plan&from=plan";

/** Shown once a paid plan has been verified. The video is optional: see client/src/config/thankYou.ts. */
export default function ThankYou() {
  const { user, isLoading } = useAuth();
  const [, navigate] = useLocation();
  const [videoFailed, setVideoFailed] = useState(false); // file missing or blocked: show the placeholder instead
  if (isLoading) return null;
  if (!user) return <Redirect to="/login" />;
  // Only for buyers: anyone on a free plan who lands here goes to their dashboard.
  if ((user as any).role !== "admin" && !PAID_PLANS.includes((user as any).plan)) return <Redirect to="/dashboard" />;

  return (
    <div data-testid="thank-you" style={{ minHeight: "100vh", background: "#ffffff", color: "#101828", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif", display: "flex", flexDirection: "column", alignItems: "center", padding: "28px 20px 48px" }}>
      <style>{`
        @keyframes tyUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
        .ty-a{animation:tyUp .6s cubic-bezier(.16,1,.3,1) both}
        @media (prefers-reduced-motion:reduce){.ty-a{animation:none}}
      `}</style>
      <div style={{ width: "100%", maxWidth: 720, display: "flex", alignItems: "center", gap: 10 }}>
        <OraviniMark size={26} /><span style={{ color: BLUE, fontSize: 11, fontWeight: 700, letterSpacing: "0.25em", textTransform: "uppercase" }}>ORAVINI</span>
      </div>

      <main style={{ width: "100%", maxWidth: 720, textAlign: "center", marginTop: 36 }}>
        <div className="ty-a" style={{ width: 64, height: 64, margin: "0 auto 18px", borderRadius: "50%", border: `3px solid ${BLUE}`, display: "grid", placeItems: "center" }}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke={BLUE} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </div>
        <h1 className="ty-a" style={{ fontSize: "clamp(28px,6vw,40px)", fontWeight: 900, lineHeight: 1.15, margin: "0 0 28px", animationDelay: ".08s" }}>
          Congratulations! You are in the Oravini Pro users and welcome to the members club.
        </h1>

        <div className="ty-a" data-testid="thank-you-video" style={{ animationDelay: ".26s", position: "relative", width: "100%", aspectRatio: "16 / 9", borderRadius: 18, overflow: "hidden", border: "1px solid rgba(16,24,40,0.1)", background: "#f6f8fb" }}>
          {THANK_YOU_VIDEO?.kind === "file" && !videoFailed && (
            <video src={THANK_YOU_VIDEO.src} poster={THANK_YOU_VIDEO.poster} controls playsInline preload="metadata" onError={() => setVideoFailed(true)} data-testid="thank-you-player" style={{ width: "100%", height: "100%", display: "block", background: "#000" }} />
          )}
          {THANK_YOU_VIDEO?.kind === "embed" && (
            <iframe src={THANK_YOU_VIDEO.src} title="A thank-you message from the Oravini team" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowFullScreen style={{ width: "100%", height: "100%", border: 0, display: "block" }} />
          )}
          {(!THANK_YOU_VIDEO || (THANK_YOU_VIDEO.kind === "file" && videoFailed)) && (
            <div data-testid="thank-you-video-empty" style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, padding: 20 }}>
              <div style={{ width: 56, height: 56, borderRadius: "50%", border: `2px solid ${BLUE}`, display: "grid", placeItems: "center" }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill={BLUE} aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
              </div>
              <div style={{ fontSize: 14, color: "rgba(16,24,40,0.55)" }}>A thank-you video from the team is coming soon.</div>
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="button-thank-you-continue"
          onClick={() => navigate(NEXT)}
          style={{ marginTop: 28, width: "100%", maxWidth: 360, padding: "15px 24px", borderRadius: 12, border: "none", background: BLUE, color: "#ffffff", fontSize: 15, fontWeight: 800, cursor: "pointer", letterSpacing: "0.03em" }}
        >
          Continue →
        </button>
      </main>
    </div>
  );
}
