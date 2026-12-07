import { useEffect, useRef, useState } from "react";
import PhoneInput from "@/components/PhoneInput";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";

/* Application form for Tier 5 / Work with us. Multi-step UI, same request as before:
   POST /api/work-with-us { name, email, phone, goal, stage, revenue, budget, timeline, tried, links, source }
   -> table work_with_us_applications, CRM sync, and a team alert email (see server/workWithUs). */

const CALENDLY = "https://calendly.com/aryan07surana/30min";
const STAGES = ["Just starting", "Posting, little traction", "Growing steadily", "Already earning from my audience"];
const REVENUE = ["Nothing yet", "Under $500/mo", "$500-$2,000/mo", "$2,000-$10,000/mo", "$10,000+/mo"];
const BUDGET = ["Not sure yet", "Under $1,000", "$1,000-$3,000", "$3,000-$10,000", "$10,000+"];
const TIMELINE = ["As soon as possible", "Within a month", "In 1-3 months", "Just exploring"];
const SOURCES = ["audit_teaser", "audit_report", "onboarding", "select_plan", "dashboard", "pricing"];
const STEPS = [{ t: "About you", s: "So we know who to reach out to." }, { t: "Your goal", s: "What should the next 90 days look like?" }, { t: "Where you are", s: "Helps us scope it properly. Nothing here is a commitment." }, { t: "Timing", s: "Last step. Then we pick a time to talk." }];
type F = { name?: string; email?: string; phone?: string; goal: string; stage: string; revenue: string; budget: string; timeline: string; tried: string; links: string };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const CSS = `
.wf{--indigo:#17369b;--grad:linear-gradient(135deg,#0a1646 0,#17369b 55%,#2563d9 100%);color:#101828;font-family:Inter,system-ui,sans-serif;color-scheme:light}
.wf *{box-sizing:border-box}
.wf-head{margin-bottom:22px}.wf-eyebrow{font-size:11px;letter-spacing:.12em;text-transform:uppercase;font-weight:800;color:#2563d9}
.wf-bar{height:8px;border-radius:8px;background:#e8eef9;overflow:hidden;margin:12px 0 6px}.wf-bar i{display:block;height:100%;border-radius:8px;background:var(--grad);transition:width .55s cubic-bezier(.16,1,.3,1)}
.wf-step{font-size:12px;color:#5b6575;font-weight:600}
.wf h3.wf-t{font-size:clamp(22px,4vw,28px);font-weight:800;letter-spacing:-.02em;margin:14px 0 4px}.wf p.wf-s{font-size:14px;color:#5b6575;margin:0 0 20px;line-height:1.5}
.wf-pane{animation:wfIn .45s cubic-bezier(.16,1,.3,1) both}.wf-pane.back{animation-name:wfInB}
@keyframes wfIn{from{opacity:0;transform:translateX(26px)}}@keyframes wfInB{from{opacity:0;transform:translateX(-26px)}}
.wf-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}@media(min-width:640px){.wf-grid.two{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
.wf label,.wf .wf-l{display:block;font-size:13px;font-weight:700;margin-bottom:7px;color:#101828}.wf .opt{font-weight:500;color:#8a94a3}
.wf-in{box-sizing:border-box;min-width:0;max-width:100%;width:100%;border:1.5px solid #d6dff0;border-radius:12px;background:#fff;padding:13px 14px;font-size:15px;color:#101828;outline:none;transition:border-color .2s,box-shadow .2s;font-family:inherit}
.wf-in:focus{border-color:#2563d9;box-shadow:0 0 0 4px rgba(37,99,217,.14)}.wf-in.bad{border-color:#e5484d;box-shadow:0 0 0 4px rgba(229,72,77,.1)}
.wf-err{font-size:12.5px;color:#d12a30;margin:6px 0 0;font-weight:600;animation:wfIn .3s both}
.wf-chips{display:flex;flex-wrap:wrap;gap:9px}
.wf-chip{border:1.5px solid #d6dff0;background:#fff;color:#101828;border-radius:99px;padding:10px 15px;font-size:14px;font-weight:600;cursor:pointer;transition:all .2s;font-family:inherit}
.wf-chip:hover{border-color:#2563d9;transform:translateY(-1px)}.wf-chip[aria-pressed=true]{background:var(--grad);border-color:transparent;color:#fff;box-shadow:0 10px 22px -10px rgba(23,54,155,.8)}
.wf-chip:focus-visible,.wf-btn:focus-visible{outline:3px solid #2563d9;outline-offset:2px}
.wf-nav{display:flex;gap:12px;margin-top:26px}
@media(max-width:639px){.wf-navslot{min-height:80px}.wf-navslot.pin .wf-nav{position:fixed;left:0;right:0;bottom:0;z-index:50;margin:0;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px));background:#fff;box-shadow:0 -1px 0 #e3eaf7}}
.wf-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:13px;padding:14px 22px;font-size:15px;font-weight:800;cursor:pointer;border:none;font-family:inherit;transition:transform .2s,box-shadow .2s,filter .2s}
.wf-btn.pri{flex:1;background:var(--grad);color:#fff;box-shadow:0 14px 30px -12px rgba(23,54,155,.8)}.wf-btn.pri:hover:not(:disabled){filter:brightness(1.1);transform:translateY(-2px)}.wf-btn:disabled{opacity:.65;cursor:wait}
.wf-btn.sec{background:#fff;color:#17369b;border:1.5px solid #d6dff0}.wf-btn.sec:hover{border-color:#17369b}
.wf-fine{font-size:12px;color:#8a94a3;margin-top:14px}
.wf-done{text-align:center;padding:10px 0}.wf-done svg{display:block;margin:0 auto;color:#16a34a;animation:wfPop .6s cubic-bezier(.34,1.56,.64,1) both}@keyframes wfPop{from{transform:scale(0);opacity:0}}
.wf-done h3{font-size:26px;font-weight:800;margin:14px 0 8px}.wf-done p{color:#5b6575;font-size:15px;line-height:1.6;margin:0 auto 18px;max-width:440px}
.wf-next{display:grid;gap:10px;text-align:left;max-width:440px;margin:0 auto 22px}.wf-next div{display:flex;gap:12px;align-items:flex-start;background:#f4f7fd;border:1px solid #e3eaf7;border-radius:12px;padding:11px 13px;font-size:14px}.wf-next b{flex:none;width:24px;height:24px;border-radius:50%;background:var(--grad);color:#fff;display:grid;place-items:center;font-size:12px}
@media(prefers-reduced-motion:reduce){.wf-pane,.wf-err,.wf-done svg{animation:none}.wf-bar i,.wf-chip,.wf-btn{transition:none}}
`;

function Chips({ value, setValue, options, testid }: { value: string; setValue: (v: string) => void; options: string[]; testid: string }) {
  return (
    <div className="wf-chips" role="group" data-testid={testid}>
      {options.map(o => <button type="button" key={o} className="wf-chip" aria-pressed={value === o} onClick={() => setValue(value === o ? "" : o)}>{o}</button>)}
    </div>
  );
}

export default function WorkWithUsForm({ embedded = false }: { embedded?: boolean }) {
  const src = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "").get("src") || "";
  const source = SOURCES.includes(src) ? src : "direct";
  const { data: me } = useQuery<any>({ queryKey: ["/api/auth/me"], retry: false, staleTime: 60_000 });
  const [f, setF] = useState<F>({ goal: "", stage: "", revenue: "", budget: "", timeline: "", tried: "", links: "" });
  const [step, setStep] = useState(0), [back, setBack] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [secs, setSecs] = useState(5), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  // Mobile: while the Continue/Back row sits below the fold, show it pinned to the bottom of the screen (layout only).
  const navSlot = useRef<HTMLDivElement>(null);
  const [pin, setPin] = useState(false);
  useEffect(() => {
    const el = navSlot.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setPin(!e.isIntersecting && e.boundingClientRect.top > 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [done, step]);
  const val = (k: "name" | "email" | "phone") => f[k] ?? me?.[k] ?? "";
  const set = (k: keyof F) => (e: any) => setF({ ...f, [k]: e.target.value });
  const T = embedded ? "h3" : "h2";

  // Inline validation mirrors the server rules (name 2+, valid email, valid phone with country code, goal 10+ characters).
  const problems: Record<string, string> = {};
  if (val("name").trim().length < 2) problems.name = "Please enter your name.";
  if (!EMAIL.test(val("email").trim())) problems.email = "Enter a valid email, like you@example.com.";
  if (!val("phone")) problems.phone = "Enter a valid phone number. Pick your country code first.";
  if (f.goal.trim().length < 10) problems.goal = "Tell us in a sentence or two what you want to achieve (10+ characters).";
  const stepFields = [["name", "email", "phone"], ["goal"], [], []][step];
  const show = (k: string) => touched[k] && problems[k];

  const bookUrl = `${CALENDLY}?${new URLSearchParams({ name: val("name"), email: val("email") }).toString()}`;
  useEffect(() => {
    if (!done) return;
    if (secs <= 0) { window.location.assign(bookUrl); return; }
    const t = setTimeout(() => setSecs(secs - 1), 1000);
    return () => clearTimeout(t);
  }, [done, secs]);

  const go = (to: number) => { setBack(to < step); setStep(to); setErr(""); top.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  const next = () => {
    const bad = stepFields.filter(k => problems[k]);
    if (bad.length) { setTouched(t => ({ ...t, ...Object.fromEntries(stepFields.map(k => [k, true])) })); return; }
    go(step + 1);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (step < STEPS.length - 1) return next();
    const first = ["name", "email", "phone", "goal"].find(k => problems[k]);
    if (first) { setTouched({ name: true, email: true, phone: true, goal: true }); go(first === "goal" ? 1 : 0); return; }
    setErr(""); setBusy(true);
    try {
      const body = { ...f, name: val("name"), email: val("email"), phone: val("phone"), source };
      const r = await fetch("/api/work-with-us", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || "Something went wrong. Please try again.");
      setDone(true); top.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const pct = done ? 100 : ((step + 1) / STEPS.length) * 100;
  return (
    <div className="wf" data-testid="wwu-section" ref={top}>
      <style>{CSS}</style>
      {done ? (
        <div className="wf-done" data-testid="wwu-done" role="status">
          <CheckCircle2 size={56} />
          <h3>Application received</h3>
          <p>Thank you{val("name") ? `, ${val("name").split(" ")[0]}` : ""}. Our team will read it and reach out on the email and phone number you gave.</p>
          <div className="wf-next">
            <div><b>1</b><span>We review your answers.</span></div>
            <div><b>2</b><span>We talk on a call. Scope and upfront price are agreed with you there, before anything starts.</span></div>
            <div><b>3</b><span>If we are a fit, we build your plan together.</span></div>
          </div>
          <p style={{ fontSize: 13 }}>Taking you to our booking page to pick a time{secs > 0 ? ` in ${secs}...` : "..."}</p>
          <a href={bookUrl} data-testid="wwu-book" className="wf-btn pri" style={{ textDecoration: "none", display: "inline-flex", maxWidth: 280 }}>Pick a time now</a>
        </div>
      ) : (
        <form onSubmit={submit} noValidate data-testid="wwu-form">
          <div className="wf-head">
            <div className="wf-eyebrow">Work with us · Tier 5</div>
            <div className="wf-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Application progress"><i style={{ width: `${pct}%` }} /></div>
            <div className="wf-step">Step {step + 1} of {STEPS.length}</div>
          </div>
          <div key={step} className={"wf-pane" + (back ? " back" : "")}>
            <T className="wf-t">{STEPS[step].t}</T>
            <p className="wf-s">{STEPS[step].s}</p>
            {step === 0 && (
              <div className="wf-grid">
                <div className="wf-grid two">
                  <div><label htmlFor="wwu-name">Name</label><input id="wwu-name" data-testid="wwu-name" className={"wf-in" + (show("name") ? " bad" : "")} value={val("name")} onChange={set("name")} onBlur={() => setTouched(t => ({ ...t, name: true }))} autoComplete="name" aria-invalid={!!show("name")} />{show("name") && <p className="wf-err" role="alert">{problems.name}</p>}</div>
                  <div><label htmlFor="wwu-email">Email</label><input id="wwu-email" data-testid="wwu-email" type="email" className={"wf-in" + (show("email") ? " bad" : "")} value={val("email")} onChange={set("email")} onBlur={() => setTouched(t => ({ ...t, email: true }))} autoComplete="email" aria-invalid={!!show("email")} />{show("email") && <p className="wf-err" role="alert">{problems.email}</p>}</div>
                </div>
                <div><label htmlFor="wwu-phone">Phone (country code included)</label><PhoneInput id="wwu-phone" testid="wwu-phone" value={val("phone")} onChange={v => { setF({ ...f, phone: v }); setTouched(t => ({ ...t, phone: true })); }} />{show("phone") && <p className="wf-err" role="alert">{problems.phone}</p>}</div>
              </div>
            )}
            {step === 1 && (
              <div className="wf-grid">
                <div><label htmlFor="wwu-goal">What do you want to achieve in the next 90 days?</label><textarea id="wwu-goal" data-testid="wwu-goal" rows={4} className={"wf-in" + (show("goal") ? " bad" : "")} value={f.goal} onChange={set("goal")} onBlur={() => setTouched(t => ({ ...t, goal: true }))} placeholder="For example: reach 10K followers and launch a paid offer" aria-invalid={!!show("goal")} />{show("goal") && <p className="wf-err" role="alert">{problems.goal}</p>}</div>
                <div><div className="wf-l">Where are you now? <span className="opt">(optional)</span></div><Chips testid="wwu-stage" value={f.stage} setValue={v => setF({ ...f, stage: v })} options={STAGES} /></div>
              </div>
            )}
            {step === 2 && (
              <div className="wf-grid">
                <div><div className="wf-l">What do you earn from your audience today? <span className="opt">(optional)</span></div><Chips testid="wwu-revenue" value={f.revenue} setValue={v => setF({ ...f, revenue: v })} options={REVENUE} /></div>
                <div><div className="wf-l">What budget could you put into growth? <span className="opt">(optional)</span></div><Chips testid="wwu-budget" value={f.budget} setValue={v => setF({ ...f, budget: v })} options={BUDGET} /></div>
              </div>
            )}
            {step === 3 && (
              <div className="wf-grid">
                <div><div className="wf-l">When do you want to start? <span className="opt">(optional)</span></div><Chips testid="wwu-timeline" value={f.timeline} setValue={v => setF({ ...f, timeline: v })} options={TIMELINE} /></div>
                <div><label htmlFor="wwu-tried">What have you tried so far? <span className="opt">(optional)</span></label><textarea id="wwu-tried" data-testid="wwu-tried" rows={3} className="wf-in" value={f.tried} onChange={set("tried")} /></div>
                <div><label htmlFor="wwu-links">Your Instagram, YouTube or website <span className="opt">(optional)</span></label><input id="wwu-links" data-testid="wwu-links" className="wf-in" value={f.links} onChange={set("links")} placeholder="@yourhandle or a link" /></div>
              </div>
            )}
          </div>
          {err && <p className="wf-err" role="alert" data-testid="wwu-error">{err}</p>}
          <div className={"wf-navslot" + (pin ? " pin" : "")} ref={navSlot}>
          <div className="wf-nav">
            {step > 0 && <button type="button" className="wf-btn sec" onClick={() => go(step - 1)}><ArrowLeft size={16} />Back</button>}
            {step < STEPS.length - 1
              ? <button key="next" type="button" className="wf-btn pri" onClick={next} data-testid="wwu-next">Continue<ArrowRight size={16} /></button>
              : <button key="submit" type="submit" disabled={busy} data-testid="wwu-submit" className="wf-btn pri">{busy ? <Loader2 className="animate-spin" size={16} /> : "Send my application"}</button>}
          </div>
          </div>
          <p className="wf-fine">We use your details only to contact you about working together.</p>
        </form>
      )}
    </div>
  );
}
