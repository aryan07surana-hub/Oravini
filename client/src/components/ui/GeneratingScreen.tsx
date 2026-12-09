import { useState, useEffect } from "react";
import { Sparkles } from "lucide-react";

const FACTS = [
  { emoji: "📈", text: "Content marketing generates 3× more leads than paid search — at 62% lower cost." },
  { emoji: "🎥", text: "Video content gets 1,200% more shares than text and image combined." },
  { emoji: "📸", text: "Instagram posts with faces receive 38% more engagement than those without." },
  { emoji: "📧", text: "Email marketing delivers $42 back for every $1 spent — a 4,200% ROI." },
  { emoji: "🔄", text: "Carousel posts have the highest reach and saves on Instagram across all content types." },
  { emoji: "⚡", text: "Brands that post consistently grow 3× faster than those with inconsistent schedules." },
  { emoji: "🧠", text: "The human brain processes visuals 60,000× faster than text." },
  { emoji: "📱", text: "Short-form video content has the highest ROI of any social media format in 2024." },
  { emoji: "🎯", text: "LinkedIn generates 277% more leads than Facebook and Twitter combined." },
  { emoji: "✍️", text: "Blog posts over 1,500 words get 68% more tweets and 22% more likes." },
  { emoji: "🌟", text: "91% of consumers want to see more online video content from the brands they follow." },
  { emoji: "💡", text: "Reels on Instagram get 2× more reach than any other type of post." },
  { emoji: "📊", text: "Interactive content generates 2× more conversions than passive content." },
  { emoji: "🔑", text: "Posts with at least one hashtag get 12.6% more engagement on average." },
  { emoji: "🏆", text: "Brands with an active blog generate 67% more leads per month than those without." },
  { emoji: "⏱️", text: "You have 8 seconds to capture attention — shorter than a goldfish's attention span." },
  { emoji: "💬", text: "70% of consumers prefer learning about a brand through articles, not ads." },
  { emoji: "🖼️", text: "46% of marketers say photography and visual content is critical to their strategy." },
  { emoji: "🚀", text: "Stories receive 3× more engagement per viewer than standard feed posts." },
  { emoji: "💼", text: "Thought leadership content on LinkedIn gets 3× more impressions than regular posts." },
  { emoji: "🎨", text: "Consistent brand presentation across all platforms increases revenue by 23%." },
  { emoji: "📣", text: "User-generated content is 42% more effective at driving conversions than branded content." },
  { emoji: "🌐", text: "Content marketing costs 62% less than traditional outbound marketing." },
  { emoji: "🔥", text: "Brands that tell stories see 22× more recall than those that just share facts." },
];

const DEFAULT_STEPS = [
  "Analysing your brand & niche",
  "Writing tailored copy & content",
  "Structuring layouts & flow",
  "Optimising for your goal",
  "Final polish & quality check",
];

interface Props {
  label?: string;
  /** Minimum time the screen stays up (so it never just flashes). */
  minMs?: number;
  /** How long the work usually takes; paces the ring/steps. Defaults to max(minMs, 12s). Ring holds at ~95% until isComplete. */
  expectedMs?: number;
  isComplete?: boolean;
  onReady?: () => void;
  steps?: string[];
}

export default function GeneratingScreen({
  label = "your content",
  minMs = 3000,
  expectedMs,
  isComplete = false,
  onReady,
  steps = DEFAULT_STEPS,
}: Props) {
  const [factIdx, setFactIdx] = useState(0);
  const [fade, setFade] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [minDone, setMinDone] = useState(false);
  const [ready, setReady] = useState(false);
  const [pulse, setPulse] = useState(false);

  // Rotate facts every 5-7 seconds
  useEffect(() => {
    const delays = FACTS.map(() => 5000 + Math.random() * 2000);
    let ti = 0;
    const next = () => {
      setFade(false);
      setTimeout(() => {
        setFactIdx(i => (i + 1) % FACTS.length);
        setFade(true);
      }, 400);
      ti = window.setTimeout(next, delays[factIdx % delays.length]);
    };
    ti = window.setTimeout(next, delays[0]);
    return () => clearTimeout(ti);
  }, []);

  // Pulse the icon every second
  useEffect(() => {
    const iv = setInterval(() => setPulse(p => !p), 900);
    return () => clearInterval(iv);
  }, []);

  // Count elapsed time (tick every 100ms)
  useEffect(() => {
    const iv = setInterval(() => setElapsed(e => e + 100), 100);
    return () => clearInterval(iv);
  }, []);

  // Mark min time done
  useEffect(() => {
    const t = setTimeout(() => setMinDone(true), minMs);
    return () => clearTimeout(t);
  }, [minMs]);

  // Fire onReady when both conditions met
  useEffect(() => {
    if (isComplete && minDone && !ready) {
      setReady(true);
      onReady?.();
    }
  }, [isComplete, minDone, ready, onReady]);

  const paceMs = Math.max(expectedMs ?? Math.max(minMs, 12000), 1);
  const progress = isComplete ? 1 : Math.min(elapsed / paceMs, 0.95);
  const circumference = 2 * Math.PI * 52;
  const dash = circumference * (1 - progress);
  const fact = FACTS[factIdx];

  return (
    <div className="fixed inset-0 bg-background z-50 flex flex-col items-center justify-center px-6">
      {/* Background ambient glow */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] rounded-full bg-primary/5 blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-[300px] h-[300px] rounded-full bg-primary/3 blur-2xl" />
      </div>

      <div className="relative flex flex-col items-center gap-10 max-w-sm w-full">

        {/* Circle Progress — no seconds, just animated ring + icon */}
        <div className="relative flex items-center justify-center">
          <svg width="128" height="128" className="rotate-[-90deg]">
            <circle cx="64" cy="64" r="52" fill="none" stroke="rgba(46,120,239,0.08)" strokeWidth="6" />
            <circle
              cx="64" cy="64" r="52"
              fill="none"
              stroke="#2e78ef"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dash}
              style={{ transition: "stroke-dashoffset 0.3s ease" }}
            />
          </svg>
          {/* Pulsing Sparkles icon — no countdown number */}
          <div className="absolute inset-0 flex items-center justify-center">
            <Sparkles
              className="text-primary transition-all duration-700"
              style={{
                width: pulse ? 30 : 26,
                height: pulse ? 30 : 26,
                opacity: pulse ? 1 : 0.6,
              }}
            />
          </div>
        </div>

        {/* Label */}
        <div className="text-center space-y-2">
          <h2 className="text-xl font-black text-white">Building {label}…</h2>
          <div className="flex items-center justify-center gap-1.5">
            {[0, 1, 2].map(i => (
              <div
                key={i}
                className="rounded-full bg-primary animate-bounce"
                style={{ width: 6, height: 6, animationDelay: `${i * 0.18}s` }}
              />
            ))}
          </div>
        </div>

        {/* Rotating Fact Card */}
        <div className={`w-full rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5 transition-opacity duration-400 ${fade ? "opacity-100" : "opacity-0"}`}>
          <div className="flex items-start gap-3">
            <span className="text-2xl flex-shrink-0 mt-0.5">{fact.emoji}</span>
            <div>
              <p className="text-[10px] text-primary font-bold uppercase tracking-widest mb-1.5">Did you know?</p>
              <p className="text-sm text-zinc-300 leading-relaxed font-medium">{fact.text}</p>
            </div>
          </div>
          <div className="flex gap-1 mt-4 justify-center">
            {[...Array(5)].map((_, i) => (
              <div key={i} className={`h-0.5 rounded-full transition-all ${i === factIdx % 5 ? "bg-primary w-4" : "bg-zinc-700 w-2"}`} />
            ))}
          </div>
        </div>

        {/* Process steps */}
        <div className="space-y-2 w-full">
          {steps.map((stepLabel, i) => {
            const thresholds = [0.08, 0.28, 0.52, 0.74, 0.91];
            const done = progress > (thresholds[i] ?? 0.9);
            return (
              <div key={i} className="flex items-center gap-3 text-xs text-zinc-500">
                <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center flex-shrink-0 transition-all ${done ? "bg-primary border-primary" : "border-zinc-700"}`}>
                  {done && <div className="w-1.5 h-1.5 rounded-full bg-black" />}
                </div>
                <span className={done ? "text-zinc-300" : "text-zinc-600"}>{stepLabel}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
