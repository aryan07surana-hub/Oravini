import { useCalmLight } from "@/hooks/use-calm-light";
import { useEffect, useState } from "react";
import PhoneInput from "@/components/PhoneInput";
import { Turnstile } from "@/components/Turnstile";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { OraviniMark } from "@/components/OraviniLogo";
import { CheckCircle2, Loader2 } from "lucide-react";

const CALENDLY = "https://calendly.com/aryan07surana/30min";
const STAGES = ["Just starting", "Posting, little traction", "Growing steadily", "Already earning from my audience"];
const REVENUE = ["Nothing yet", "Under $500/mo", "$500-$2,000/mo", "$2,000-$10,000/mo", "$10,000+/mo"];
const BUDGET = ["Not sure yet", "Under $1,000", "$1,000-$3,000", "$3,000-$10,000", "$10,000+"];
const TIMELINE = ["As soon as possible", "Within a month", "In 1-3 months", "Just exploring"];
const SOURCES = ["audit_teaser", "audit_report", "onboarding", "select_plan", "dashboard", "pricing"];
const field = "w-full rounded-lg border border-border bg-background px-3 py-3 text-sm";
const label = "block text-sm font-medium mb-1";

function Choice({ value, setValue, options, testid }: { value: string; setValue: (v: string) => void; options: string[]; testid: string }) {
  return (
    <div className="flex flex-wrap gap-2" data-testid={testid}>
      {options.map(o => (
        <button type="button" key={o} onClick={() => setValue(value === o ? "" : o)} aria-pressed={value === o}
          className={`rounded-full border px-3 py-2 text-sm ${value === o ? "text-white border-primary" : "border-border bg-background"}`} style={value === o ? { background: "#2e78ef", color: "#ffffff" } : undefined}>{o}</button>
      ))}
    </div>
  );
}

export default function WorkWithUs() {
  useCalmLight();
  const src = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "").get("src") || "";
  const source = SOURCES.includes(src) ? src : "direct";
  const { data: me } = useQuery<any>({ queryKey: ["/api/auth/me"], retry: false, staleTime: 60_000 });
  const [f, setF] = useState<{ name?: string; email?: string; phone?: string; goal: string; stage: string; revenue: string; budget: string; timeline: string; tried: string; links: string }>({ goal: "", stage: "", revenue: "", budget: "", timeline: "", tried: "", links: "" });
  const [secs, setSecs] = useState(4);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  const [captcha, setCaptcha] = useState(""); const [captchaReset, setCaptchaReset] = useState(0);
  const val = (k: "name" | "email" | "phone") => f[k] ?? me?.[k] ?? "";
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  const bookUrl = `${CALENDLY}?${new URLSearchParams({ name: val("name"), email: val("email") }).toString()}`;
  // After a submitted application, take them straight to the booking page.
  useEffect(() => {
    if (!done) return;
    if (secs <= 0) { window.location.assign(bookUrl); return; }
    const t = setTimeout(() => setSecs(secs - 1), 1000);
    return () => clearTimeout(t);
  }, [done, secs]);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const body = { ...f, name: val("name"), email: val("email"), phone: val("phone"), source, turnstileToken: captcha };
      const r = await fetch("/api/work-with-us", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || "Something went wrong. Please try again.");
      setDone(true); window.scrollTo?.(0, 0);
    } catch (e: any) { setErr(e.message); setCaptchaReset(n => n + 1); } finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="max-w-3xl mx-auto px-5 py-5 flex items-center justify-between">
        <Link href="/"><span className="flex items-center gap-2 cursor-pointer font-bold"><OraviniMark size={26} />Oravini</span></Link>
        <Link href="/login"><span className="text-sm text-muted-foreground cursor-pointer">Log in</span></Link>
      </header>
      <main className="max-w-3xl mx-auto px-5 pb-16">
        {done ? (
          <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-4" data-testid="wwu-done">
            <CheckCircle2 className="mx-auto text-green-600" size={44} />
            <h1 className="text-2xl font-bold">Application received</h1>
            <p className="text-sm text-muted-foreground">Thank you. Our team will read it and reach out on the email and phone number you gave. Taking you to our booking page to pick a time{secs > 0 ? ` in ${secs}...` : "..."}</p>
            <a href={bookUrl} data-testid="wwu-book"><span className="inline-block rounded-lg font-semibold px-6 py-3 cursor-pointer" style={{ background: "#2e78ef", color: "#ffffff" }}>Pick a time now</span></a>
          </div>
        ) : (
          <>
            <div className="py-6 space-y-3">
              <div className="text-xs uppercase tracking-wide font-semibold text-primary">Work with us</div>
              <h1 className="text-3xl sm:text-4xl font-black leading-tight">Get the Oravini team working on your growth</h1>
              <p className="text-muted-foreground">Done with you, not just software. Tell us where you are and where you want to go. We review every application and only take on people we can help.</p>
              <ul className="text-sm space-y-1 pt-1">
                <li>• Work directly with the Oravini team</li>
                <li>• A plan built around your goal, then we build it with you</li>
                <li>• Scope and price are agreed with you before anything starts</li>
              </ul>
            </div>
            <form onSubmit={submit} className="rounded-2xl border border-border bg-card p-6 space-y-5" data-testid="wwu-form">
              <div className="grid sm:grid-cols-2 gap-4">
                <div><label className={label} htmlFor="wwu-name">Name</label><input id="wwu-name" data-testid="wwu-name" className={field} value={val("name")} onChange={set("name")} autoComplete="name" /></div>
                <div><label className={label} htmlFor="wwu-email">Email</label><input id="wwu-email" data-testid="wwu-email" type="email" className={field} value={val("email")} onChange={set("email")} autoComplete="email" /></div>
              </div>
              <div><label className={label} htmlFor="wwu-phone">Phone (with country code)</label><PhoneInput id="wwu-phone" testid="wwu-phone" value={val("phone")} onChange={v => setF({ ...f, phone: v })} /></div>
              <div><label className={label} htmlFor="wwu-goal">What do you want to achieve in the next 90 days?</label><textarea id="wwu-goal" data-testid="wwu-goal" rows={3} className={field} value={f.goal} onChange={set("goal")} placeholder="For example: reach 10K followers and launch a paid offer" /></div>
              <div><div className={label}>Where are you now?</div><Choice testid="wwu-stage" value={f.stage} setValue={v => setF({ ...f, stage: v })} options={STAGES} /></div>
              <div><div className={label}>What do you earn from your audience today?</div><Choice testid="wwu-revenue" value={f.revenue} setValue={v => setF({ ...f, revenue: v })} options={REVENUE} /></div>
              <div><div className={label}>What budget could you put into growth?</div><Choice testid="wwu-budget" value={f.budget} setValue={v => setF({ ...f, budget: v })} options={BUDGET} /></div>
              <div><div className={label}>When do you want to start?</div><Choice testid="wwu-timeline" value={f.timeline} setValue={v => setF({ ...f, timeline: v })} options={TIMELINE} /></div>
              <div><label className={label} htmlFor="wwu-tried">What have you tried so far?</label><textarea id="wwu-tried" data-testid="wwu-tried" rows={2} className={field} value={f.tried} onChange={set("tried")} /></div>
              <div><label className={label} htmlFor="wwu-links">Your Instagram, YouTube or website</label><input id="wwu-links" data-testid="wwu-links" className={field} value={f.links} onChange={set("links")} placeholder="@yourhandle or a link" /></div>
              <Turnstile onToken={setCaptcha} resetKey={captchaReset} />
              {err && <p className="text-sm text-red-600" role="alert" data-testid="wwu-error">{err}</p>}
              <button type="submit" disabled={busy} data-testid="wwu-submit" className="w-full rounded-lg font-semibold py-3 disabled:opacity-60" style={{ background: "#2e78ef", color: "#ffffff" }}>
                {busy ? <Loader2 className="animate-spin inline" size={16} /> : "Send my application"}
              </button>
              <p className="text-xs text-muted-foreground">We use your details only to contact you about working together.</p>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
