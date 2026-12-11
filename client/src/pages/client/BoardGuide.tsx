import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronUp, Link2, AlignLeft, Loader2, Sparkles, StickyNote, Video, X } from "lucide-react";
import {
  MAX_CONTENT_CHARS, boardReadiness, guidanceText, readableText, GUIDED_NEEDS_SOURCE_MESSAGE,
  type BoardItem, type GuidedFormat, type ItemKind,
} from "@shared/boards";

type GuideItem = Pick<BoardItem, "id" | "kind" | "title" | "url" | "content" | "color">;
type SaveState = "saved" | "saving" | "error";

export interface BoardGuideProps {
  items: GuideItem[];
  save: SaveState;
  /** True while the copilot is answering. */
  busy: boolean;
  /** Daily copilot limit used up (existing limit, unchanged). */
  limitReached?: boolean;
  /** Drafts the copilot has already returned in this chat. */
  draftsReady?: number;
  /** Failure text from the last guided attempt (e.g. edits could not be saved). */
  error?: string | null;
  defaultOpen?: boolean;
  /** Controlled open state (the Copilot panel needs to know whether recovery guidance is visible). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onAddReference: (kind: ItemKind) => void;
  /** Writes the pasted text into the card (normal autosave path). Nothing is read or fetched on its own. */
  onAddContext: (id: string, content: string) => void;
  onGenerate: (format: GuidedFormat) => void;
}

const KIND_LABEL: Record<ItemKind, string> = { video: "Video", link: "Link", note: "Note", text: "Text" };
const STATUS_LABEL = { ready: "Readable", "needs-context": "Needs context", draft: "AI draft" } as const;

export function BoardGuide({ items, save, busy, limitReached, draftsReady = 0, error, defaultOpen, open: openProp, onOpenChange, onAddReference, onAddContext, onGenerate }: BoardGuideProps) {
  const r = useMemo(() => boardReadiness(items), [items]);
  const [openState, setOpenState] = useState(defaultOpen ?? r.readable === 0);
  const open = openProp ?? openState;
  const setOpen = (v: boolean) => { setOpenState(v); onOpenChange?.(v); };
  const [format, setFormat] = useState<GuidedFormat>("hooks");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [formErr, setFormErr] = useState<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  useEffect(() => { if (editing) taRef.current?.focus(); }, [editing]);
  useEffect(() => { if (editing && !byId.has(editing)) setEditing(null); }, [editing, byId]);

  const openEditor = (id: string) => { setEditing(id); setDraft(""); setFormErr(null); };
  const saveContext = () => {
    const it = editing ? byId.get(editing) : null; if (!it) return;
    const add = draft.trim();
    if (!readableText(add)) { setFormErr("Paste the transcript or your notes. A link on its own is not something the copilot can read."); return; }
    const merged = readableText(it.content) ? `${it.content.trimEnd()}\n\n${add}` : add;
    if (merged.length > MAX_CONTENT_CHARS) { setFormErr(`That is too long for one card (max ${MAX_CONTENT_CHARS.toLocaleString()} characters). Paste a shorter part.`); return; }
    onAddContext(it.id, merged); setEditing(null); setDraft(""); setFormErr(null);
  };

  const blocked = r.readable === 0;
  const why = busy ? "The copilot is answering…" : limitReached ? "You've used today's copilot messages. Your board is saved." : blocked ? GUIDED_NEEDS_SOURCE_MESSAGE : null;

  const stepFmt = (N: number) => (
      <div className="gd-step"><span className="n">{N}</span><div className="b">
        <div className="t" id="gd-fmt">What do you want first?</div>
        <div className="gd-seg" role="radiogroup" aria-labelledby="gd-fmt">
          {(["hooks", "script"] as const).map((f) => (
            <button key={f} role="radio" aria-checked={format === f} className={format === f ? "on" : ""} onClick={() => setFormat(f)}>{f === "hooks" ? "Hooks" : "Short script"}</button>
          ))}
        </div>
      </div></div>
  );
  const stepRef = (N: number) => (
      <div className="gd-step"><span className="n">{N}</span><div className="b">
        <div className="t">Add a reference</div>
        <div className="gd-row">
          <button className="bd-btn sm" onClick={() => onAddReference("video")}><Video size={13} /> Video</button>
          <button className="bd-btn sm" onClick={() => onAddReference("link")}><Link2 size={13} /> Link</button>
          <button className="bd-btn sm" onClick={() => onAddReference("note")}><StickyNote size={13} /> Note</button>
          <button className="bd-btn sm" onClick={() => onAddReference("text")}><AlignLeft size={13} /> Pasted text</button>
        </div>
      </div></div>
  );
  const stepCheck = (N: number) => (
      <div className="gd-step"><span className="n">{N}</span><div className="b">
        <div className="t">Check what the copilot can read</div>
        <p className={`gd-say ${r.state}`} role="status">{guidanceText(r)}</p>
        {r.cards.length > 0 && (
          <ul className="gd-cards">
            {r.cards.map((c) => {
              const it = byId.get(c.id)!;
              const label = it.title || (it.url ? it.url.replace(/^https?:\/\/(www\.)?/, "") : "Untitled");
              return (
                <li key={c.id} className={c.status}>
                  <div className="gd-line">
                    <span className="k">{KIND_LABEL[c.kind]}</span>
                    <span className="nm" title={label}>{label}</span>
                    <span className={`st ${c.status}`}>{c.status === "ready" ? <Check size={11} /> : c.status === "needs-context" ? <AlertTriangle size={11} /> : null}{STATUS_LABEL[c.status]}</span>
                    {c.status !== "draft" && (
                      <button className="bd-btn sm" onClick={() => (editing === c.id ? setEditing(null) : openEditor(c.id))} aria-expanded={editing === c.id} aria-label={`Add context to ${label}`}>
                        {editing === c.id ? <X size={12} /> : null}{editing === c.id ? "Cancel" : c.status === "ready" ? "Add more" : "Add context"}
                      </button>
                    )}
                  </div>
                  {editing === c.id && (
                    <div className="gd-edit">
                      <textarea ref={taRef} value={draft} maxLength={MAX_CONTENT_CHARS} rows={4} aria-label={`Transcript or notes for ${label}`}
                        placeholder="Paste the transcript or your own notes about this reference. It is saved to this card only." onChange={(e) => { setDraft(e.target.value); setFormErr(null); }} />
                      {formErr && <p className="gd-err" role="alert">{formErr}</p>}
                      <div className="gd-row"><button className="bd-btn sm primary" onClick={saveContext} disabled={!draft.trim()}>Save to card</button></div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div></div>
  );
  const stepCompact = (N: number) => (
      <div className="gd-step"><span className="n">{N}</span><div className="b">
        <div className="t" id="gd-fmt2">Format and references</div>
        <div className="gd-row" style={{ marginBottom: 6 }}>
          <div className="gd-seg" role="radiogroup" aria-labelledby="gd-fmt2">
            {(["hooks", "script"] as const).map((f) => (
              <button key={f} role="radio" aria-checked={format === f} className={format === f ? "on" : ""} onClick={() => setFormat(f)}>{f === "hooks" ? "Hooks" : "Short script"}</button>
            ))}
          </div>
        </div>
        <div className="gd-row">
          <button className="bd-btn sm" onClick={() => onAddReference("video")}><Video size={13} /> Video</button>
          <button className="bd-btn sm" onClick={() => onAddReference("link")}><Link2 size={13} /> Link</button>
          <button className="bd-btn sm" onClick={() => onAddReference("note")}><StickyNote size={13} /> Note</button>
          <button className="bd-btn sm" onClick={() => onAddReference("text")}><AlignLeft size={13} /> Text</button>
        </div>
      </div></div>
  );
  const stepGen = (N: number) => (
      <div className="gd-step"><span className="n">{N}</span><div className="b">
        <div className="t">Generate your first draft</div>
        <div className="gd-row">
          <button className="bd-btn sm primary" disabled={!!why} onClick={() => onGenerate(format)} aria-describedby="gd-why">
            {busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} {format === "hooks" ? "Write 5 hooks" : "Write a short script"}
          </button>
          {save === "saving" && <span className="gd-mini">Saving your edits…</span>}
        </div>
        {why && <p id="gd-why" className="gd-mini">{why}</p>}
        {error && <p className="gd-err" role="alert">{error}</p>}
      </div></div>
  );
  const stepAdd = (N: number) => (
      <div className="gd-step"><span className="n">{N}</span><div className="b">
        <div className="t">Add the draft to your canvas</div>
        <p className="gd-mini">{draftsReady > 0 ? `${draftsReady} ${draftsReady === 1 ? "draft is" : "drafts are"} ready below. Press “Add to board” on the ones you want. Nothing is added until you do.` : "Drafts appear in the chat below. You choose which ones to add; nothing is added on its own."}</p>
      </div></div>
  );

  if (!open) {
    return (
      <div className="gd gd-closed" data-ui>
        <button className="bd-btn sm ghost" onClick={() => setOpen(true)} aria-expanded={false}><Sparkles size={13} /> Guided setup <ChevronDown size={13} /></button>
        <span className="gd-mini">{r.readable} readable of {r.visible} {r.visible === 1 ? "card" : "cards"}</span>
      </div>
    );
  }
  return (
    <section className="gd" data-ui aria-label="Guided setup">
      <div className="gd-head">
        <h4><Sparkles size={13} /> Guided setup</h4>
        <button className="bd-btn sm ghost" onClick={() => setOpen(false)} aria-expanded><ChevronUp size={13} /> Skip for now</button>
      </div>

      {(r.visible > 0 ? [stepCheck, stepCompact, stepGen, stepAdd] : [stepFmt, stepRef, stepCheck, stepGen, stepAdd]).map((node, i) => <Fragment key={i}>{node(i + 1)}</Fragment>)}
    </section>
  );
}
