import { useEffect, useRef, useState } from "react";
import { clamp, ease, useLoop } from "@/components/landing/landingMotion";

/* Sections for the Work with us pages. Everything here is either an existing claim from the Tier 5 page or labelled as an
   illustration. TODO(owner): add approved client results to PROOF when you have them; none are invented here. */

const CSS = `
.ws{--indigo:#17369b;--grad:linear-gradient(135deg,#0a1646 0,#17369b 55%,#2563d9 100%);font-family:Inter,system-ui,sans-serif;color:#101828}
.ws *{box-sizing:border-box}.ws-wrap{max-width:1100px;margin:0 auto;padding:0 20px}
.ws-eyebrow{display:inline-block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;font-weight:800;color:#2563d9;background:#eaf1ff;border-radius:99px;padding:6px 13px}
.ws h2{font-size:clamp(26px,4.4vw,42px);font-weight:800;letter-spacing:-.03em;line-height:1.1;margin:14px 0 10px}.ws .lead{font-size:16px;line-height:1.6;color:#5b6575;max-width:640px;margin:0 auto}
.ws-center{text-align:center;margin-bottom:34px}
.ws-rise{opacity:0;transform:translateY(24px);transition:opacity .7s ease var(--d,0ms),transform .8s cubic-bezier(.16,1,.3,1) var(--d,0ms)}.ws-rise.in{opacity:1;transform:none}
.ws-proof{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px}
.ws-stat{background:#fff;border:1px solid #e3eaf7;border-radius:18px;padding:20px 18px;text-align:center;transition:transform .3s,box-shadow .3s}.ws-stat:hover{transform:translateY(-4px);box-shadow:0 24px 44px -26px rgba(23,54,155,.5)}
.ws-stat b{display:block;font-size:clamp(30px,4vw,44px);font-weight:900;letter-spacing:-.03em;background:var(--grad);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}.ws-stat span{font-size:13px;color:#5b6575}
.ws-note{margin:14px auto 0;text-align:center;font-size:13px;color:#5b6575}
.ws-graph{background:var(--grad);border-radius:26px;padding:clamp(20px,4vw,38px);color:#fff;display:grid;gap:22px;position:relative;overflow:hidden;box-shadow:0 30px 70px -30px rgba(23,54,155,.8)}
.ws-graph:before{content:"";position:absolute;inset:0;background:radial-gradient(90% 70% at 100% 0,rgba(125,170,255,.45),transparent 60%);pointer-events:none}
@media(min-width:820px){.ws-graph{grid-template-columns:.8fr 1.4fr;align-items:center}}
.ws-graph .big{font-size:clamp(40px,7vw,64px);font-weight:900;letter-spacing:-.04em;line-height:1}.ws-graph .lbl{font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#bcd5ff;font-weight:700;margin-bottom:6px}.ws-graph small{display:block;margin-top:10px;font-size:12px;color:#bcd5ff;line-height:1.5}
.ws-graph svg{width:100%;height:auto;display:block;position:relative}
.ws-tpl{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px}
.ws-card{background:#fff;border:1px solid #e3eaf7;border-radius:20px;padding:16px;transition:transform .35s cubic-bezier(.16,1,.3,1),box-shadow .35s}.ws-card:hover{transform:translateY(-6px);box-shadow:0 28px 50px -26px rgba(23,54,155,.55)}
.ws-card h3{font-size:16px;font-weight:800;margin:14px 0 4px}.ws-card p{font-size:13.5px;color:#5b6575;line-height:1.5;margin:0}
.ws-prev{height:150px;border-radius:14px;background:var(--grad);position:relative;overflow:hidden;padding:12px;color:#fff;font-size:11px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)}
.ws-prev .w{background:#fff;color:#101828;border-radius:9px;padding:7px 9px;font-weight:700;margin-bottom:6px;line-height:1.3;transition:transform .35s}.ws-card:hover .ws-prev .w:nth-child(odd){transform:translateX(4px)}.ws-card:hover .ws-prev .w:nth-child(even){transform:translateX(-4px)}
.ws-prev .bar{height:7px;border-radius:4px;background:rgba(255,255,255,.4);margin:6px 0}.ws-prev .pill{display:inline-block;background:#5ee0a0;color:#06341e;border-radius:99px;padding:3px 10px;font-weight:800;margin-top:4px}
.ws-slides{display:flex;gap:7px;height:100%}.ws-slides i{flex:1;border-radius:9px;background:rgba(255,255,255,.92);display:flex;align-items:flex-end;padding:6px;color:#17369b;font-style:normal;font-weight:800;font-size:10px;transition:transform .35s}.ws-card:hover .ws-slides i:nth-child(1){transform:translateY(-6px) rotate(-3deg)}.ws-card:hover .ws-slides i:nth-child(3){transform:translateY(-6px) rotate(3deg)}
.ws-faq{max-width:780px;margin:0 auto;display:grid;gap:10px}
.ws-q{background:#fff;border:1px solid #e3eaf7;border-radius:16px;overflow:hidden;transition:border-color .25s,box-shadow .25s}.ws-q.open{border-color:#17369b;box-shadow:0 18px 36px -24px rgba(23,54,155,.6)}
.ws-q button{width:100%;display:flex;justify-content:space-between;align-items:center;gap:14px;text-align:left;background:none;border:none;padding:17px 18px;font-size:16px;font-weight:700;color:#101828;cursor:pointer;font-family:inherit}
.ws-q button:focus-visible{outline:3px solid #2563d9;outline-offset:-3px;border-radius:14px}
.ws-q .pm{flex:none;width:26px;height:26px;border-radius:50%;background:#eaf1ff;color:#17369b;display:grid;place-items:center;font-size:18px;line-height:1;transition:transform .35s,background .25s}.ws-q.open .pm{transform:rotate(45deg);background:var(--grad);color:#fff}
.ws-a{display:grid;grid-template-rows:0fr;transition:grid-template-rows .4s cubic-bezier(.16,1,.3,1)}.ws-q.open .ws-a{grid-template-rows:1fr}.ws-a>div{overflow:hidden}.ws-a p{margin:0;padding:0 18px 18px;font-size:14.5px;line-height:1.65;color:#5b6575}
@media(prefers-reduced-motion:reduce){.ws-rise{opacity:1;transform:none;transition:none}.ws-a,.ws-q .pm,.ws-card,.ws-stat{transition:none}}
`;

function useIn() {
  const ref = useRef<HTMLDivElement>(null); const [seen, setSeen] = useState(false);
  useEffect(() => { const el = ref.current; if (!el) return; const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.15 }); io.observe(el); return () => io.disconnect(); }, []);
  return { ref, cls: "ws-rise" + (seen ? " in" : "") };
}
const Head = ({ tag, title, lead }: { tag: string; title: React.ReactNode; lead?: string }) => <div className="ws-center"><span className="ws-eyebrow">{tag}</span><h2>{title}</h2>{lead && <p className="lead">{lead}</p>}</div>;
const Styles = () => <style>{CSS}</style>;

// Existing claims from the Tier 5 page (Brandverse stats). Real client results are shared on the strategy call.
const PROOF = [{ v: "10×", l: "Content output without hiring" }, { v: "80%", l: "Tasks automated by AI workers" }, { v: "90 days", l: "From discovery to live machine" }, { v: "100%", l: "Your brand, your platform" }];

export function WwuProof() {
  const { ref, cls } = useIn();
  return (
    <section className="ws" style={{ padding: "56px 0" }}><Styles />
      <div className="ws-wrap" ref={ref}>
        <div className="ws-proof">{PROOF.map((p, i) => <div key={p.l} className={"ws-stat " + cls} style={{ ["--d" as any]: `${i * 90}ms` }}><b>{p.v}</b><span>{p.l}</span></div>)}</div>
        <p className="ws-note">Real client results are shared on your strategy call, from creators in a niche close to yours.</p>
      </div>
    </section>
  );
}

/** Animated revenue line. Illustrative only: it shows the shape of a 90-day plan, not a promised or past result. */
export function WwuRevenue() {
  const C = 9000, { ref, t, reduce } = useLoop(C, 5200);
  const p = reduce ? 1 : ease((t - 300) / 4300);
  const pts = Array.from({ length: 13 }, (_, i) => [20 + i * 46, 160 - (Math.pow(i / 12, 1.7) * 120 + Math.sin(i * 1.3) * 4 * (i / 12))]);
  const n = Math.max(2, Math.round(2 + p * 11)), shown = pts.slice(0, n);
  const line = shown.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(0)},${q[1].toFixed(0)}`).join(" ");
  const last = shown[shown.length - 1];
  const amount = Math.round((1800 + p * 16200) / 100) * 100;
  const op = !reduce && t > C - 450 ? 0 : 1;
  return (
    <section className="ws" style={{ padding: "56px 0" }}><Styles />
      <div className="ws-wrap">
        <Head tag="The 90-day shape" title={<>Build the engine, then <span style={{ color: "#2563d9" }}>watch it compound</span></>} lead="Strategy, content and automation working together. Here is what a growth curve looks like when the system is in place." />
        <div className="ws-graph" ref={ref}>
          <div style={{ position: "relative", opacity: op, transition: "opacity .4s" }}>
            <div className="lbl">Monthly revenue (example)</div>
            <div className="big" aria-live="off">${amount.toLocaleString()}</div>
            <small>Illustration only. This shows the shape of a growth plan, not a client result or a promise of income.</small>
          </div>
          <svg viewBox="0 0 580 190" role="img" aria-label="Illustrative monthly revenue rising over twelve months" style={{ opacity: op, transition: "opacity .4s" }}>
            {[40, 80, 120, 160].map(y => <line key={y} x1="20" x2="560" y1={y} y2={y} stroke="rgba(255,255,255,.14)" />)}
            <path d={`${line} L${last[0]},170 L20,170 Z`} fill="url(#wsg)" opacity=".5" /><path d={line} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx={last[0]} cy={last[1]} r="6" fill="#5ee0a0" stroke="#fff" strokeWidth="2" />
            <defs><linearGradient id="wsg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".5" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient></defs>
            {["Month 1", "Month 6", "Month 12"].map((m, i) => <text key={m} x={[20, 290, 540][i]} y="186" fill="#bcd5ff" fontSize="11" textAnchor={["start", "middle", "end"][i] as any}>{m}</text>)}
          </svg>
        </div>
      </div>
    </section>
  );
}

const TEMPLATES = [
  { t: "Carousel series", d: "A 7-slide carousel format built around one idea your audience saves.", v: <div className="ws-slides">{["Hook", "Problem", "Fix"].map(x => <i key={x}>{x}</i>)}</div> },
  { t: "Reel script", d: "Hook, proof, one idea, one call to action. Written in your voice.", v: <div><div className="w">"Stop doing this with your hooks…"</div><div className="bar" style={{ width: "80%" }} /><div className="bar" style={{ width: "55%" }} /><span className="pill">CTA: comment GUIDE</span></div> },
  { t: "Lead-magnet page", d: "A page, a form and a follow-up that capture leads from your content.", v: <div><div className="w">Free 5-day challenge</div><div className="bar" /><div className="w" style={{ background: "#2563d9", color: "#fff", width: "60%" }}>Join free</div></div> },
  { t: "Webinar page", d: "Registration page, live room and an offer, all in one flow.", v: <div><div className="w">Live training · Thursday</div><div className="bar" style={{ width: "70%" }} /><span className="pill">Save my seat</span></div> },
];
export function WwuTemplates() {
  const { ref, cls } = useIn();
  return (
    <section className="ws" style={{ padding: "56px 0", background: "#f7faff" }}><Styles />
      <div className="ws-wrap" ref={ref}>
        <Head tag="Ready to build" title="Templates we set up with you" lead="Proven content and page formats, adapted to your niche and voice. These are examples of the formats, not client work." />
        <div className="ws-tpl">{TEMPLATES.map((x, i) => <div key={x.t} className={"ws-card " + cls} style={{ ["--d" as any]: `${i * 100}ms` }}><div className="ws-prev" aria-hidden="true">{x.v}</div><h3>{x.t}</h3><p>{x.d}</p></div>)}</div>
      </div>
    </section>
  );
}

const FAQS = [
  ["Who is Tier 5 for?", "Creators, influencers, consultants and info-product sellers who already have some audience or clear direction and want a real growth system, not another course."],
  ["What happens after I apply?", "Your answers go straight to our team. We read them, then reach out on the email and phone number you gave. You can also pick a time on our booking page right after you submit."],
  ["How much does it cost?", "Tier 5 is not a self-serve plan. Scope and upfront price are agreed with you on a call, before anything starts. There is no surprise billing."],
  ["What happens on the strategy call?", "30 minutes, 1-on-1 with the team. We look at your content, audience and offer, then sketch a 90-day plan. You leave with a roadmap either way."],
  ["How is this different from the Pro plan?", "Pro gives you the Oravini platform to execute yourself. Tier 5 gives you the team: strategy, weekly calls, done-with-you content and direct access."],
  ["Is there a contract?", "Tier 5 engagements are built for real results, not month-to-month churn. We walk through the agreement length transparently on the call."],
  ["How quickly can I start?", "If we are a fit, onboarding starts within a week of the strategy call. Your 90-day plan begins in week 1."],
];
export function WwuFaq() {
  const [open, setOpen] = useState<number | null>(0); const { ref, cls } = useIn();
  return (
    <section className="ws" style={{ padding: "56px 0" }}><Styles />
      <div className="ws-wrap" ref={ref}>
        <Head tag="Questions" title="Before you apply" />
        <div className={"ws-faq " + cls}>
          {FAQS.map(([q, a], i) => (
            <div key={q} className={"ws-q" + (open === i ? " open" : "")}>
              <button type="button" aria-expanded={open === i} aria-controls={`wsa-${i}`} id={`wsq-${i}`} onClick={() => setOpen(open === i ? null : i)}>{q}<span className="pm" aria-hidden="true">+</span></button>
              <div className="ws-a" id={`wsa-${i}`} role="region" aria-labelledby={`wsq-${i}`}><div><p>{a}</p></div></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
void clamp;
