// King Astrology — the registration page (/king-astrology, /king).
//
// Hero VSL first, then the countdown, what the masterclass covers, and the two
// ways in: General Access free, or VIP at $15 through Whop's plan checkout.
// Both open the same modal; VIP is saved first, then sent to the payment form.
import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import {
  Arrow, Check, Crown, KingCountdown, KingShell, KingVideo, Sparkle,
} from "@/components/king/shared";
import { readKingRegistration, saveKingRegistration } from "@/components/king/storage";
import {
  KING_PATHS, KING_VIDEOS, KING_WHATSAPP, KING_WHOP, kingWhopCheckoutUrl, type KingTier,
} from "@shared/kingWebinar";
import { getUtmParams } from "@/lib/utm";

const LEARN: { n: string; icon: React.ReactNode; title: string; body: string }[] = [
  { n: "01", icon: <Sparkle s={15} />, title: "Understand your birth chart",
    body: "Discover the meaning behind the planetary placements and patterns that make your chart uniquely yours." },
  { n: "02", icon: <Sparkle s={15} />, title: "Planetary influences",
    body: "Explore traditional interpretations of planetary movements and the cosmic rhythms around you." },
  { n: "03", icon: <Sparkle s={15} />, title: "Love, career & personal growth",
    body: "Discover a new perspective on your relationships, your purpose and the possibilities ahead." },
  { n: "04", icon: <Sparkle s={15} />, title: "Practical astrology insights",
    body: "Bring the wisdom of astrology into your everyday life with clear, approachable insights." },
];

const GENERAL_PERKS = [
  "Access to the live webinar",
  "Access to the main webinar teaching session",
  "Entry to the General WhatsApp community",
  "Webinar reminders and important updates",
  "Access to the webinar calendar event",
];
const VIP_PERKS = [
  "Everything included in General Access",
  "Exclusive VIP WhatsApp group",
  "Priority updates and announcements",
];

export default function KingWebinar() {
  const [, navigate] = useLocation();
  const [open, setOpen] = useState<KingTier | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = "KING Astrology | Discover What Your Birth Chart Reveals";
  }, []);

  // Prefill from a previous visit on this device.
  useEffect(() => {
    const prev = readKingRegistration();
    if (prev?.name) setName(prev.name);
    if (prev?.email) setEmail(prev.email);
  }, []);

  useEffect(() => {
    if (!open) return;
    setError("");
    const t = setTimeout(() => nameRef.current?.focus(), 50);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    document.addEventListener("keydown", esc);
    return () => { clearTimeout(t); document.removeEventListener("keydown", esc); };
  }, [open]);

  const scrollToRegistration = () =>
    document.getElementById("registration")?.scrollIntoView({ behavior: "smooth" });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tier = open || "general";
    const n = name.trim(), em = email.trim().toLowerCase();
    if (!n) return setError("Please enter your name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return setError("Please enter a valid email.");
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/king/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: n, email: em, phone: phone.trim() || undefined, tier, ...getUtmParams() }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data.message || "Something went wrong. Please try again.");
      saveKingRegistration({
        registrationId: data.registrationId, name: n, email: em,
        tier: data.tier === "vip" ? "vip" : "general",
      });
      if (data.tier === "vip") {
        window.location.assign(data.checkoutUrl || kingWhopCheckoutUrl(em));
        return;
      }
      navigate(`${KING_PATHS.general}?r=${encodeURIComponent(data.registrationId || "")}`);
    } catch (err: any) {
      setError(err?.message || "Something went wrong. Please try again.");
      setBusy(false);
    }
  };

  const vip = open === "vip";

  return (
    <KingShell onReserve={scrollToRegistration}>
      {/* ── Hero: the VSL leads ── */}
      <section className="hero" id="hero">
        <div className="c">
          <h1 className="serif">
            Discover What Your Birth Chart Reveals About Your Wealth, Business &amp; Life Purpose.
          </h1>
          <p className="lead">
            For UK &amp; US Entrepreneurs Ready to Build a Business That Buys Back Their Time.
          </p>
          <KingVideo src={KING_VIDEOS.vsl} testid="king-vsl" />
        </div>
        <div className="c">
          <KingCountdown joinHref={KING_WHATSAPP.general} />
        </div>
      </section>

      {/* ── What we discover ── */}
      <section id="learn" className="sec">
        <div className="c">
          <h2 className="serif">What We Discover.</h2>
          <div className="g4">
            {LEARN.map(item => (
              <div className="k" key={item.n}>
                <div className="t">
                  <span className="ic">{item.icon}</span>
                  <span>{item.n}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── The two options ── */}
      <section id="registration" className="sec">
        <div className="c">
          <h2 className="serif">Your Place Among the Stars.</h2>
          <div className="g2">
            <div className="p" data-testid="king-tier-general">
              <div className="ey"><span>General registration</span></div>
              <div className="h">
                <h3>General Access</h3>
                <div className="pr"><b>Free</b><small>Your invitation is on us</small></div>
              </div>
              <p className="d">
                Join King&rsquo;s exclusive live astrology masterclass and experience the complete core session.
              </p>
              <ul>{GENERAL_PERKS.map(t => <li key={t}><Check />{t}</li>)}</ul>
              <button type="button" className="btn" onClick={() => setOpen("general")} data-testid="king-open-general">
                Register for General Access <Arrow />
              </button>
            </div>

            <div className="p v" data-testid="king-tier-vip">
              <div className="ey"><span>Exclusive VIP experience</span><Crown /></div>
              <div className="h">
                <h3>VIP Access</h3>
                {/* Plain price. No strikethrough, no discount, no savings badge. */}
                <div className="pr"><b data-testid="king-vip-price">{KING_WHOP.price}</b><small>USD &middot; one-time payment</small></div>
              </div>
              <p className="d">
                A closer connection. An exclusive community. A more personal experience.
              </p>
              <ul>{VIP_PERKS.map(t => <li key={t}><Check />{t}</li>)}</ul>
              <button type="button" className="btn gold" onClick={() => setOpen("vip")} data-testid="king-open-vip">
                Unlock VIP Access <Arrow />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Registration modal ── */}
      <div className={`mo${open ? " on" : ""}`} onMouseDown={e => { if (e.target === e.currentTarget) setOpen(null); }}
        role={open ? "dialog" : undefined} aria-modal={open ? true : undefined} aria-label="Registration">
        {open && (
          <div className="mb" data-testid="king-modal">
            <button type="button" className="x" onClick={() => setOpen(null)} aria-label="Close">&times;</button>
            <h3 className="serif">{vip ? "Unlock VIP Access" : "Reserve your free spot"}</h3>
            <p className="s">
              {vip
                ? `Register first, then continue to the ${KING_WHOP.price} secure checkout.`
                : "Enter your details and we will send your access."}
            </p>
            <form onSubmit={submit} noValidate>
              <label htmlFor="king-n">Name</label>
              <input id="king-n" ref={nameRef} value={name} onChange={e => setName(e.target.value)}
                autoComplete="name" placeholder="Your name" maxLength={120} data-testid="king-input-name" />
              <label htmlFor="king-e">Email</label>
              <input id="king-e" type="email" value={email} onChange={e => setEmail(e.target.value)}
                autoComplete="email" placeholder="you@example.com" maxLength={254} data-testid="king-input-email" />
              <label htmlFor="king-p">Phone (optional)</label>
              <input id="king-p" type="tel" value={phone} onChange={e => setPhone(e.target.value)}
                autoComplete="tel" placeholder="Phone number" maxLength={32} data-testid="king-input-phone" />
              <button type="submit" className="btn gold ctr" disabled={busy} data-testid="king-submit">
                {busy ? "One moment…" : vip ? "Register & continue to checkout" : "Register for General Access"}
              </button>
              <div className="er" role="alert" data-testid="king-error">{error}</div>
            </form>
          </div>
        )}
      </div>
    </KingShell>
  );
}
