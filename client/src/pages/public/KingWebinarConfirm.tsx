// King Astrology — the two confirmation pages.
//
//   /king-astrology/general  free registrants: the General section video and
//                            the General WhatsApp community
//   /king-astrology/vip      where Whop returns a buyer after the $15 checkout:
//                            the VIP section video and the VIP WhatsApp group
import { useEffect, useState } from "react";
import { Arrow, Check, Crown, KingCountdown, KingShell, KingVideo } from "@/components/king/shared";
import { readKingRegistration, saveKingRegistration } from "@/components/king/storage";
import {
  KING_EVENT, KING_PATHS, KING_TITLE, KING_VIDEOS, KING_VIP_REQUIRE_PAID,
  KING_WHATSAPP, KING_WHOP, kingGoogleCalendarUrl, kingOutlookCalendarUrl,
  kingWhopCheckoutUrl, type KingTier,
} from "@shared/kingWebinar";

type Status = { tier: KingTier; paid: boolean; name?: string } | null;

function idFromUrl(): string | null {
  try {
    const r = new URLSearchParams(window.location.search).get("r");
    return r && /^[0-9a-f-]{36}$/i.test(r) ? r : null;
  } catch { return null; }
}

export default function KingWebinarConfirm({ tier }: { tier: KingTier }) {
  const isVip = tier === "vip";
  const group = isVip ? KING_WHATSAPP.vip : KING_WHATSAPP.general;
  const video = isVip ? KING_VIDEOS.vip : KING_VIDEOS.general;

  // Seeded from the device so the greeting is right on first paint; the fetch
  // below confirms the tier and whether Whop has reported the payment.
  const [status, setStatus] = useState<Status>(() => {
    const s = readKingRegistration();
    return s?.tier ? { tier: s.tier, paid: false, name: s.name } : null;
  });

  useEffect(() => {
    document.title = `${isVip ? "VIP access" : "You're registered"} — ${KING_TITLE}`;
  }, [isVip]);

  useEffect(() => {
    const stored = readKingRegistration();
    const id = idFromUrl() || stored?.registrationId || null;
    if (!id) return;
    let off = false;
    (async () => {
      try {
        const res = await fetch(`/api/king/registration/${encodeURIComponent(id)}`);
        if (!res.ok) return;
        const d = await res.json();
        if (off) return;
        const next: Status = {
          tier: d.tier === "vip" ? "vip" : "general",
          paid: !!d.paid,
          name: typeof d.name === "string" ? d.name : undefined,
        };
        setStatus(next);
        saveKingRegistration({ registrationId: id, name: next.name, email: stored?.email, tier: next.tier });
      } catch { /* the page still works from what the device knows */ }
    })();
    return () => { off = true; };
  }, []);

  const first = (status?.name || "").trim().split(" ")[0];
  const unlocked = !isVip || !KING_VIP_REQUIRE_PAID || !!status?.paid;
  const details = `${KING_TITLE} — ${KING_EVENT.dateLine} at ${KING_EVENT.label}.`;

  return (
    <KingShell>
      <section className="sec">
        <div className="c wrapnarrow">
          <p style={{ color: "var(--gold)", fontSize: 10, letterSpacing: ".08em", textTransform: "uppercase", margin: "0 0 14px" }}>
            {isVip ? "VIP access confirmed" : "You are registered"}
          </p>
          <h1 className="serif" style={{ margin: "0 0 18px", textAlign: "left", maxWidth: "none" }}
            data-testid="king-confirm-title">
            {first ? `You're in, ${first}.` : "You're in."}{isVip ? " Welcome to VIP." : ""}
          </h1>
          <p className="lead" style={{ margin: "0 0 26px" }}>
            {isVip
              ? "Your VIP seat is reserved. Watch the VIP walkthrough below, then join the VIP WhatsApp group — that is where the live link and your pre-webinar material land."
              : "Your seat is reserved. Watch the walkthrough below, then join the General WhatsApp community — that is where the live link and reminders land."}
          </p>

          {isVip && status?.paid && (
            <p style={{ margin: "0 0 26px" }}>
              <span className="paid" data-testid="king-paid-badge"><Check /> Payment confirmed &middot; {KING_WHOP.price}</span>
            </p>
          )}

          <KingCountdown joinHref={group} />
        </div>
      </section>

      {/* Step 1 — the group */}
      <section className="sec">
        <div className="c wrapnarrow">
          <h2 className="serif" style={{ marginBottom: 10 }}>
            {isVip ? "Join the VIP WhatsApp group." : "Join the WhatsApp community."}
          </h2>
          <p style={{ textAlign: "center", color: "var(--mut)", fontSize: 12.5, margin: "0 0 22px" }}>
            The live link, reminders and replays are posted there. It is the only place you need.
          </p>
          {unlocked ? (
            <a className="btn gold ctr" href={group} target="_blank" rel="noopener noreferrer"
              data-testid={`king-whatsapp-${tier}`} style={{ maxWidth: 420, margin: "0 auto" }}>
              Join the {isVip ? "VIP" : "General"} WhatsApp group <Arrow />
            </a>
          ) : (
            <p style={{ textAlign: "center", color: "var(--mut)", fontSize: 12.5 }}>
              The VIP group opens as soon as Whop confirms your {KING_WHOP.price} payment. Refresh this page in a moment.
            </p>
          )}
        </div>
      </section>

      {/* Step 2 — the section video */}
      <section className="sec">
        <div className="c wrapnarrow">
          <h2 className="serif" style={{ marginBottom: 10 }}>
            {isVip ? "Your VIP walkthrough." : "Watch this before the webinar."}
          </h2>
          <p style={{ textAlign: "center", color: "var(--mut)", fontSize: 12.5, margin: "0 0 26px" }}>
            {isVip
              ? "What VIP gets you on the day, and how to get the most out of it."
              : "What we cover on the day, and how to come prepared."}
          </p>
          <KingVideo src={video} small testid={`king-video-${tier}`} />
        </div>
      </section>

      {/* Calendar */}
      <section className="sec">
        <div className="c wrapnarrow">
          <h2 className="serif" style={{ marginBottom: 10 }}>Add it to your calendar.</h2>
          <p style={{ textAlign: "center", color: "var(--mut)", fontSize: 12.5, margin: "0 0 10px" }}>
            {KING_EVENT.dateLine} &middot; {KING_EVENT.label}
          </p>
          <div className="cal" style={{ maxWidth: 520, margin: "0 auto" }}>
            <a className="btn" href={kingGoogleCalendarUrl({ details })} target="_blank" rel="noopener noreferrer"
              data-testid="king-cal-google">Google</a>
            <a className="btn" href="/api/king/invite.ics" download="king-astrology-webinar.ics"
              data-testid="king-cal-apple">Apple</a>
            <a className="btn" href={kingOutlookCalendarUrl({ details })} target="_blank" rel="noopener noreferrer"
              data-testid="king-cal-outlook">Outlook</a>
          </div>
        </div>
      </section>

      {/* VIP upsell, General only. Plain $15. */}
      {!isVip && (
        <section className="sec" data-testid="king-vip-upsell">
          <div className="c" style={{ maxWidth: 520 }}>
            <div className="p v">
              <div className="ey"><span>Exclusive VIP experience</span><Crown /></div>
              <div className="h">
                <h3>VIP Access</h3>
                <div className="pr"><b>{KING_WHOP.price}</b><small>USD &middot; one-time payment</small></div>
              </div>
              <p className="d">
                The VIP WhatsApp group and priority updates, on top of everything you already have.
              </p>
              <a className="btn gold" href={kingWhopCheckoutUrl(readKingRegistration()?.email)}
                data-testid="king-upsell-vip">Unlock VIP Access <Arrow /></a>
            </div>
          </div>
        </section>
      )}

      <section className="sec" style={{ borderBottom: "none", paddingTop: 34, paddingBottom: 34 }}>
        <div className="c" style={{ textAlign: "center" }}>
          <a href={KING_PATHS.funnel} style={{ color: "var(--mut)", fontSize: 12 }}>
            &larr; Back to the webinar page
          </a>
        </div>
      </section>
    </KingShell>
  );
}
