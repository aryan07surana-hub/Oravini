import { Fragment, memo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Heart, Send, Copy, Check, Sparkles, RefreshCw, Instagram, Youtube, Linkedin, Twitter, AlertCircle } from "lucide-react";
import { useScriptStream } from "./useScriptStream";
import {
  GROUP_LABEL, fullCopyText, parseLabeledLine, parseScript, parseTweets, sectionsText,
  type ScriptGroupKey, type ScriptSection,
} from "./scriptParse";

export interface IdeaForCard {
  title: string;
  bucket?: "growth" | "trust" | "conversion";
  concept: string;
  captionStarter: string;
  formatType?: string;
  cta?: string;
  keyPoints?: string[];
  confidenceScore?: number;
}

const BUCKET_STYLE: Record<string, string> = {
  growth: "border-blue-500/30 bg-blue-500/10 text-blue-400",
  trust: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  conversion: "border-amber-500/30 bg-amber-500/10 text-amber-400",
};

const GROUP_STYLE: Record<ScriptGroupKey, string> = {
  hook: "text-amber-400",
  body: "text-primary",
  cta: "text-emerald-400",
  extras: "text-muted-foreground",
};

const SCRIPT_NAME: Record<string, string> = {
  instagram: "Reel script",
  youtube: "Video script",
  linkedin: "LinkedIn post",
  twitter: "Thread",
};

/** One <style> for the whole results list (no global CSS edits). Honors prefers-reduced-motion. */
export function IdeaMotionStyles() {
  return (
    <style>{`
      @keyframes aiIdeaIn { from { opacity: 0; transform: translateY(12px) } to { opacity: 1; transform: none } }
      @keyframes aiIdeaCaret { 0%,45% { opacity: 1 } 55%,100% { opacity: 0 } }
      @keyframes aiIdeaShimmer { to { background-position: -200% 0 } }
      @keyframes aiIdeaSectionIn { from { opacity: 0; transform: translateY(4px) } to { opacity: 1; transform: none } }
      .ai-idea-in { animation: aiIdeaIn .42s cubic-bezier(.2,.7,.2,1) both; }
      .ai-idea-caret { display:inline-block; width:.5ch; height:1.05em; margin-left:2px; vertical-align:-.15em; background:hsl(var(--primary)); animation: aiIdeaCaret 1s steps(1) infinite; }
      .ai-idea-shimmer { background: linear-gradient(90deg, transparent, hsl(var(--primary) / .18), transparent); background-size: 200% 100%; animation: aiIdeaShimmer 1.4s linear infinite; }
      .ai-idea-section { animation: aiIdeaSectionIn .25s ease-out both; }
      .ai-idea-panel { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .3s ease; }
      .ai-idea-panel[data-open="true"] { grid-template-rows: 1fr; }
      .ai-idea-panel > div { overflow: hidden; min-height: 0; }
      @media (prefers-reduced-motion: reduce) {
        .ai-idea-in, .ai-idea-section, .ai-idea-shimmer { animation: none !important; }
        .ai-idea-caret { animation: none !important; opacity: 1; }
        .ai-idea-panel { transition: none !important; }
      }
    `}</style>
  );
}

function CopyButton({ text, label, className = "" }: { text: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  const { toast } = useToast();
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(text);
        setDone(true);
        toast({ title: `${label} copied` });
        setTimeout(() => setDone(false), 1500);
      }}
      title={`Copy ${label.toLowerCase()}`}
      aria-label={`Copy ${label.toLowerCase()}`}
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-primary ${className}`}
    >
      {done ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
    </button>
  );
}

/** Inline: (delivery cues) and [shot notes] are muted italic, **bold** is bold. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\([^)]*\)|\[[^\]]*\])/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\*\*.+\*\*$/.test(p) ? <strong key={i} className="font-semibold text-foreground">{p.slice(2, -2)}</strong>
        : /^[(\[]/.test(p) ? <span key={i} className="text-muted-foreground italic">{p}</span>
        : <Fragment key={i}>{p}</Fragment>)}
    </>
  );
}

const Caret = () => <span className="ai-idea-caret" aria-hidden />;

function SectionBody({ section, caret }: { section: ScriptSection; caret: boolean }) {
  const lastIdx = section.lines.length - 1;
  return (
    <div className="space-y-1.5">
      {section.lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1.5" />;
        const lab = parseLabeledLine(line);
        const end = caret && i === lastIdx ? <Caret /> : null;
        if (lab) {
          return (
            <p key={i} className="text-sm leading-relaxed flex gap-2">
              <span className="w-[6.75rem] flex-shrink-0 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{lab.label}</span>
              <span className="text-foreground"><Inline text={lab.value} />{end}</span>
            </p>
          );
        }
        return <p key={i} className="text-sm leading-relaxed text-foreground"><Inline text={line.replace(/^\s*[-*]\s+/, "• ")} />{end}</p>;
      })}
    </div>
  );
}

function Tweets({ sections, caret }: { sections: ScriptSection[]; caret: boolean }) {
  const tweets = parseTweets(sections.flatMap((s) => s.lines));
  return (
    <div className="space-y-2">
      {tweets.map((t, i) => {
        const over = t.text.length > 280;
        return (
          <div key={i} className="ai-idea-section group rounded-xl border border-card-border bg-background/40 p-3 flex gap-3">
            <span className="flex-shrink-0 mt-0.5 text-[11px] font-bold text-muted-foreground tabular-nums w-5">{t.n ?? i + 1}</span>
            <p className="flex-1 min-w-0 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
              {t.text}{caret && i === tweets.length - 1 ? <Caret /> : null}
            </p>
            <div className="flex flex-col items-end gap-1 flex-shrink-0">
              <CopyButton text={t.text} label={`Tweet ${t.n ?? i + 1}`} />
              <span className={`text-[10px] tabular-nums ${over ? "text-red-400" : "text-muted-foreground"}`}>{t.text.length}/280</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ScriptView({ text, platform, streaming }: { text: string; platform: string; streaming: boolean }) {
  const parsed = parseScript(text);
  const keys = (["hook", "body", "cta", "extras"] as ScriptGroupKey[]).filter((k) => parsed[k].length > 0);
  const lastKey = keys[keys.length - 1];

  return (
    <div className="space-y-4">
      {keys.map((k) => {
        const sections = parsed[k];
        const isLastGroup = streaming && k === lastKey;
        const isTw = platform === "twitter" && k !== "extras";
        return (
          <section key={k} className="ai-idea-section" aria-label={GROUP_LABEL[k]}>
            <div className="mb-1.5 flex items-center justify-between">
              <h4 className={`text-[11px] font-bold uppercase tracking-widest ${GROUP_STYLE[k]}`}>{GROUP_LABEL[k]}</h4>
              <CopyButton text={isTw ? parseTweets(sections.flatMap((s) => s.lines)).map((t) => t.text).join("\n\n") : sectionsText(sections)} label={GROUP_LABEL[k]} />
            </div>
            {isTw ? (
              <Tweets sections={sections} caret={isLastGroup} />
            ) : (
              <div className={k === "hook" ? "rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5" : "space-y-2"}>
                {sections.map((s, i) => {
                  const last = isLastGroup && i === sections.length - 1;
                  const beat = k === "body" && (s.heading || s.time) && platform !== "linkedin";
                  const inner = <SectionBody section={s} caret={last} />;
                  if (k === "hook" || !beat && !s.heading) {
                    return <Fragment key={i}>{i > 0 && <div className="h-2" />}{inner}</Fragment>;
                  }
                  return (
                    <div key={i} className="ai-idea-section rounded-xl border border-card-border bg-background/40 p-3">
                      <div className="mb-1.5 flex items-center gap-2">
                        {s.heading && <span className="text-xs font-semibold text-foreground">{s.heading}</span>}
                        {s.time && <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-primary">{s.time}</span>}
                      </div>
                      {inner}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

interface Props {
  idea: IdeaForCard;
  index: number;
  platform: "instagram" | "youtube" | "linkedin" | "twitter";
  niche: string;
  goal: string;
  ytDuration?: string;
  isLiked?: boolean;
  onToggleLike?: (idea: any) => void;
  onPublish?: (idea: any) => void;
  onCreditError?: (message: string) => void;
}

function IdeaResultCardImpl({ idea, index, platform, niche, goal, ytDuration, isLiked, onToggleLike, onPublish, onCreditError }: Props) {
  const { toast } = useToast();
  const { text, status, error, start } = useScriptStream();
  const open = status !== "idle";
  const streaming = status === "streaming";
  const PlatformIcon = platform === "instagram" ? Instagram : platform === "youtube" ? Youtube : platform === "linkedin" ? Linkedin : Twitter;

  const write = async () => {
    try {
      await start({
        title: idea.title,
        concept: idea.concept,
        captionStarter: idea.captionStarter,
        keyPoints: idea.keyPoints,
        cta: idea.cta,
        formatType: idea.formatType,
        platform,
        niche,
        goal,
        duration: platform === "youtube" ? (ytDuration?.trim() || "10") : undefined,
      });
    } catch (e: any) {
      if (e?.status === 402) onCreditError?.(e.message);
      else toast({ title: "Script generation failed", description: e?.message, variant: "destructive" });
    }
  };

  return (
    <Card
      className="ai-idea-in border border-card-border transition-colors duration-200 hover:border-primary/30"
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
      data-testid={`idea-card-${index}`}
    >
      <CardContent className="p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-primary/10">
            <span className="text-sm font-bold text-primary">{index + 1}</span>
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold leading-snug text-foreground">{idea.title}</h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {idea.bucket && (
                <Badge variant="outline" className={`h-5 text-[10px] capitalize ${BUCKET_STYLE[idea.bucket] || "border-primary/30 text-primary"}`}>{idea.bucket}</Badge>
              )}
              {typeof idea.confidenceScore === "number" && (
                <Badge variant="outline" className="h-5 border-zinc-500/30 text-[10px] text-zinc-300">Score {idea.confidenceScore}/10</Badge>
              )}
            </div>
          </div>
          <div className="flex flex-shrink-0 items-center gap-1">
            <button
              onClick={() => onToggleLike?.(idea)}
              data-testid={`save-idea-${index}`}
              className={`rounded-lg p-1.5 transition-colors ${isLiked ? "bg-red-500/10 text-red-400" : "text-muted-foreground hover:bg-red-500/10 hover:text-red-400"}`}
              title={isLiked ? "Unlike idea" : "Like idea"}
              aria-label={isLiked ? "Unlike idea" : "Like idea"}
            >
              <Heart className={`h-3.5 w-3.5 ${isLiked ? "fill-current" : ""}`} />
            </button>
            {(platform === "linkedin" || platform === "twitter") && onPublish && (
              <button
                onClick={() => onPublish(idea)}
                data-testid={`publish-idea-${index}`}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                title="Publish this idea"
                aria-label="Publish this idea"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {idea.captionStarter && (
          <div className="rounded-xl border-l-2 border-primary bg-primary/5 py-2.5 pl-3.5 pr-2">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm italic leading-relaxed text-foreground">“{idea.captionStarter}”</p>
              <CopyButton text={idea.captionStarter} label="Hook" className="flex-shrink-0" />
            </div>
          </div>
        )}

        {status === "idle" && (
          <button
            onClick={write}
            data-testid={`get-script-${index}`}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-sm transition-all duration-200 hover:brightness-110 active:scale-[.99] motion-reduce:transition-none motion-reduce:active:scale-100"
          >
            <Sparkles className="h-4 w-4" />
            Write my full script
            <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" style={{ background: "rgba(0,0,0,.28)" }}>2 credits</span>
          </button>
        )}

        <div className="ai-idea-panel" data-open={open} aria-live="polite">
          <div>
            {open && (
              <div className="space-y-3 border-t border-card-border pt-4" data-testid={`script-${index}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <PlatformIcon className="h-3.5 w-3.5 text-primary" />
                    {SCRIPT_NAME[platform]}
                    {streaming && <span className="text-[10px] font-medium text-muted-foreground">writing…</span>}
                  </div>
                  {text && !streaming && (
                    <button
                      onClick={() => { navigator.clipboard.writeText(fullCopyText(text, platform)); toast({ title: "Copied", description: platform === "linkedin" ? "Ready-to-post text copied." : "Full script copied." }); }}
                      data-testid={`copy-script-${index}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                    >
                      <Copy className="h-3 w-3" />
                      {platform === "linkedin" ? "Copy post" : platform === "twitter" ? "Copy thread" : "Copy full script"}
                    </button>
                  )}
                </div>

                {!text && streaming && (
                  <div className="space-y-2" aria-hidden>
                    <div className="ai-idea-shimmer h-4 w-2/3 rounded bg-muted/30" />
                    <div className="ai-idea-shimmer h-4 w-full rounded bg-muted/30" />
                    <div className="ai-idea-shimmer h-4 w-5/6 rounded bg-muted/30" />
                  </div>
                )}

                {text && <ScriptView text={text} platform={platform} streaming={streaming} />}

                {status === "error" && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-xs text-red-300">
                    <span className="flex items-center gap-2"><AlertCircle className="h-3.5 w-3.5" />{error || "Script generation failed"}</span>
                    <button onClick={write} className="inline-flex items-center gap-1 font-semibold text-red-200 hover:underline"><RefreshCw className="h-3 w-3" />Try again (2 credits)</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export const IdeaResultCard = memo(IdeaResultCardImpl);
export default IdeaResultCard;
