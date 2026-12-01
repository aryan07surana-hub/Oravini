import { Scissors, ZoomIn, Film, Type, ArrowLeftRight, Sparkles, Plus, Check } from "lucide-react";
import {
  buildSmartCutItems,
  type CutSuggestion,
  type VisualSuggestion,
} from "@/lib/editPlanTimeline";

const KIND_META: Record<string, { icon: any; cls: string; badge: string; label: string }> = {
  cut: { icon: Scissors, cls: "text-red-400", badge: "bg-red-500/15 text-red-400 border-red-500/30", label: "Cuts" },
  zoom: { icon: ZoomIn, cls: "text-yellow-400", badge: "bg-yellow-500/15 text-yellow-400 border-yellow-500/30", label: "Zooms" },
  broll: { icon: Film, cls: "text-purple-400", badge: "bg-purple-500/15 text-purple-400 border-purple-500/30", label: "B-Roll" },
  "text-overlay": { icon: Type, cls: "text-blue-400", badge: "bg-blue-500/15 text-blue-400 border-blue-500/30", label: "Text Overlays" },
  transition: { icon: ArrowLeftRight, cls: "text-green-400", badge: "bg-green-500/15 text-green-400 border-green-500/30", label: "Transitions" },
  effect: { icon: Sparkles, cls: "text-cyan-400", badge: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30", label: "Effects" },
};

const SEV_CLS: Record<string, string> = {
  high: "bg-red-500/20 text-red-400",
  medium: "bg-yellow-500/20 text-yellow-400",
  low: "bg-muted text-muted-foreground",
};

const GROUP_ORDER = ["cut", "zoom", "broll", "text-overlay", "transition", "effect"];

interface Props {
  cuts?: CutSuggestion[];
  visuals?: VisualSuggestion[];
  /** Optional: save a b-roll suggestion to the user's b-roll library. */
  onSaveBroll?: (text: string, key: string) => void;
  savedBrolls?: Set<string>;
  savingBrolls?: Set<string>;
}

/** Dedicated Smart Cut Suggestions panel: every cut, zoom and b-roll move from
 *  the AI edit plan, grouped by kind and sorted by timecode. */
export default function SmartCutPanel({ cuts = [], visuals = [], onSaveBroll, savedBrolls, savingBrolls }: Props) {
  const items = buildSmartCutItems(cuts, visuals);
  if (!items.length) {
    return (
      <p className="text-xs text-muted-foreground text-center py-6" data-testid="smart-cut-empty">
        No smart cut suggestions in this plan yet.
      </p>
    );
  }

  const groups = GROUP_ORDER
    .map((kind) => ({ kind, rows: items.filter((it) => it.kind === kind) }))
    .filter((g) => g.rows.length > 0);

  const nCuts = items.filter((i) => i.kind === "cut").length;
  const nZooms = items.filter((i) => i.kind === "zoom").length;
  const nBroll = items.filter((i) => i.kind === "broll").length;

  return (
    <div className="space-y-4" data-testid="smart-cut-panel">
      <p className="text-[10px] font-mono text-muted-foreground" data-testid="smart-cut-counts">
        {nCuts} cuts · {nZooms} zooms · {nBroll} b-roll · {items.length} total moves
      </p>
      {groups.map(({ kind, rows }) => {
        const meta = KIND_META[kind] || KIND_META.effect;
        const Icon = meta.icon;
        return (
          <div key={kind}>
            <p className={`text-xs font-bold mb-2 flex items-center gap-2 ${meta.cls}`}>
              <Icon className="w-3.5 h-3.5" />
              {meta.label}
              <span className="text-[10px] font-mono text-muted-foreground">({rows.length})</span>
            </p>
            <div className="space-y-2">
              {rows.map((it, j) => {
                const key = `${kind}-${it.sourceIndex}`;
                return (
                  <div
                    key={j}
                    data-testid={`smart-cut-${kind}-${j}`}
                    className="flex items-start gap-3 p-3 rounded-xl border bg-muted/10 border-muted/20"
                  >
                    <div className="flex-shrink-0 w-20 text-center">
                      <p className="text-[10px] font-mono text-primary">{it.timecode}</p>
                      <div className="flex items-center justify-center gap-1 mt-1 flex-wrap">
                        <span className={`inline-flex px-1.5 py-0.5 rounded border text-[9px] font-semibold ${meta.badge}`}>
                          {kind === "broll" ? "b-roll" : kind}
                        </span>
                        {it.severity && (
                          <span className={`inline-flex px-1.5 py-0.5 rounded text-[9px] font-semibold ${SEV_CLS[it.severity] || SEV_CLS.low}`}>
                            {it.severity}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-foreground font-medium">{it.title}</p>
                      {it.detail && <p className="text-xs text-muted-foreground mt-0.5">→ {it.detail}</p>}
                    </div>
                    {kind === "broll" && onSaveBroll && (
                      <button
                        type="button"
                        data-testid={`smart-cut-save-broll-${j}`}
                        disabled={savingBrolls?.has(key) || savedBrolls?.has(key)}
                        onClick={() => onSaveBroll(it.title, key)}
                        className="flex-shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-lg border border-purple-500/30 text-purple-300 hover:bg-purple-500/10 disabled:opacity-50"
                      >
                        {savedBrolls?.has(key) ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                        {savedBrolls?.has(key) ? "Saved" : savingBrolls?.has(key) ? "Saving…" : "Library"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
