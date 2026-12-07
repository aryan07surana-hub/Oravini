import { ease, clamp, fadeStyle, typed, useLoop } from "./landingMotion";

/* Six looping "tool at work" scenes for the step-by-step section. Each is a pure function of time `t` (ms).
   They run only while on screen and, with prefers-reduced-motion, show their finished frame. */

const GR = ["linear-gradient(135deg,#7aa7ff,#2e78ef)", "linear-gradient(135deg,#ffb38a,#e8627c)", "linear-gradient(135deg,#7be0c3,#2a9d8f)"];
const Stage = ({ children, r, t, cycle }: { children: React.ReactNode; r: React.Ref<HTMLDivElement>; t: number; cycle: number }) =>
  <div ref={r} className="fl-stage" aria-hidden="true"><div className="fx-wrap" style={fadeStyle(t, cycle, window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)}>{children}</div></div>;
const pop = (on: boolean) => "fx-pop" + (on ? " on" : "");
const Typing = ({ on }: { on: boolean }) => <span className={"fx-typing" + (on ? " on" : "")}><i /><i /><i /></span>;

export function DMScene() {
  const C = 9500, { ref, t } = useLoop(C, 7600);
  const [kw, kwr] = typed("GUIDE", t, 1900, 230), [rp, rpr] = typed("Here's your guide 👉 oravini.com/guide", t, 3300, 55);
  return (
    <Stage r={ref} t={t} cycle={C}>
      <div className="fx-lbl">1 · Pick a reel</div>
      <div className="fx-reels">{GR.map((g, i) => <div key={i} className={"fx-reel" + (t >= 700 && i === 1 ? " sel" : "")} style={{ background: g }}>▶{t >= 700 && i === 1 && <em>Selected</em>}</div>)}</div>
      <div className="fx-lbl">2 · Keyword</div>
      <div className="fx-field"><span>{kw}</span><i className="fx-caret" style={{ opacity: t > 1800 && t < 3300 ? 1 : 0 }} /><span style={{ visibility: "hidden" }}>{kwr}</span></div>
      <div className="fx-lbl">3 · Auto-reply</div>
      <div className="fx-white fx-reply"><span>{rp}</span><span style={{ visibility: "hidden" }}>{rpr}</span></div>
      <div className={"fx-live" + (t >= 6100 ? " on" : "")}><b />Live · replies in seconds{t >= 7000 && <u>+1 lead saved</u>}</div>
    </Stage>
  );
}

export function SetterScene() {
  const C = 11800, { ref, t } = useLoop(C, 9600);
  const msgs = [{ at: 900, me: true, x: "How much is coaching?" }, { at: 2700, me: false, x: "Happy to help! What's your main goal?" }, { at: 4500, me: true, x: "Get to 10K followers" }, { at: 6000, me: false, x: "Great. Pick a time that suits you 👇" }];
  const typing = msgs.find((m, i) => !m.me && t >= m.at - 900 && t < m.at);
  const slot = t >= 8000 ? 1 : -1;
  return (
    <Stage r={ref} t={t} cycle={C}>
      <div className="fx-chat">
        {msgs.map((m, i) => t >= m.at && <div key={i} className={"fx-in fx-msg " + (m.me ? "me" : "ai")}>{!m.me && <small>AI setter</small>}{m.x}</div>)}
        {typing && <div className="fx-in fx-msg ai"><Typing on /></div>}
        {t >= 6900 && <div className="fx-in fx-cal">{["Tue 2:00", "Tue 4:30", "Wed 11:00"].map((s, i) => <span key={s} className={i === slot ? "pick" : ""}>{s}</span>)}</div>}
        {t >= 8800 && <div className="fx-in fx-booked">✓ Call booked · Tue 4:30 PM</div>}
      </div>
    </Stage>
  );
}

export function WebinarScene() {
  const C = 10800, { ref, t } = useLoop(C, 8800);
  const n = Math.round(1284 * ease((t - 2700) / 3200));
  return (
    <Stage r={ref} t={t} cycle={C}>
      <div className="fx-page">
        <div className={pop(t >= 300) + " fx-bar"} /><div className={pop(t >= 900) + " fx-h"} /><div className={pop(t >= 1300) + " fx-h s"} />
        <div className={pop(t >= 1800) + " fx-btn"}>Save my seat</div>
      </div>
      <div className="fx-stats">
        <div className={pop(t >= 2500)}><b>{n.toLocaleString()}</b><small>registered</small></div>
        <div className={pop(t >= 6200) + " fx-livebadge"}><i />LIVE</div>
      </div>
      <div className={pop(t >= 7000) + " fx-offer"}>📌 Offer pinned in the room{t >= 8300 && <u>+$297</u>}</div>
    </Stage>
  );
}

export function CoachScene() {
  const C = 9600, { ref, t } = useLoop(C, 7600);
  const rows = [["Morning routine hook", 38], ["3 mistakes beginners make", 91], ["Day in my life", 54], ["Stop scrolling, do this", 87]] as const;
  const win = t >= 4600;
  return (
    <Stage r={ref} t={t} cycle={C}>
      {rows.map(([x, s], i) => {
        const p = ease((t - 500 - i * 650) / 900), isWin = win && s >= 80;
        return (
          <div key={x} className={"fx-row" + (isWin ? " win" : "")}>
            <span className="fx-th" style={{ background: GR[i % 3] }} />
            <span className="fx-tt">{x}</span>
            <span className="fx-sc"><i style={{ width: `${s * p}%` }} /></span>
            <b>{Math.round(s * p)}</b>{isWin && <em>★</em>}
          </div>
        );
      })}
      <div className={pop(t >= 6300) + " fx-chip"}>Your formula: question hook · under 12s</div>
    </Stage>
  );
}

export function IdeasScene() {
  const C = 10000, { ref, t } = useLoop(C, 8200);
  const [tp, tpr] = typed("Fitness coach for busy moms", t, 300, 70);
  const hooks = ["3 meals a busy mom can make in 10 minutes", "Stop doing crunches. Do this instead", "The 5-minute workout moms actually keep", "I lost 12 lbs without a gym. Here's how"];
  const planned = clamp((t - 6500) / 1500);
  return (
    <Stage r={ref} t={t} cycle={C}>
      <div className="fx-field"><span>{tp}</span><i className="fx-caret" style={{ opacity: t < 2300 ? 1 : 0 }} /><span style={{ visibility: "hidden" }}>{tpr}</span></div>
      {hooks.map((h, i) => <div key={h} className={pop(t >= 2500 + i * 900) + " fx-hook"}><span>✨</span>{h}</div>)}
      <div className={pop(t >= 6300) + " fx-plan"}>
        <span>30 days planned</span>
        <span className="fx-dots">{Array.from({ length: 12 }).map((_, i) => <i key={i} className={planned * 12 > i ? "on" : ""} />)}</span>
      </div>
    </Stage>
  );
}

export function CRMScene() {
  const C = 11800, { ref, t } = useLoop(C, 9000);
  const cols = ["New", "Warm", "Call", "Won"];
  // each card: [appears, ...times it advances to the next column]
  const cards: { n: string; s: string; at: number; adv: number[] }[] = [
    { n: "Maya", s: "DM", at: 400, adv: [1900, 3900, 6100] },
    { n: "Jon", s: "Form", at: 1200, adv: [3300, 5600] },
    { n: "Priya", s: "Webinar", at: 2800, adv: [5300] },
  ];
  return (
    <Stage r={ref} t={t} cycle={C}>
      <div className="fx-board">
        {cols.map((c, i) => <div key={c} className={"fx-col" + (i === 3 && t >= 6100 ? " won" : "")}><small>{c}</small></div>)}
        {cards.map((c, r) => {
          const col = c.adv.filter(a => t >= a).length;
          return (
            <div key={c.n} className={"fx-card" + (col === 3 ? " won" : "")} style={{ left: `calc(${col * 25}% + 3px)`, top: 26 + r * 50, opacity: t >= c.at ? 1 : 0 }}>
              <b>{c.n}</b><small>{col === 3 ? "Closed ✓" : c.s}</small>
            </div>
          );
        })}
      </div>
    </Stage>
  );
}

export const SCENES: Record<string, () => JSX.Element> = { "DM Automation": DMScene, "AI Setter": SetterScene, "Webinars": WebinarScene, "Content Coach": CoachScene, "Content Ideas": IdeasScene, "AI CRM": CRMScene };

export const FLOW_ANIM_CSS = `
.fl-stage{position:relative;height:268px;border-radius:16px;overflow:hidden;padding:13px 14px;color:#fff;font-size:12px;background:radial-gradient(120% 90% at 100% 0,rgba(125,170,255,.42),transparent 55%),linear-gradient(135deg,#0a1646 0,#17369b 62%,#2563d9 100%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)}
.fl-stage:before{content:"";position:absolute;inset:0;pointer-events:none;background-image:linear-gradient(rgba(255,255,255,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.05) 1px,transparent 1px);background-size:30px 30px;-webkit-mask-image:radial-gradient(ellipse at 80% 0,#000 10%,transparent 75%);mask-image:radial-gradient(ellipse at 80% 0,#000 10%,transparent 75%)}
.fx-wrap{position:relative;height:100%;display:flex;flex-direction:column;gap:7px}
.fx-pop{opacity:0;transform:translateY(8px) scale(.97);transition:opacity .4s ease,transform .45s cubic-bezier(.16,1,.3,1)}.fx-pop.on{opacity:1;transform:none}
.fx-lbl{font-size:9.5px;letter-spacing:.09em;text-transform:uppercase;color:#bcd5ff;font-weight:700}
.fx-reels{display:flex;gap:8px}.fx-reel{position:relative;flex:1;height:44px;border-radius:9px;display:grid;place-items:center;font-size:12px;opacity:.7;transition:all .4s}
.fx-reel.sel{opacity:1;box-shadow:0 0 0 2px #fff,0 8px 20px -6px rgba(0,0,0,.5);transform:translateY(-2px)}.fx-reel em{position:absolute;bottom:3px;font-style:normal;font-size:8.5px;font-weight:700;background:rgba(10,22,70,.75);border-radius:99px;padding:1px 6px}
.fx-field{display:flex;align-items:center;min-height:28px;padding:0 11px;border-radius:9px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.28);font-weight:700;letter-spacing:.04em;white-space:nowrap;overflow:hidden}
.fx-caret{width:2px;height:14px;background:#fff;margin-left:2px;animation:fxBlink .8s steps(1) infinite}@keyframes fxBlink{50%{background:transparent}}
.fx-white{background:#fff;color:#101828;border-radius:10px}.fx-reply{padding:8px 11px;font-weight:600;min-height:34px}
.fx-live{display:flex;align-items:center;gap:7px;margin-top:auto;font-weight:700;opacity:.35;transition:opacity .4s}.fx-live.on{opacity:1}
.fx-live b{width:8px;height:8px;border-radius:50%;background:#5ee0a0;box-shadow:0 0 0 0 rgba(94,224,160,.7)}.fx-live.on b{animation:fxPing 1.5s infinite}@keyframes fxPing{70%{box-shadow:0 0 0 8px rgba(94,224,160,0)}100%{box-shadow:0 0 0 0 rgba(94,224,160,0)}}
.fx-live u{margin-left:auto;text-decoration:none;background:#5ee0a0;color:#06341e;border-radius:99px;padding:2px 9px;font-size:10.5px}
.fx-typing{display:inline-flex;gap:4px}.fx-typing i{width:6px;height:6px;border-radius:50%;background:#7a8aa6;animation:fxDot 1s infinite}.fx-typing i:nth-child(2){animation-delay:.15s}.fx-typing i:nth-child(3){animation-delay:.3s}@keyframes fxDot{40%{transform:translateY(-3px);opacity:1}0%,80%,100%{opacity:.35}}
.fx-chat{display:flex;flex-direction:column;justify-content:flex-end;gap:6px;height:100%;-webkit-mask-image:linear-gradient(transparent,#000 22px);mask-image:linear-gradient(transparent,#000 22px)}.fx-in{animation:fxIn .4s cubic-bezier(.16,1,.3,1) both}@keyframes fxIn{from{opacity:0;transform:translateY(8px) scale(.97)}}
.fx-msg{max-width:82%;padding:7px 10px;border-radius:12px;line-height:1.35;font-weight:500}.fx-msg.me{align-self:flex-end;background:#fff;color:#101828;border-bottom-right-radius:4px}.fx-msg.ai{align-self:flex-start;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.25);border-bottom-left-radius:4px}.fx-msg small{display:block;font-size:8.5px;letter-spacing:.08em;text-transform:uppercase;color:#bcd5ff;font-weight:700;margin-bottom:2px}
.fx-cal{display:flex;gap:6px}.fx-cal span{flex:1;text-align:center;padding:6px 2px;border-radius:8px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);font-size:10.5px;font-weight:600;transition:all .35s}.fx-cal span.pick{background:#fff;color:#17369b;transform:scale(1.06);box-shadow:0 6px 16px -6px rgba(0,0,0,.5)}
.fx-booked{background:#5ee0a0;color:#06341e;font-weight:800;border-radius:10px;padding:7px 10px;text-align:center}
.fx-page{background:#fff;border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px}.fx-bar{height:8px;width:38%;border-radius:4px;background:#17369b}.fx-h{height:10px;width:82%;border-radius:4px;background:#d8e3f7}.fx-h.s{width:56%}.fx-btn{align-self:flex-start;background:linear-gradient(135deg,#17369b,#2563d9);color:#fff;border-radius:8px;padding:5px 12px;font-weight:700;font-size:11px}
.fx-stats{display:flex;align-items:center;justify-content:space-between}.fx-stats b{font-size:26px;letter-spacing:-.03em;line-height:1}.fx-stats small{display:block;color:#bcd5ff;font-size:10px}
.fx-livebadge{display:flex;align-items:center;gap:6px;background:#e5484d;border-radius:99px;padding:4px 11px;font-weight:800;font-size:10.5px}.fx-livebadge i{width:7px;height:7px;border-radius:50%;background:#fff;animation:fxBlink 1s steps(1) infinite}
.fx-offer{display:flex;align-items:center;gap:8px;margin-top:auto;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.3);border-radius:11px;padding:9px 11px;font-weight:600}.fx-offer u{margin-left:auto;text-decoration:none;background:#5ee0a0;color:#06341e;border-radius:99px;padding:2px 9px;font-weight:800}
.fx-row{display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:6px 8px;transition:all .45s}.fx-row.win{background:rgba(94,224,160,.2);border-color:#5ee0a0;box-shadow:0 0 18px -4px rgba(94,224,160,.6)}
.fx-th{flex:none;width:20px;height:26px;border-radius:5px}.fx-tt{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}.fx-sc{flex:none;width:52px;height:6px;border-radius:4px;background:rgba(255,255,255,.2);overflow:hidden}.fx-sc i{display:block;height:100%;background:#fff;border-radius:4px}.fx-row b{width:22px;text-align:right}.fx-row em{font-style:normal;color:#ffd666}
.fx-chip{align-self:flex-start;background:#fff;color:#17369b;font-weight:800;border-radius:99px;padding:6px 12px;margin-top:2px}
.fx-hook{display:flex;gap:7px;align-items:center;background:#fff;color:#101828;border-radius:10px;padding:7px 10px;font-weight:600;line-height:1.3}
.fx-plan{display:flex;align-items:center;justify-content:space-between;margin-top:auto;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.28);border-radius:10px;padding:7px 10px;font-weight:700}.fx-dots{display:flex;gap:3px}.fx-dots i{width:7px;height:7px;border-radius:2px;background:rgba(255,255,255,.28);transition:background .3s}.fx-dots i.on{background:#5ee0a0}
.fx-board{position:relative;flex:1;display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.fx-col{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:5px;transition:all .4s}.fx-col small{font-size:9px;text-transform:uppercase;letter-spacing:.08em;color:#bcd5ff;font-weight:700}.fx-col.won{background:rgba(94,224,160,.18);border-color:#5ee0a0}
.fx-card{position:absolute;width:calc(25% - 7px);background:#fff;color:#101828;border-radius:8px;padding:6px 7px;box-shadow:0 8px 18px -8px rgba(0,0,0,.55);transition:left .7s cubic-bezier(.65,0,.35,1),opacity .4s,background .4s}.fx-card b{display:block;font-size:11px}.fx-card small{font-size:9px;color:#5b6575}.fx-card.won{background:#5ee0a0;color:#06341e}.fx-card.won small{color:#06341e}
.fl-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media(prefers-reduced-motion:reduce){.fx-in{animation:none}.fx-pop,.fx-reel,.fx-card,.fx-row{transition:none}.fx-typing i,.fx-caret,.fx-live b,.fx-livebadge i{animation:none}}
`;
