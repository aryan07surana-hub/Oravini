import { AlertTriangle } from "lucide-react";
import { INTENT_CHIP, INTENT_COLOR, type Draft, type WindowInfo } from "./api";

export function SuggestionPills({ drafts, window: w, onPick }: { drafts: Draft[]; window: WindowInfo; onPick: (d: Draft, index: number) => void }) {
  return (
    <div className="space-y-2" data-testid="setter-pills">
      {!w.inside && (
        <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-[11px]" data-testid="setter-outside-warning">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
          <span>This lead is outside the 24-hour window (or the last message time is unknown). Meta treats promotional messages outside 24h as a violation. You'll be asked to confirm before sending.</span>
        </div>
      )}
      {drafts.map((d, i) => (
        <button key={i} onClick={() => onPick(d, i)} data-testid={`pill-${d.intent}`}
          className="w-full text-left p-3 rounded-xl border border-card-border bg-card hover:border-primary/50 transition-colors">
          <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full border mb-1.5 ${INTENT_COLOR[d.intent]}`}>{INTENT_CHIP[d.intent]}</span>
          <p className="text-sm text-foreground whitespace-pre-wrap">{d.text}</p>
        </button>
      ))}
      <p className="text-[10px] text-muted-foreground">Click a suggestion to load it into the Send DM composer. You review, edit and send; nothing is sent automatically.</p>
    </div>
  );
}
