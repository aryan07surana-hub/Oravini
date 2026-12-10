// /compare — index of every Oravini comparison page. Pure presentational
// component (no hooks, no router, no auth) so it prerenders to static HTML
// at build time (script/buildMarketingPages.mjs) and renders inside the SPA
// for real visitors, same contract as seoPages.tsx.
import React from "react";

const GOLD = "#2e78ef";

const COMPARISONS: { href: string; name: string; blurb: string }[] = [
  {
    href: "/vs/manychat",
    name: "Oravini vs ManyChat",
    blurb: "DM automation alone versus DM automation with webinars, funnels, video hosting, CRM and AI content tools around it.",
  },
  {
    href: "/vs/chatfuel",
    name: "Oravini vs Chatfuel",
    blurb: "Chatbot flows versus a full creator platform: comment-to-DM, keyword replies and every lead tracked to a sale.",
  },
  {
    href: "/vs/kajabi",
    name: "Oravini vs Kajabi",
    blurb: "Course hosting versus webinars, VSLs, Instagram DM automation and AI content tools built for creators.",
  },
  {
    href: "/vs/webinarjam",
    name: "Oravini vs WebinarJam",
    blurb: "A webinar room versus registration to replay to sale, with the CRM and DM automation attached.",
  },
  {
    href: "/compare/oravini-vs-multiple-creator-tools",
    name: "Oravini vs a stack of separate creator tools",
    blurb: "One platform versus separate tools for content, competitor research, design, video, email and CRM — and when each approach makes sense.",
  },
];

export default function CompareIndex() {
  return (
    <main style={{ background: "#ffffff", minHeight: "100vh", color: "#101828", fontFamily: "Inter, system-ui, sans-serif" }}>
      <div style={{ maxWidth: 860, margin: "0 auto", padding: "96px 24px 80px" }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: "rgba(16,24,40,0.5)", marginBottom: 28 }}>
          <a href="/" style={{ color: GOLD, textDecoration: "none" }}>Home</a>
          <span style={{ margin: "0 8px" }}>/</span>
          <span>Compare</span>
        </nav>

        <div style={{ fontSize: 11, letterSpacing: "0.3em", color: GOLD, textTransform: "uppercase", marginBottom: 16 }}>Oravini</div>
        <h1 style={{ fontSize: "clamp(30px, 5vw, 48px)", fontWeight: 900, letterSpacing: "-0.025em", lineHeight: 1.12, margin: "0 0 22px" }}>
          Compare Oravini for your creator business
        </h1>
        <p style={{ fontSize: 17, color: "rgba(16,24,40,0.72)", lineHeight: 1.75, margin: "0 0 20px" }}>
          Oravini replaces the usual stack of creator tools: Instagram DM automation, webinars and VSL hosting,
          funnels, AI content tools and one CRM that tracks every lead from first comment to signed client.
        </p>
        <p style={{ fontSize: 15, color: "rgba(16,24,40,0.6)", lineHeight: 1.75, margin: "0 0 48px" }}>
          Each comparison below is honest about where the other tool is stronger. Pick the tool you use now —
          or the stack you are paying for — and see exactly what changes.
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {COMPARISONS.map((c) => (
            <a
              key={c.href}
              href={c.href}
              style={{
                display: "block", padding: "22px 24px", border: "1px solid rgba(16,24,40,0.09)", borderRadius: 16,
                textDecoration: "none", background: "rgba(16,24,40,0.02)",
              }}
            >
              <div style={{ fontSize: 17, fontWeight: 800, color: "#101828", marginBottom: 6 }}>
                {c.name} <span style={{ color: GOLD }}>→</span>
              </div>
              <div style={{ fontSize: 14, color: "rgba(16,24,40,0.62)", lineHeight: 1.65 }}>{c.blurb}</div>
            </a>
          ))}
        </div>

        <div style={{ textAlign: "center", margin: "72px auto 24px", maxWidth: 640 }}>
          <h2 style={{ fontSize: 30, fontWeight: 900, color: "#101828", letterSpacing: "-0.02em", lineHeight: 1.15 }}>
            Start free. <span style={{ color: GOLD }}>Scale when ready.</span>
          </h2>
          <p style={{ color: "rgba(16,24,40,0.67)", fontSize: 15, lineHeight: 1.7, margin: "14px 0 26px" }}>
            Free plan available.
          </p>
          <a
            href="/login?tab=register"
            style={{
              display: "inline-block", background: `linear-gradient(135deg, #4f93ff, ${GOLD})`, color: "#ffffff",
              fontWeight: 800, fontSize: 15, borderRadius: 12, padding: "15px 38px", textDecoration: "none",
            }}
          >
            Create your free account
          </a>
          <p style={{ marginTop: 18, fontSize: 13 }}>
            <a href="/" style={{ color: GOLD, textDecoration: "none" }}>← Back to oravini.com</a>
          </p>
        </div>
      </div>
    </main>
  );
}
