import { useEffect, useRef, useState } from "react";
import { Scissors } from "lucide-react";

/* Twelve CSS-only micro-previews for the toolkit grid. The base styles ARE the finished frame; keyframes (only while the
   card is on screen, class .run) animate into it and loop. prefers-reduced-motion switches every animation off. */

const d = (s: number) => ({ ["--dl" as any]: `${s}s` });
const bars = [34, 52, 44, 70, 88];
const wave = Array.from({ length: 26 }, (_, i) => 28 + Math.round(Math.abs(Math.sin(i * 1.7)) * 60));

export const PREVIEWS: Record<string, () => JSX.Element> = {
  "DM Automation": () => <div className="tp-dm"><div className="in tp-pop" style={d(0.2)}>GUIDE 🙋</div><div className="out tp-pop" style={d(1.5)}>Here's your guide 👉</div><span className="lv"><i />live</span></div>,
  "Webinars": () => <div className="tp-web"><span className="lv"><i />LIVE</span><b className="cnt" /><small>watching now</small><div className="offer tp-rise" style={d(2)}>Offer pinned</div></div>,
  "Content Ideas": () => <div className="tp-idea">{["3 meals in 10 minutes", "Stop doing crunches", "The 5-minute routine"].map((h, i) => <div key={h} className="tp-rise" style={d(0.2 + i * 0.8)}>✨ {h}</div>)}</div>,
  "Content Scheduler": () => <div className="tp-cal">{Array.from({ length: 14 }).map((_, i) => <i key={i} className={[1, 3, 4, 8, 10, 12].includes(i) ? "f tp-fill" : ""} style={d(0.2 + [1, 3, 4, 8, 10, 12].indexOf(i) * 0.4)} />)}</div>,
  "Video Hosting": () => <div className="tp-vid"><span className="pl">▶</span><div className="trk"><i className="prog" /></div><div className="offer tp-pop" style={d(3.2)}>Offer</div></div>,
  "Tracking": () => <div className="tp-trk">{bars.map((h, i) => <i key={i} className="tp-gy" style={{ ...d(0.15 + i * 0.22), height: `${h}%` }} />)}<b className="tp-pop" style={d(1.6)}>+12%</b></div>,
  "Competitor Study": () => (
    <svg className="tp-rad" viewBox="0 0 100 80" role="img" aria-hidden="true">
      {[34, 24, 14].map(r => <polygon key={r} points={pent(50, 42, r)} fill="none" stroke="rgba(255,255,255,.25)" />)}
      <polygon className="tp-sc a" points={pent(50, 42, 31, [1, .6, .9, .5, .8])} style={d(0.2)} />
      <polygon className="tp-sc b" points={pent(50, 42, 31, [.6, .9, .55, .85, .5])} style={d(0.9)} />
      <line className="sweep" x1="50" y1="42" x2="50" y2="8" />
    </svg>
  ),
  "Content Coach": () => <div className="tp-coach"><span className="dots"><i /><i /><i /></span><div className="ans tp-rise" style={d(1.5)}><u /><u className="s" /></div></div>,
  "Pages and Funnels": () => <div className="tp-fun"><i className="tp-rise" style={d(0.2)} /><i className="tp-rise s" style={d(0.8)} /><b className="tp-rise" style={d(1.4)}>Join free</b></div>,
  "Design Studio": () => <div className="tp-des"><span className="c tp-pop" style={d(0.2)} /><span className="r tp-pop" style={d(0.8)} /><span className="t tp-rise" style={d(1.4)} /><span className="pal">{["#17369b", "#2563d9", "#7aa7ff", "#fff"].map((c, i) => <i key={c} className="tp-pop" style={{ ...d(1.8 + i * 0.25), background: c }} />)}</span></div>,
  "Clip Finder": () => <div className="tp-clip"><div className="wv">{wave.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div><i className="seg tp-gx" style={d(2.2)} /><span className="sc"><Scissors size={14} /></span></div>,
  "Video Editor": () => <div className="tp-ed"><div className="tk"><i style={{ width: "34%" }} /><i className="trim" style={{ width: "46%" }} /></div><div className="tk"><i style={{ width: "58%", background: "#7aa7ff" }} /></div><span className="ph" /></div>,
};

function pent(cx: number, cy: number, r: number, v: number[] = [1, 1, 1, 1, 1]) {
  return v.map((k, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; return `${(cx + Math.cos(a) * r * k).toFixed(1)},${(cy + Math.sin(a) * r * k).toFixed(1)}`; }).join(" ");
}

/** Marks a card as running while it is on screen (CSS animations are gated on .run) and reveals it with a stagger. */
export function useToolInView(i: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(false), [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { setRun(e.isIntersecting); if (e.isIntersecting) setSeen(true); }, { threshold: 0.3 });
    io.observe(el); return () => io.disconnect();
  }, []);
  return { ref, run, seen, delay: `${(i % 4) * 90}ms` };
}

export const TOOL_PREVIEW_CSS = `
@property --n{syntax:"<integer>";initial-value:0;inherits:false}
.oravini-landing .tool{position:relative;opacity:0;transform:translateY(22px);transition:opacity .6s ease var(--rd,0ms),transform .7s cubic-bezier(.16,1,.3,1) var(--rd,0ms),box-shadow .35s,border-color .2s}
.oravini-landing .tool.seen{opacity:1;transform:none}
.oravini-landing .tool.seen:hover{transform:translateY(-6px);border-color:rgba(23,54,155,.5);box-shadow:0 28px 50px -24px rgba(23,54,155,.55),0 0 0 1px rgba(23,54,155,.08);transition-delay:0ms}
.oravini-landing .tool .ti{background:linear-gradient(135deg,#0a1646,#2563d9);color:#fff;box-shadow:0 10px 20px -10px rgba(23,54,155,.8);transition:transform .35s cubic-bezier(.34,1.56,.64,1)}
.oravini-landing .tool.run .ti svg{animation:tpIcon 4.5s ease-in-out infinite}
.oravini-landing .tool:hover .ti{transform:rotate(-8deg) scale(1.1)}
.oravini-landing .tool .tp{position:relative;height:92px;border-radius:13px;margin-bottom:16px;overflow:hidden;color:#fff;font-size:11px;background:radial-gradient(110% 90% at 100% 0,rgba(125,170,255,.4),transparent 55%),linear-gradient(135deg,#0a1646,#17369b 65%,#2563d9);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
.oravini-landing .tool .tp{white-space:nowrap}
:where(.oravini-landing .tool .tp)>div{position:absolute;inset:0}
.oravini-landing .tool .hd{display:flex;align-items:center;gap:11px;margin-bottom:8px}
.oravini-landing .tool .hd .ti{margin:0;width:36px;height:36px;flex:none}
.oravini-landing .tool .hd h3{margin:0}
.tp-pop,.tp-rise,.tp-fill,.tp-gy,.tp-gx,.tp-sc{will-change:transform,opacity}
.run .tp-pop{animation:tpPop 6s var(--dl,0s) infinite both}.run .tp-rise{animation:tpRise 6s var(--dl,0s) infinite both}
.run .tp-fill{animation:tpFill 6s var(--dl,0s) infinite both}.run .tp-gy{animation:tpGy 6s var(--dl,0s) infinite both}.run .tp-gx{animation:tpGx 6s var(--dl,0s) infinite both}.run .tp-sc{animation:tpSc 6s var(--dl,0s) infinite both}
@keyframes tpPop{0%{opacity:0;transform:scale(.6) translateY(6px)}9%{opacity:1;transform:none}88%{opacity:1;transform:none}96%,100%{opacity:0;transform:scale(.95)}}
@keyframes tpRise{0%{opacity:0;transform:translateY(12px)}9%{opacity:1;transform:none}88%{opacity:1}96%,100%{opacity:0}}
@keyframes tpFill{0%{opacity:.2}9%{opacity:1}88%{opacity:1}96%,100%{opacity:.2}}
@keyframes tpGy{0%{transform:scaleY(.05)}14%{transform:scaleY(1)}88%{transform:scaleY(1);opacity:1}96%,100%{transform:scaleY(1);opacity:0}}
@keyframes tpGx{0%{transform:scaleX(0)}14%{transform:scaleX(1)}88%{transform:scaleX(1);opacity:1}96%,100%{transform:scaleX(1);opacity:0}}
@keyframes tpSc{0%{transform:scale(.4);opacity:0}16%{transform:scale(1);opacity:1}88%{transform:scale(1);opacity:1}96%,100%{opacity:0}}
@keyframes tpIcon{0%,86%,100%{transform:none}92%{transform:rotate(-12deg) scale(1.15)}}
@keyframes tpLoop{0%{left:0}100%{left:calc(100% - 16px)}}
@keyframes tpPh{0%{left:6%}100%{left:94%}}
@keyframes tpProg{0%{transform:scaleX(0)}90%,100%{transform:scaleX(1)}}
@keyframes tpCount{0%{--n:0}40%,88%{--n:1284}96%,100%{--n:0}}
@keyframes tpSpin{to{transform:rotate(360deg)}}
@keyframes tpBlink{50%{opacity:.25}}
@keyframes tpDot{40%{transform:translateY(-3px);opacity:1}0%,80%,100%{opacity:.35}}
@keyframes tpTrim{0%,25%{width:46%}50%,88%{width:30%}100%{width:46%}}
.tp-dm .in,.tp-dm .out{position:absolute;padding:6px 10px;border-radius:12px;font-weight:600}
.tp-dm .in{left:12px;top:12px;background:rgba(255,255,255,.95);color:#101828;border-bottom-left-radius:3px}.tp-dm .out{right:12px;top:44px;background:#5ee0a0;color:#06341e;border-bottom-right-radius:3px}
.tp-dm .lv,.tp-web .lv{position:absolute;right:10px;top:8px;display:flex;gap:5px;align-items:center;font-weight:800;font-size:9.5px;text-transform:uppercase}.tp-dm .lv{top:auto;bottom:8px;left:12px;right:auto}
.tp-dm .lv i,.tp-web .lv i{width:7px;height:7px;border-radius:50%;background:#5ee0a0}.tp-web .lv i{background:#ff6b6b}.run .tp-dm .lv i,.run .tp-web .lv i{animation:tpBlink 1.2s steps(1) infinite}
.tp-web .cnt{position:absolute;left:14px;top:14px;font-size:28px;letter-spacing:-.03em;line-height:1;counter-reset:n var(--n,1284);--n:1284}.tp-web .cnt:after{content:counter(n)}
.run .tp-web .cnt{animation:tpCount 6s infinite both}.tp-web small{position:absolute;left:14px;top:46px;color:#bcd5ff}.tp-web .offer{position:absolute;left:14px;bottom:9px;background:#fff;color:#17369b;border-radius:99px;padding:3px 10px;font-weight:800}
.tp-idea{position:absolute;inset:8px 12px;display:flex;flex-direction:column;gap:5px}.tp-idea div{background:#fff;color:#101828;border-radius:8px;padding:3px 9px;font-weight:600;font-size:10.5px}
.tp-cal{position:absolute;inset:12px;display:grid;grid-template-columns:repeat(7,1fr);gap:5px}.tp-cal i{border-radius:5px;background:rgba(255,255,255,.14)}.tp-cal i.f{background:#7aa7ff}
.tp-vid .pl{position:absolute;left:12px;top:12px;width:30px;height:30px;border-radius:50%;background:#fff;color:#17369b;display:grid;place-items:center;font-size:11px}
.tp-vid .trk{position:absolute;left:12px;right:12px;bottom:14px;height:6px;border-radius:4px;background:rgba(255,255,255,.2);overflow:hidden}.tp-vid .prog{display:block;height:100%;background:#fff;transform-origin:left}.run .tp-vid .prog{animation:tpProg 6s linear infinite}
.tp-vid .offer{position:absolute;right:12px;top:14px;background:#5ee0a0;color:#06341e;border-radius:99px;padding:3px 10px;font-weight:800}
.tp-trk{position:absolute;inset:12px 14px 10px;display:flex;align-items:flex-end;gap:9px}.tp-trk i{flex:1;border-radius:5px 5px 2px 2px;background:linear-gradient(180deg,#fff,#7aa7ff);transform-origin:bottom}.tp-trk b{position:absolute;right:0;top:-2px;background:#5ee0a0;color:#06341e;border-radius:99px;padding:2px 8px;font-size:10px}
.tp-rad{position:absolute;inset:0;width:100%;height:100%}.tp-rad .sc{transform-box:fill-box;transform-origin:center}.tp-rad .a{fill:rgba(255,255,255,.35);stroke:#fff}.tp-rad .b{fill:rgba(94,224,160,.25);stroke:#5ee0a0}
.tp-rad .sweep{stroke:rgba(255,255,255,.7);stroke-width:1.2;transform-origin:50px 42px}.run .tp-rad .sweep{animation:tpSpin 6s linear infinite}
.tp-coach .dots{position:absolute;left:14px;top:14px;display:flex;gap:4px;background:rgba(255,255,255,.18);border-radius:10px;padding:7px 9px}.tp-coach .dots i{width:6px;height:6px;border-radius:50%;background:#fff;opacity:.5}.run .tp-coach .dots i{animation:tpDot 1s infinite}.tp-coach .dots i:nth-child(2){animation-delay:.15s}.tp-coach .dots i:nth-child(3){animation-delay:.3s}
.tp-coach .ans{position:absolute;right:12px;left:48px;bottom:10px;background:#fff;border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:5px}.tp-coach .ans u{display:block;height:6px;border-radius:3px;background:#d8e3f7}.tp-coach .ans u.s{width:60%}
.tp-fun{position:absolute;inset:12px 14px;display:flex;flex-direction:column;gap:7px;background:#fff;border-radius:9px;padding:9px}.tp-fun i{height:8px;border-radius:4px;background:#d8e3f7}.tp-fun i.s{width:58%}.tp-fun b{align-self:flex-start;background:linear-gradient(135deg,#17369b,#2563d9);color:#fff;border-radius:7px;padding:3px 10px}
.tp-des .c{position:absolute;left:16px;top:14px;width:34px;height:34px;border-radius:50%;background:#7aa7ff}.tp-des .r{position:absolute;left:46px;top:30px;width:40px;height:30px;border-radius:7px;background:#fff;transform:rotate(-8deg)}.tp-des .t{position:absolute;left:16px;bottom:12px;width:90px;height:8px;border-radius:4px;background:rgba(255,255,255,.7)}
.tp-des .pal{position:absolute;right:12px;top:12px;display:flex;flex-direction:column;gap:6px}.tp-des .pal i{width:14px;height:14px;border-radius:50%;box-shadow:0 0 0 2px rgba(255,255,255,.5)}
.tp-clip .wv{position:absolute;left:12px;right:12px;top:18px;height:40px;display:flex;align-items:center;gap:2px}.tp-clip .wv i{flex:1;border-radius:2px;background:rgba(255,255,255,.55)}
.tp-clip .seg{position:absolute;left:42%;width:30%;top:12px;height:52px;border-radius:7px;border:2px solid #5ee0a0;background:rgba(94,224,160,.2);transform-origin:left}
.tp-clip .sc{position:absolute;left:12px;right:12px;bottom:10px;height:16px}.tp-clip .sc svg{position:absolute;left:calc(42% - 6px);color:#fff}.run .tp-clip .sc svg{animation:tpLoop 6s ease-in-out infinite alternate}
.tp-ed .tk{position:absolute;left:12px;right:12px;height:20px;display:flex;gap:4px}.tp-ed .tk:nth-child(1){top:14px}.tp-ed .tk:nth-child(2){top:42px}.tp-ed .tk i{display:block;height:100%;border-radius:5px;background:#fff}.run .tp-ed .trim{animation:tpTrim 6s ease-in-out infinite}
.tp-ed .ph{position:absolute;top:8px;bottom:8px;left:50%;width:2px;background:#ff6b6b}.run .tp-ed .ph{animation:tpPh 6s linear infinite}
@media(prefers-reduced-motion:reduce){.oravini-landing .tool{opacity:1;transform:none;transition:none}.oravini-landing .tool.run .ti svg,.run [class^="tp-"],.run [class*=" tp-"],.run .tp-dm .lv i,.run .tp-web .lv i,.run .tp-web .cnt,.run .tp-coach .dots i,.run .tp-rad .sweep,.run .tp-clip .sc svg,.run .tp-vid .prog,.run .tp-ed .trim,.run .tp-ed .ph{animation:none!important}}
`;
