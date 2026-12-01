import { Scissors, ZoomIn, Film, Type, ArrowLeftRight, Sparkles } from "lucide-react";
import {
  buildTimelineModel,
  fmtClock,
  fmtTimecode,
  DEFAULT_FPS,
  type TimelineSegment,
  type CutSuggestion,
  type VisualSuggestion,
} from "@/lib/editPlanTimeline";

const SEG_COLORS: Record<string, string> = {
  hook: "bg-red-500",
  body: "bg-blue-500",
  payoff: "bg-green-500",
  cta: "bg-amber-400",
  transition: "bg-zinc-400",
};

const VISUAL_META: Record<string, { icon: any; cls: string; label: string }> = {
  zoom: { icon: ZoomIn, cls: "text-yellow-400 border-yellow-500/40 bg-yellow-500/15", label: "Zoom" },
  broll: { icon: Film, cls: "text-purple-400 border-purple-500/40 bg-purple-500/15", label: "B-roll" },
  "text-overlay": { icon: Type, cls: "text-blue-400 border-blue-500/40 bg-blue-500/15", label: "Text" },
  transition: { icon: ArrowLeftRight, cls: "text-green-400 border-green-500/40 bg-green-500/15", label: "Transition" },
  effect: { icon: Sparkles, cls: "text-cyan-400 border-cyan-500/40 bg-cyan-500/15", label: "Effect" },
};

interface Props {
  timeline: TimelineSegment[];
  cuts?: CutSuggestion[];
  visuals?: VisualSuggestion[];
  appliedEdits?: Set<number | string>;
  onToggle?: (id: any) => void;
  fps?: number;
}

/** Frame/time-accurate timeline view of the AI edit plan: proportional
 *  segment bar on a real time ruler, with cut and visual-move markers on the
 *  same axis. Falls back to an even layout when the plan's timestamps cannot
 *  be parsed. */
export default function EditPlanTimeline({ timeline, cuts = [], visuals = [], appliedEdits, onToggle, fps = DEFAULT_FPS }: Props) {
  const model = buildTimelineModel(timeline, cuts, visuals);
  if (!model.segments.length) return null;

  return (
    <div className="rounded-xl border border-muted/20 bg-muted/5 p-3 space-y-2" data-testid="edit-plan-timeline">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Timeline</p>
        <span
          className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${model.accurate ? "text-green-400 border-green-500/30 bg-green-500/10" : "text-yellow-400 border-yellow-500/30 bg-yellow-500/10"}`}
          data-testid="edit-plan-timeline-mode"
        >
          {model.accurate ? `time-accurate · ${fps}fps` : "approximate layout"} · {fmtClock(model.totalSec)}
        </span>
      </div>

      {/* Ruler */}
      <div className="relative h-5 select-none" data-testid="timeline-ruler">
        {model.ticks.map((t) => (
          <div key={t} className="absolute top-0 bottom-0" style={{ left: `${(t / model.totalSec) * 100}%` }}>
            <div className="w-px h-1.5 bg-muted-foreground/40" />
            <p className="text-[8px] font-mono text-muted-foreground/70 -translate-x-1/2 mt-0.5">{fmtClock(t)}</p>
          </div>
        ))}
      </div>

      {/* Segment bar */}
      <div className="relative h-9 rounded-lg overflow-hidden bg-black/20 border border-muted/10">
        {model.segments.map((bar) => {
          const seg = timeline[bar.index] as any;
          const segId = seg?.id ?? bar.index;
          const done = appliedEdits?.has(segId);
          const color = SEG_COLORS[seg?.type] || "bg-muted";
          return (
            <button
              key={bar.index}
              type="button"
              data-testid={`tl-seg-${bar.index}`}
              onClick={() => onToggle?.(segId)}
              title={`${fmtTimecode(bar.start, fps)} → ${fmtTimecode(bar.end, fps)} · ${seg?.label || ""} [${seg?.action || ""}]${seg?.note ? ` — ${seg.note}` : ""}`}
              className={`absolute top-0 bottom-0 ${color} ${done ? "opacity-20" : "opacity-80 hover:opacity-100"} border-r border-black/40 transition-opacity overflow-hidden`}
              style={{ left: `${bar.leftPct}%`, width: `${bar.widthPct}%` }}
            >
              <span className="block px-1 text-[8px] font-bold text-white/90 truncate leading-9 drop-shadow">
                {seg?.label}
              </span>
            </button>
          );
        })}
        {/* Cut markers */}
        {model.cutMarkers.map((m) => {
          const c = cuts[m.index] as any;
          return (
            <div
              key={`cut-${m.index}`}
              data-testid={`tl-cut-${m.index}`}
              title={`${fmtTimecode(m.sec, fps)} · CUT — ${c?.reason || ""}${c?.fix ? ` → ${c.fix}` : ""}`}
              className="absolute top-0 bottom-0 w-0.5 bg-red-500/90"
              style={{ left: `${m.posPct}%` }}
            >
              <Scissors className="w-2.5 h-2.5 text-red-400 -translate-x-1/2 -mt-0.5" />
            </div>
          );
        })}
      </div>

      {/* Visual moves lane */}
      {model.visualMarkers.length > 0 && (
        <div className="relative h-6 rounded-md bg-black/10 border border-muted/10" data-testid="tl-visual-lane">
          {model.visualMarkers.map((m) => {
            const v = visuals[m.index] as any;
            const meta = VISUAL_META[v?.type] || VISUAL_META.effect;
            const Icon = meta.icon;
            return (
              <div
                key={`vis-${m.index}`}
                data-testid={`tl-vis-${m.index}`}
                title={`${fmtTimecode(m.sec, fps)} · ${meta.label} — ${v?.description || ""}`}
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full border flex items-center justify-center ${meta.cls}`}
                style={{ left: `${m.posPct}%` }}
              >
                <Icon className="w-3 h-3" />
              </div>
            );
          })}
        </div>
      )}

      {/* Legend */}
      <div className="flex items-center gap-3 flex-wrap pt-0.5">
        {Object.entries(SEG_COLORS).map(([type, cls]) =>
          timeline.some((s: any) => s?.type === type) ? (
            <span key={type} className="flex items-center gap-1 text-[9px] text-muted-foreground">
              <span className={`w-2 h-2 rounded-sm ${cls}`} />{type}
            </span>
          ) : null,
        )}
        {model.cutMarkers.length > 0 && (
          <span className="flex items-center gap-1 text-[9px] text-muted-foreground">
            <Scissors className="w-2.5 h-2.5 text-red-400" />cut
          </span>
        )}
      </div>
    </div>
  );
}
