import WorkWithUsCta from "@/components/workWithUs/WorkWithUsCta";
import PhoneInput from "@/components/PhoneInput";
import { useState, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation, Redirect } from "wouter";
import { apiRequest } from "@/lib/queryClient";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";

const GOLD = "#2e78ef";

// ── Step 0 — awareness ───────────────────────────────────────────────────────
const AWARENESS_OPTIONS = [
  "Complete beginner — I'm just starting to explore it",
  "I know the basics but haven't really started yet",
  "I've been creating content for a while but still learning",
  "I'm experienced — I know what works and what doesn't",
  "I do this professionally — I need execution support, not education",
];

// ── Step 1 — field ───────────────────────────────────────────────────────────
const FIELDS = [
  "Fitness & Health",
  "Finance & Investing",
  "Business & Entrepreneurship",
  "Beauty & Fashion",
  "Lifestyle",
  "Tech & Software",
  "Education & Coaching",
  "Food & Travel",
  "Gaming & Entertainment",
  "Art & Creativity",
  "Sports & Athletics",
  "Music & Entertainment",
  "Real Estate & Property",
  "Health & Wellness / Mental Health",
  "Parenting & Family",
  "Spirituality & Mindfulness",
  "Photography & Videography",
  "Fashion & Style",
  "Automotive",
  "Politics & Current Affairs",
  "Comedy & Entertainment",
  "News & Journalism",
  "Law & Legal",
  "Science & Research",
  "Environmental & Sustainability",
  "Relationships & Dating",
  "DIY & Home Improvement",
  "Animals & Pets",
  "Travel & Adventure",
  "Other",
];

// ── Step 2 — struggles ───────────────────────────────────────────────────────
const STRUGGLES = [
  "Growing my followers",
  "Low engagement on posts",
  "Coming up with content ideas",
  "Monetising my audience",
  "Staying consistent",
  "Understanding analytics",
  "Building brand partnerships",
  "Managing time efficiently",
  "Standing out in a crowded niche",
  "Converting followers to customers",
  "Dealing with algorithm changes",
  "Building a personal brand identity",
  "Knowing what content to create",
  "Getting views / reach",
  "Building confidence on camera",
  "Editing and production quality",
  "Other",
];

// ── Step 3 — content types ───────────────────────────────────────────────────
const CONTENT_TYPES = [
  "Short-form video (Reels, TikToks, Shorts)",
  "Long-form video (YouTube, full episodes)",
  "Photo & carousel posts",
  "Written content (blogs, newsletters, threads)",
  "Live streams",
  "Stories & ephemeral content",
  "Infographics & educational slides",
  "Podcasts (audio only)",
  "Tweets / micro-content",
  "UGC (User Generated Content for brands)",
];

// ── Step 4 — who are you ─────────────────────────────────────────────────────
const DESCRIPTOR_OPTIONS = [
  "Student",
  "Working Professional (9–5)",
  "Freelancer / Contractor",
  "Part-time Creator (side hustle)",
  "Full-time Content Creator",
  "Entrepreneur / Business Owner",
  "Coach / Consultant / Mentor",
  "Artist / Musician / Performer",
  "Athlete / Sports Professional",
  "Influencer / KOL (Key Opinion Leader)",
  "Brand / Agency Owner",
  "Marketer / Content Strategist",
  "Journalist / Writer",
  "Teacher / Educator",
  "Healthcare Professional",
  "Stay-at-home Parent & Creator",
  "Retired & Pursuing a Passion",
  "Aspiring Creator — haven't started yet",
  "Career changer — pivoting into content",
  "Corporate professional going independent",
  "E-commerce / Product seller",
  "Nonprofit / Social impact creator",
  "Other",
];

// ── Step 5 — experience ──────────────────────────────────────────────────────
const EXPERIENCE_OPTIONS = [
  "Just starting out (less than 1 month)",
  "Less than 6 months",
  "6 months – 1 year",
  "1–2 years",
  "2–5 years",
  "5+ years",
];

// ── Step 6 — follower count ──────────────────────────────────────────────────
const FOLLOWER_OPTIONS = [
  "0 – 500",
  "500 – 2,000",
  "2,000 – 10,000",
  "10,000 – 50,000",
  "50,000 – 200,000",
  "200,000 – 1 million",
  "1 million+",
];

// ── Step 7 — revenue ─────────────────────────────────────────────────────────
const REVENUE_OPTIONS = [
  "$0 (not monetised yet)",
  "Under $500/mo",
  "$500 – $2,000/mo",
  "$2,000 – $10,000/mo",
  "$10,000+/mo",
];

// ── Step 8 — goal ────────────────────────────────────────────────────────────
const GOAL_OPTIONS = [
  "Grow my audience fast",
  "Land brand deals & sponsorships",
  "Sell digital products or courses",
  "Replace my 9–5 income",
  "Build a loyal community",
  "Become a full-time content creator",
  "All of the above",
];

// ── Step 9 — platforms ───────────────────────────────────────────────────────
const PLATFORM_OPTIONS = [
  "Instagram",
  "YouTube",
  "TikTok",
  "LinkedIn",
  "Twitter / X",
  "Pinterest",
  "Threads",
  "Facebook",
  "Snapchat",
  "Twitch",
  "Substack / Newsletter",
  "Podcast platforms (Spotify, Apple)",
];

// ── Step 9 — monetization model ─────────────────────────────────────────────
const MONETIZATION_OPTIONS = [
  "Brand deals & sponsorships",
  "Digital products (ebooks, presets, templates)",
  "Online courses",
  "Coaching & consulting",
  "Affiliate marketing",
  "Community / membership",
  "Ad revenue (YouTube, podcasts)",
  "Freelance services",
  "E-commerce / physical products",
  "Not sure yet",
];

// ── Step 10 — weekly time ────────────────────────────────────────────────────
const WEEKLY_TIME_OPTIONS = [
  "Under 2 hours",
  "2–5 hours",
  "5–10 hours",
  "10–20 hours",
  "20+ hours",
];

// ── Step 11 — how did you hear ───────────────────────────────────────────────
const HEARD_OPTIONS = [
  "Google / Web search",
  "YouTube (video or ad)",
  "Instagram (post or ad)",
  "TikTok (video or ad)",
  "Facebook (post or ad)",
  "Twitter / X",
  "LinkedIn",
  "Pinterest",
  "Threads",
  "Snapchat",
  "Reddit",
  "WhatsApp / Text message",
  "Telegram",
  "Discord / Online community",
  "Influencer or creator recommendation",
  "Friend referral",
  "Family member",
  "Podcast",
  "Blog or article",
  "Email newsletter",
  "Press / media coverage",
  "Event or conference",
  "Oravini.com directly",
  "Oravini.com",
  "Other",
];

const STEPS = [
  {
    key: "awareness",
    title: "How familiar are you with content creation?",
    sub: "Be honest — this helps us set the right starting point for you on the platform.",
    multi: false, hasOther: false,
  },
  {
    key: "fields",
    title: "What field are you in?",
    sub: "Pick all that apply — helps us tailor your AI strategy.",
    multi: true, hasOther: true,
    otherPrompt: "Tell us your specific niche or field",
    otherPlaceholder: "e.g. Sustainable fashion, Crypto trading, Dog training…",
  },
  {
    key: "struggles",
    title: "What do you struggle with most?",
    sub: "Select all that apply — we'll prioritise help for these.",
    multi: true, hasOther: true,
    otherPrompt: "What else are you struggling with?",
    otherPlaceholder: "Describe your biggest challenge…",
  },
  {
    key: "contentTypes",
    title: "What type of content do you primarily create?",
    sub: "Select everything you make — we'll optimise your toolkit for it.",
    multi: true, hasOther: false,
  },
  {
    key: "descriptor",
    title: "What best describes you?",
    sub: "Pick the one that fits you best right now.",
    multi: false, hasOther: true,
    otherPrompt: "How would you describe yourself?",
    otherPlaceholder: "e.g. Part-time fitness coach turning creator, retired teacher sharing knowledge…",
  },
  {
    key: "experience",
    title: "How long have you been creating content?",
    sub: "Be honest — it helps us calibrate your tools.",
    multi: false, hasOther: false,
  },
  {
    key: "followerCount",
    title: "How many followers do you have across all platforms?",
    sub: "Combined total. Helps us set realistic benchmarks for you.",
    multi: false, hasOther: false,
  },
  {
    key: "revenue",
    title: "What's your current monthly income from content?",
    sub: "This stays private and helps personalise your growth plan.",
    multi: false, hasOther: false,
  },
  {
    key: "goal",
    title: "What's your primary goal right now?",
    sub: "Pick your main focus — you can always update this later.",
    multi: false, hasOther: false,
  },
  {
    key: "monetizationModels",
    title: "How do you want to make money from content?",
    sub: "Select all that apply — shapes your entire growth strategy.",
    multi: true, hasOther: false,
  },
  {
    key: "weeklyTime",
    title: "How many hours per week can you realistically dedicate to content?",
    sub: "Be honest — this sets realistic expectations for your plan.",
    multi: false, hasOther: false,
  },
  {
    key: "platforms",
    title: "Which platforms are you active on?",
    sub: "Select all you create content for.",
    multi: true, hasOther: false,
  },
  {
    key: "socialLinks",
    title: "Add your Instagram and YouTube.",
    sub: "Paste your profile links below.",
    multi: false, hasOther: false,
  },
  {
    key: "heardAbout",
    title: "How did you hear about Oravini?",
    sub: "Select all that apply — helps us understand how people find us.",
    multi: true, hasOther: true,
    otherPrompt: "Where else did you hear about us?",
    otherPlaceholder: "Tell us how you found Oravini…",
  },
  {
    key: "contact",
    title: "How can we reach you?",
    sub: "Your name and phone number so our team can support you. We never share them.",
    multi: false, hasOther: false,
  },
];

// ── Chip (multi-select) ───────────────────────────────────────────────────────
function Chip({ label, selected, onClick, isOther = false }: {
  label: string; selected: boolean; onClick: () => void; isOther?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: "10px 16px", borderRadius: 10, textAlign: "left",
        border: `1.5px solid ${selected ? GOLD : "rgba(16,24,40,0.12)"}`,
        background: selected ? `${GOLD}18` : "rgba(16,24,40,0.03)",
        color: selected ? GOLD : isOther ? "rgba(16,24,40,0.67)" : "rgba(16,24,40,0.77)",
        fontSize: 14, fontWeight: selected ? 700 : 400,
        cursor: "pointer", display: "flex", alignItems: "center", gap: 8,
        transition: "all 0.15s",
      }}
    >
      <span style={{
        width: 16, height: 16, borderRadius: 4,
        border: `2px solid ${selected ? GOLD : "rgba(16,24,40,0.2)"}`,
        background: selected ? GOLD : "transparent",
        flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {selected && <span style={{ color: "#ffffff", fontSize: 10, fontWeight: 900, lineHeight: 1 }}>✓</span>}
      </span>
      {label}
    </button>
  );
}

// ── Radio (single-select) ─────────────────────────────────────────────────────
function Radio({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        width: "100%", textAlign: "left", padding: "13px 16px", borderRadius: 10,
        border: `1.5px solid ${selected ? GOLD : "rgba(16,24,40,0.1)"}`,
        background: selected ? `${GOLD}15` : "rgba(16,24,40,0.03)",
        color: selected ? GOLD : "rgba(16,24,40,0.87)",
        fontSize: 14, fontWeight: selected ? 700 : 400,
        cursor: "pointer", display: "flex", alignItems: "center", gap: 10,
        transition: "all 0.15s",
      }}
    >
      <span style={{
        width: 18, height: 18, borderRadius: "50%",
        border: `2px solid ${selected ? GOLD : "rgba(16,24,40,0.2)"}`,
        background: selected ? GOLD : "transparent",
        flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {selected && <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#ffffff", display: "block" }} />}
      </span>
      {label}
    </button>
  );
}

// ── Other text box ─────────────────────────────────────────────────────────────
function OtherBox({ prompt, placeholder, value, onChange }: {
  prompt: string; placeholder: string; value: string; onChange: (v: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);

  return (
    <div style={{ marginTop: 12 }}>
      <label style={{
        display: "block", fontSize: 12, fontWeight: 600,
        color: "rgba(16,24,40,0.62)", marginBottom: 6, letterSpacing: "0.04em",
      }}>
        {prompt} <span style={{ color: GOLD }}>*</span>
      </label>
      <div style={{
        borderRadius: 10,
        border: `1.5px solid ${value.trim() ? GOLD : "rgba(16,24,40,0.18)"}`,
        background: "rgba(16,24,40,0.05)",
        transition: "border-color 0.2s",
        overflow: "hidden",
      }}>
        <textarea
          ref={ref}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          rows={3}
          data-testid="input-other-specify"
          style={{
            display: "block", width: "100%",
            background: "transparent", border: "none", outline: "none",
            color: "#101828", fontSize: 14, lineHeight: 1.7,
            resize: "none", fontFamily: "inherit",
            padding: "12px 14px",
            boxSizing: "border-box",
          }}
        />
      </div>
      {!value.trim() && (
        <p style={{ fontSize: 11, color: GOLD, marginTop: 5, display: "flex", alignItems: "center", gap: 4 }}>
          <span>✱</span> Required — fill this in to continue
        </p>
      )}
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function Onboarding() {
  const { user, isLoading } = useAuth();
  const [step, setStep] = useState(0);
  const [win, setWin] = useState(false); // "Your profile is ready" screen shown after the survey saves

  const [awareness, setAwareness]             = useState("");
  const [fields, setFields]                   = useState<string[]>([]);
  const [otherField, setOtherField]           = useState("");
  const [struggles, setStruggles]             = useState<string[]>([]);
  const [otherStruggle, setOtherStruggle]     = useState("");
  const [contentTypes, setContentTypes]       = useState<string[]>([]);
  const [descriptor, setDescriptor]           = useState("");
  const [otherDescriptor, setOtherDescriptor] = useState("");
  const [experience, setExperience]           = useState("");
  const [followerCount, setFollowerCount]     = useState("");
  const [monthlyRevenue, setRevenue]          = useState("");
  const [primaryGoal, setGoal]                = useState("");
  const [monetizationModels, setMonetizationModels] = useState<string[]>([]);
  const [weeklyTime, setWeeklyTime]           = useState("");
  const [platforms, setPlatforms]             = useState<string[]>([]);
  const [instagramLink, setInstagramLink]     = useState("");
  const [youtubeLink, setYoutubeLink]         = useState("");
  const [heardAbout, setHeardAbout]           = useState<string[]>([]);
  const [otherHeard, setOtherHeard]           = useState("");
  const [contactName, setContactName]         = useState<string | null>(null);
  const [contactPhone, setContactPhone]       = useState<string | null>(null);

  const [, navigate] = useLocation();
  // Audit signups come here first and are sent on to their full report afterwards.
  const afterOnboarding = new URLSearchParams(window.location.search).get("next") === "/audit/report" ? "/audit/report" : null;
  const { toast } = useToast();
  const effName = (contactName ?? (user as any)?.name ?? "").trim();
  const effPhone = (contactPhone ?? (user as any)?.phone ?? "").trim();

  // ── useMutation MUST be declared before any early returns (Rules of Hooks) ──
  const saveMut = useMutation({
    mutationFn: () => {
      const resolveOther = (arr: string[], other: string) =>
        arr.includes("Other") && other.trim()
          ? [...arr.filter(x => x !== "Other"), `Other: ${other.trim()}`]
          : arr;

      const allFields    = resolveOther(fields, otherField);
      const allStruggles = resolveOther(struggles, otherStruggle);
      const allHeard     = resolveOther(heardAbout, otherHeard);
      const finalDescriptor =
        descriptor === "Other" && otherDescriptor.trim()
          ? `Other: ${otherDescriptor.trim()}`
          : descriptor;

      return apiRequest("POST", "/api/user/onboarding-survey", {
        awareness,
        field: allFields.join(", "),
        fields: allFields,
        struggles: allStruggles,
        contentTypes,
        descriptor: finalDescriptor,
        experience,
        followerCount,
        monthlyRevenue,
        primaryGoal,
        platform: platforms.join(", "),
        platforms,
        heardAbout: allHeard,
        monetizationModels,
        weeklyTime,
        instagramLink: instagramLink.trim() || null,
        youtubeLink: youtubeLink.trim() || null,
        contactName: effName,
        contactPhone: effPhone,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      queryClient.invalidateQueries({ queryKey: ["/api/user/onboarding-status"] });
      setWin(true);
      window.scrollTo({ top: 0 });
    },
    onError: (e: any) => {
      toast({ title: "Something went wrong", description: e?.message || "Please try again.", variant: "destructive" });
    },
  });

  // ── Early returns AFTER all hooks ─────────────────────────────────────────
  if (isLoading) return null;
  if (!user) return <Redirect to="/login" />;
  if ((user as any).surveyCompleted && !win) return <Redirect to={afterOnboarding || "/select-plan"} />;

  if (win) {
    return (
      <div data-testid="onboarding-win" style={{
        minHeight: "100vh", background: "#ffffff", display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center", padding: "32px 24px", textAlign: "center",
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif", color: "#101828",
      }}>
        <style>{`@keyframes oraWinPop{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}@keyframes oraWinUp{from{transform:translateY(10px);opacity:0}to{transform:none;opacity:1}}@media (prefers-reduced-motion:reduce){.ora-win-i,.ora-win-t{animation:none!important}}`}</style>
        <div className="ora-win-i" style={{ width: 84, height: 84, borderRadius: "50%", border: `4px solid ${GOLD}`, display: "grid", placeItems: "center", animation: "oraWinPop .6s cubic-bezier(.34,1.56,.64,1) both" }}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke={GOLD} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </div>
        <div className="ora-win-t" style={{ animation: "oraWinUp .5s .25s ease both" }}>
          <h1 style={{ fontSize: 28, fontWeight: 900, margin: "24px 0 8px" }}>Your profile is ready</h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: "rgba(16,24,40,0.6)", maxWidth: 360, margin: "0 auto 28px" }}>
            Thanks{effName ? `, ${effName.split(" ")[0]}` : ""}. Your answers will shape the strategy and tools we set up for you.
          </p>
          <button
            type="button"
            data-testid="button-onboarding-win-continue"
            onClick={() => navigate(afterOnboarding || "/select-plan")}
            style={{ width: "100%", maxWidth: 360, padding: "15px 24px", borderRadius: 12, border: "none", background: GOLD, color: "#ffffff", fontSize: 15, fontWeight: 800, cursor: "pointer", letterSpacing: "0.03em" }}
          >
            {afterOnboarding ? "View my report →" : "Choose my plan →"}
          </button>
        </div>
      </div>
    );
  }

  const total = STEPS.length;

  const toggle = (arr: string[], setArr: (v: string[]) => void, item: string) =>
    setArr(arr.includes(item) ? arr.filter(x => x !== item) : [...arr, item]);

  const canAdvance = (): boolean => {
    switch (step) {
      case 0:  return !!awareness;
      case 1:  return fields.length > 0 && !(fields.includes("Other") && !otherField.trim());
      case 2:  return struggles.length > 0 && !(struggles.includes("Other") && !otherStruggle.trim());
      case 3:  return contentTypes.length > 0;
      case 4:  return !!descriptor && !(descriptor === "Other" && !otherDescriptor.trim());
      case 5:  return !!experience;
      case 6:  return !!followerCount;
      case 7:  return !!monthlyRevenue;
      case 8:  return !!primaryGoal;
      case 9:  return monetizationModels.length > 0;
      case 10: return !!weeklyTime;
      case 11: return platforms.length > 0;
      case 12: return true; // socialLink is optional
      case 13: return !(heardAbout.includes("Other") && !otherHeard.trim()); // optional: may be left empty
      case 14: return effName.length > 1 && effPhone.replace(/\D/g, "").length >= 7;
      default: return false;
    }
  };

  const blockReason = (): string => {
    if (step === 1 && fields.includes("Other") && !otherField.trim())
      return "Please fill in the text box above to continue";
    if (step === 2 && struggles.includes("Other") && !otherStruggle.trim())
      return "Please fill in the text box above to continue";
    if (step === 4 && descriptor === "Other" && !otherDescriptor.trim())
      return "Please fill in the text box above to continue";
    if (step === 13 && heardAbout.includes("Other") && !otherHeard.trim())
      return "Please fill in the text box above to continue";
    if (step === 14) return "Enter your name and a phone number with country code";
    const s = STEPS[step];
    return s.multi ? "Select at least one option to continue" : "Choose an option to continue";
  };

  const isOtherBlocked =
    (step === 1 && fields.includes("Other") && !otherField.trim()) ||
    (step === 2 && struggles.includes("Other") && !otherStruggle.trim()) ||
    (step === 4 && descriptor === "Other" && !otherDescriptor.trim()) ||
    (step === 13 && heardAbout.includes("Other") && !otherHeard.trim());

  // Optional steps can be skipped: whatever was typed or picked there is cleared so nothing half-filled is saved.
  const skipOptional = () => {
    if (step === 12) { setInstagramLink(""); setYoutubeLink(""); }
    if (step === 13) { setHeardAbout([]); setOtherHeard(""); }
    setStep(s => s + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleNext = () => {
    if (!canAdvance()) return;
    if (step < total - 1) {
      setStep(s => s + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      saveMut.mutate();
    }
  };

  // Milestone progress: the first third of the questions fills half the bar, the next third reaches 75%, the last third 100%.
  // Nothing about how many questions remain is shown to the user.
  const third = total / 3;
  const answered = saveMut.isPending ? total : step;
  const pct = answered >= total ? 100 : answered <= third ? 12 + (answered / third) * 38 : answered <= 2 * third ? 50 + ((answered - third) / third) * 25 : 75 + ((answered - 2 * third) / third) * 25;
  const current = STEPS[step];
  const ok = canAdvance();

  return (
    <div style={{
      minHeight: "100vh", background: "#ffffff",
      display: "flex", flexDirection: "column", alignItems: "center",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif",
      color: "#101828",
    }}>
      {/* Top bar */}
      <div style={{
        width: "100%", padding: "20px 24px 0", maxWidth: 600,
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <span style={{ color: GOLD, fontSize: 11, fontWeight: 700, letterSpacing: "0.25em", textTransform: "uppercase" }}>ORAVINI</span>
        
      </div>

      {/* Progress bar */}
      <div style={{ width: "100%", maxWidth: 600, padding: "14px 24px 0" }}>
        <div style={{ position: "relative", width: "100%", height: 8, background: "rgba(16,24,40,0.07)", borderRadius: 8, overflow: "hidden" }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${pct}%`, height: "100%", borderRadius: 8, transition: "width 0.7s cubic-bezier(.22,1,.36,1)", background: `linear-gradient(90deg, ${GOLD}, #6ea8ff, ${GOLD})`, backgroundSize: "200% 100%", animation: "oraBarShine 2.4s linear infinite" }} />
          {[50, 75].map(m => <span key={m} style={{ position: "absolute", top: 0, bottom: 0, left: `${m}%`, width: 2, background: "rgba(255,255,255,0.9)" }} />)}
        </div>
        <div data-testid="onboarding-step-label" style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: "rgba(16,24,40,0.55)" }}>Step {Math.min(step + 1, total)} of {total}</div>
        <style>{`@keyframes oraBarShine { 0%{background-position:200% 0} 100%{background-position:-200% 0} }`}</style>
      </div>

      {/* Content */}
      <div style={{ width: "100%", maxWidth: 600, padding: "32px 24px 150px", flex: 1 }}>
        {/* Header */}
        <div style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: 22, fontWeight: 900, lineHeight: 1.2, margin: "0 0 6px", color: "#101828" }}>
            {current.title}
          </h1>
          {current.sub && (
            <p style={{ fontSize: 13, color: "rgba(16,24,40,0.52)", margin: 0, lineHeight: 1.6 }}>{current.sub}</p>
          )}
        </div>

        {/* ── Step 0: Awareness ── */}
        {step === 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {AWARENESS_OPTIONS.map(o => (
              <Radio key={o} label={o} selected={awareness === o} onClick={() => setAwareness(o)} />
            ))}
          </div>
        )}

        {/* ── Step 1: Fields ── */}
        {step === 1 && (
          <div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {FIELDS.map(f => (
                <Chip key={f} label={f} selected={fields.includes(f)}
                  onClick={() => toggle(fields, setFields, f)} isOther={f === "Other"} />
              ))}
            </div>
            {fields.includes("Other") && (
              <OtherBox prompt={current.otherPrompt!} placeholder={current.otherPlaceholder!}
                value={otherField} onChange={setOtherField} />
            )}
          </div>
        )}

        {/* ── Step 2: Struggles ── */}
        {step === 2 && (
          <div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {STRUGGLES.map(s => (
                <Chip key={s} label={s} selected={struggles.includes(s)}
                  onClick={() => toggle(struggles, setStruggles, s)} isOther={s === "Other"} />
              ))}
            </div>
            {struggles.includes("Other") && (
              <OtherBox prompt={current.otherPrompt!} placeholder={current.otherPlaceholder!}
                value={otherStruggle} onChange={setOtherStruggle} />
            )}
          </div>
        )}

        {/* ── Step 3: Content types ── */}
        {step === 3 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {CONTENT_TYPES.map(c => (
              <Chip key={c} label={c} selected={contentTypes.includes(c)}
                onClick={() => toggle(contentTypes, setContentTypes, c)} />
            ))}
          </div>
        )}

        {/* ── Step 4: Descriptor ── */}
        {step === 4 && (
          <div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {DESCRIPTOR_OPTIONS.map(o => (
                <Radio key={o} label={o} selected={descriptor === o} onClick={() => setDescriptor(o)} />
              ))}
            </div>
            {descriptor === "Other" && (
              <OtherBox prompt={current.otherPrompt!} placeholder={current.otherPlaceholder!}
                value={otherDescriptor} onChange={setOtherDescriptor} />
            )}
          </div>
        )}

        {/* ── Step 5: Experience ── */}
        {step === 5 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {EXPERIENCE_OPTIONS.map(o => (
              <Radio key={o} label={o} selected={experience === o} onClick={() => setExperience(o)} />
            ))}
          </div>
        )}

        {/* ── Step 6: Follower count ── */}
        {step === 6 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {FOLLOWER_OPTIONS.map(o => (
              <Radio key={o} label={o} selected={followerCount === o} onClick={() => setFollowerCount(o)} />
            ))}
          </div>
        )}

        {/* ── Step 7: Revenue ── */}
        {step === 7 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {REVENUE_OPTIONS.map(o => (
              <Radio key={o} label={o} selected={monthlyRevenue === o} onClick={() => setRevenue(o)} />
            ))}
          </div>
        )}

        {/* ── Step 8: Goal ── */}
        {step === 8 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {GOAL_OPTIONS.map(o => (
              <Radio key={o} label={o} selected={primaryGoal === o} onClick={() => setGoal(o)} />
            ))}
          </div>
        )}

        {/* ── Step 9: Monetization ── */}
        {step === 9 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {MONETIZATION_OPTIONS.map(o => (
              <Chip key={o} label={o} selected={monetizationModels.includes(o)}
                onClick={() => toggle(monetizationModels, setMonetizationModels, o)} />
            ))}
          </div>
        )}

        {/* ── Step 10: Weekly time ── */}
        {step === 10 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {WEEKLY_TIME_OPTIONS.map(o => (
              <Radio key={o} label={o} selected={weeklyTime === o} onClick={() => setWeeklyTime(o)} />
            ))}
          </div>
        )}

        {/* ── Step 11: Platforms ── */}
        {step === 11 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {PLATFORM_OPTIONS.map(p => (
              <Chip key={p} label={p} selected={platforms.includes(p)}
                onClick={() => toggle(platforms, setPlatforms, p)} />
            ))}
          </div>
        )}

        {/* ── Step 12: Social links ── */}
        {step === 12 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "rgba(16,24,40,0.57)", marginBottom: 8, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                Instagram
              </label>
              <input
                type="url"
                value={instagramLink}
                onChange={e => setInstagramLink(e.target.value)}
                placeholder="https://instagram.com/yourhandle"
                style={{
                  width: "100%", padding: "14px 16px", borderRadius: 10,
                  border: `1.5px solid ${instagramLink.trim() ? GOLD : "rgba(16,24,40,0.18)"}`,
                  background: "rgba(16,24,40,0.04)",
                  color: "#101828", fontSize: 14, outline: "none",
                  fontFamily: "inherit", boxSizing: "border-box" as const,
                  transition: "border-color 0.2s",
                }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "rgba(16,24,40,0.57)", marginBottom: 8, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                YouTube
              </label>
              <input
                type="url"
                value={youtubeLink}
                onChange={e => setYoutubeLink(e.target.value)}
                placeholder="https://youtube.com/@yourchannel"
                style={{
                  width: "100%", padding: "14px 16px", borderRadius: 10,
                  border: `1.5px solid ${youtubeLink.trim() ? GOLD : "rgba(16,24,40,0.18)"}`,
                  background: "rgba(16,24,40,0.04)",
                  color: "#101828", fontSize: 14, outline: "none",
                  fontFamily: "inherit", boxSizing: "border-box" as const,
                  transition: "border-color 0.2s",
                }}
              />
            </div>
          </div>
        )}

        {/* ── Step 13: How did you hear ── */}
        {step === 13 && (
          <div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {HEARD_OPTIONS.map(h => (
                <Chip key={h} label={h} selected={heardAbout.includes(h)}
                  onClick={() => toggle(heardAbout, setHeardAbout, h)} isOther={h === "Other"} />
              ))}
            </div>
            {heardAbout.includes("Other") && (
              <OtherBox prompt={current.otherPrompt!} placeholder={current.otherPlaceholder!}
                value={otherHeard} onChange={setOtherHeard} />
            )}
          </div>
        )}
        {step === 14 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="onboarding-contact">
            <input data-testid="onb-name" placeholder="Your name" value={contactName ?? (user as any)?.name ?? ""} onChange={e => setContactName(e.target.value)}
              style={{ width: "100%", padding: "13px 16px", borderRadius: 10, border: "1px solid rgba(16,24,40,0.12)", fontSize: 15 }} />
            <input data-testid="onb-email" value={(user as any)?.email || ""} readOnly
              style={{ width: "100%", padding: "13px 16px", borderRadius: 10, border: "1px solid rgba(16,24,40,0.08)", fontSize: 15, background: "rgba(16,24,40,0.04)", color: "rgba(16,24,40,0.6)" }} />
            <PhoneInput testid="onb-phone" value={contactPhone ?? ((user as any)?.phone ?? "")} onChange={setContactPhone} />
            <WorkWithUsCta source="onboarding" />
          </div>
        )}
      </div>

      {/* Fixed bottom bar */}
      <div style={{
        position: "fixed", bottom: 0, left: 0, right: 0,
        background: "rgba(255,255,255,0.97)",
        borderTop: "1px solid rgba(16,24,40,0.07)",
        backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)",
        padding: "14px 24px 20px",
        display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
        zIndex: 50,
      }}>
        <div style={{ width: "100%", maxWidth: 600 }}>
          {!ok && (
            <p style={{
              textAlign: "center", fontSize: 12,
              color: isOtherBlocked ? GOLD : "rgba(16,24,40,0.28)",
              margin: "0 0 8px",
            }}>
              {blockReason()}
            </p>
          )}
          <button
            type="button"
            data-testid={step < total - 1 ? "button-onboarding-next" : "button-onboarding-submit"}
            onClick={handleNext}
            disabled={!ok || saveMut.isPending}
            style={{
              width: "100%", padding: "15px 24px", borderRadius: 12, border: "none",
              background: ok && !saveMut.isPending ? GOLD : "rgba(46,120,239,0.2)",
              color: ok && !saveMut.isPending ? "#ffffff" : "rgba(46,120,239,0.35)",
              fontSize: 15, fontWeight: 800,
              cursor: ok && !saveMut.isPending ? "pointer" : "not-allowed",
              letterSpacing: "0.03em", transition: "all 0.2s",
            }}
          >
            {saveMut.isPending
              ? "Saving your profile…"
              : step < total - 1
                ? "Continue →"
                : "See Pricing →"}
          </button>
          {(step === 12 || step === 13) && !saveMut.isPending && (
            <button
              type="button"
              data-testid="button-onboarding-skip"
              onClick={skipOptional}
              style={{
                width: "100%", marginTop: 6, padding: "10px",
                background: "transparent", border: "none",
                color: "rgba(16,24,40,0.55)", fontSize: 13, fontWeight: 600, cursor: "pointer", textDecoration: "underline",
              }}
            >
              Skip for now
            </button>
          )}
          {step > 0 && (
            <button
              type="button"
              onClick={() => { setStep(s => s - 1); window.scrollTo({ top: 0, behavior: "smooth" }); }}
              style={{
                width: "100%", marginTop: 6, padding: "10px",
                background: "transparent", border: "none",
                color: "rgba(16,24,40,0.22)", fontSize: 13, cursor: "pointer",
              }}
            >
              ← Back
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
