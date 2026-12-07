import { clamp, typed, useLoop } from "./landingMotion";

const FEED = [
  { bg: undefined, t: "Alex M. just hit 50K using AI Ideas", s: "2h ago · Community" },
  { bg: "linear-gradient(135deg,#88c0fd,#2566d6)", t: "Sarah K.'s webinar crossed 1,000 signups", s: "5h ago · Wins" },
  { bg: "linear-gradient(135deg,#dbe8fb,#88c0fd)", t: "Weekly content review starts in 1h", s: "Pinned · Announcements" },
];
const Q = "Should I post this hook at 6pm or 9pm?";
const A = "9pm, your audience peaks after 8:30. Check your Growth Tracker heatmap.";
const CYCLE = 10500;

const Dots = ({ on }: { on: boolean }) => <span className={"cm-dots" + (on ? " on" : "")} aria-hidden="true"><i /><i /><i /></span>;

function Feed() {
  const { ref, t, reduce } = useLoop(CYCLE, 6000);
  return (
    <div ref={ref} className="pulse">
      {FEED.map((f, i) => {
        const at = 500 + i * 900, on = t >= at && t < CYCLE - 500;
        return (
          <div key={i} className={"mock cm-feed" + (on ? " on" : "")} style={reduce ? { opacity: 1, transform: "none", transition: "none" } : undefined}>
            <span className="avatar" style={f.bg ? { background: f.bg } : undefined}></span>
            <div>{f.t}<small>{f.s}</small></div>
          </div>
        );
      })}
    </div>
  );
}

function Chat() {
  const { ref, t, reduce } = useLoop(CYCLE, 7400);
  const [q, qRest] = typed(Q, t, 1100, 45), [a, aRest] = typed(A, t, 3900, 38);
  const out = t > CYCLE - 500;
  const bub = (show: boolean): React.CSSProperties => ({ opacity: show && !out ? 1 : 0, transform: show && !out ? "none" : "translateY(6px)", transition: reduce ? "none" : "opacity .35s ease, transform .35s ease" });
  return (
    <div ref={ref} className="mock support-chat">
      <div className="q" style={bub(t >= 300)}>{t < 1100 ? <Dots on={t >= 300} /> : <><span>{q}</span><span style={{ visibility: "hidden" }}>{qRest}</span></>}</div>
      <div className="ans" style={bub(t >= 3000)}>
        <span className="who">Oravini team</span>
        {t < 3900 ? <Dots on={t >= 3000} /> : <><span>{a}</span><span style={{ visibility: "hidden" }}>{aRest}</span></>}
      </div>
    </div>
  );
}

/** The "Members only" two-card section: staggered rise on scroll-in, feed items sliding in, chat typing in sequence. */
export function CommunityDuo() {
  const { ref, t, reduce } = useLoop(1e9, 1e9, 0.2); // scroll-in trigger only (t starts running when visible)
  const seen = reduce || t > 0;
  const rise = (i: number): React.CSSProperties => reduce ? {} : { opacity: seen ? 1 : 0, transform: seen ? "none" : "translateY(28px)", transition: `opacity .7s ease ${i * 140}ms, transform .7s cubic-bezier(.16,1,.3,1) ${i * 140}ms` };
  return (
    <div className="duo cm-duo" ref={ref}>
      <style>{`
.oravini-landing .cm-duo{align-items:stretch}
.oravini-landing .cm-rise{display:flex;flex-direction:column;min-width:0}
.oravini-landing .cm-rise>.tile{flex:1;margin:0;transition:transform .35s cubic-bezier(.16,1,.3,1),box-shadow .35s ease}
.oravini-landing .cm-feed{opacity:0;transform:translateX(-26px);transition:opacity .5s ease,transform .55s cubic-bezier(.16,1,.3,1)}
.oravini-landing .cm-feed.on{opacity:1;transform:none}
.oravini-landing .cm-dots{display:inline-flex;gap:4px;align-items:center;height:14px;opacity:0;transition:opacity .2s}
.oravini-landing .cm-dots.on{opacity:1}
.oravini-landing .cm-dots i{width:6px;height:6px;border-radius:50%;background:#7a8aa6;animation:cmDot 1s infinite ease-in-out}
.oravini-landing .cm-dots i:nth-child(2){animation-delay:.15s}.oravini-landing .cm-dots i:nth-child(3){animation-delay:.3s}
@keyframes cmDot{0%,80%,100%{opacity:.3;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}
@media (prefers-reduced-motion:reduce){.oravini-landing .cm-dots i{animation:none}.oravini-landing .cm-rise>.tile{transition:none}}
      `}</style>
      <div className="cm-rise" style={rise(0)}>
        <div className="tile">
          <div className="tile-stage"><Feed /></div>
          <div className="tile-cap">A community that actually builds</div>
          <div className="tile-sub">Share wins, get feedback, and grow alongside creators doing the work.</div>
        </div>
      </div>
      <div className="cm-rise" style={rise(1)}>
        <div className="tile">
          <div className="tile-stage"><Chat /></div>
          <div className="tile-cap">A direct line to the team</div>
          <div className="tile-sub">Real people answering strategy questions inside the platform. Not a ticket system.</div>
        </div>
      </div>
    </div>
  );
}
void clamp;
