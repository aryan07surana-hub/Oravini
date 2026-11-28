// King Astrology — the funnel's shared furniture: header, theatre VSL player,
// countdown, footer. Self-contained: the only styling is components/king/theme.
import { useEffect, useRef, useState } from "react";
import { KING_CSS } from "@/components/king/theme";
import {
  KING_EVENT, KING_JOIN_URL, KING_PATHS, kingCountdownParts, kingMsUntilStart,
} from "@shared/kingWebinar";

/* ── Icons (inline so the page pulls nothing in) ── */
export const Sparkle = ({ s = 16 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2l1.8 5.6L19.5 9l-5.7 1.4L12 16l-1.8-5.6L4.5 9l5.7-1.4L12 2z" />
    <circle cx="19" cy="18" r="1.6" /><circle cx="6" cy="18.5" r="1.1" />
  </svg>
);
export const Check = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
);
export const Arrow = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);
export const ArrowUpRight = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9" /></svg>
);
export const Crown = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8l4 3 5-6 5 6 4-3-2 10H5L3 8z" /></svg>
);

/** Ticks once a second off the fixed UTC instant in shared/kingWebinar.ts. */
export function useKingCountdown(): { msLeft: number; live: boolean } {
  const [msLeft, setMsLeft] = useState(() => kingMsUntilStart());
  useEffect(() => {
    const tick = () => setMsLeft(kingMsUntilStart());
    tick();
    const t = setInterval(tick, 1000);
    const wake = () => tick();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
    };
  }, []);
  return { msLeft, live: msLeft <= 0 };
}

/** "Your local time: Saturday 5 December at 23:30 India Standard Time" */
function localLine(): string {
  try {
    const d = new Date(Date.parse(KING_EVENT_ISO));
    return "Your local time: " + d.toLocaleString([], {
      weekday: "long", month: "long", day: "numeric",
      hour: "numeric", minute: "2-digit", timeZoneName: "long",
    }).replace(/, (\d)/, " at $1");
  } catch { return ""; }
}
const KING_EVENT_ISO = "2026-12-05T18:00:00.000Z";

/** The gold serif countdown, the ET line and the viewer's own time. */
export function KingCountdown({ joinHref }: { joinHref?: string }) {
  const { msLeft, live } = useKingCountdown();
  const [local, setLocal] = useState("");
  useEffect(() => setLocal(localLine()), []);
  const href = joinHref || KING_JOIN_URL;

  if (live) {
    return (
      <div className="livebar" data-testid="king-live-now">
        <b>We are live now</b>
        <p>The masterclass has started &mdash; {KING_EVENT.label}.</p>
        <a className="btn gold ctr" href={href || KING_PATHS.funnel}
          target={/^https?:/i.test(href) ? "_blank" : undefined}
          rel={/^https?:/i.test(href) ? "noopener noreferrer" : undefined}
          data-testid="king-join-live">
          Join the webinar <Arrow />
        </a>
      </div>
    );
  }
  const p = kingCountdownParts(msLeft);
  const units: [string, number][] = [["Days", p.days], ["Hours", p.hours], ["Minutes", p.minutes], ["Seconds", p.seconds]];
  return (
    <>
      <div className="cd" role="timer" data-testid="king-countdown"
        aria-label={`Starts in ${p.days} days, ${p.hours} hours, ${p.minutes} minutes`}>
        {units.map(([label, value]) => (
          <div key={label}>
            <b data-testid={`king-cd-${label.toLowerCase()}`}>{String(value).padStart(2, "0")}</b>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <p className="when" data-testid="king-when">Saturday, December 5 &middot; {KING_EVENT.label}</p>
      <p className="loc" data-testid="king-local">{local}</p>
    </>
  );
}

/**
 * The VSL. A wide black frame on desktop with the video centred inside it, and
 * the video itself filling a 9:16 frame on phones. Autoplays muted; one tap
 * restarts it from the top with sound and real controls.
 */
export function KingVideo({ src, small = false, testid = "king-video" }: {
  src: string; small?: boolean; testid?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => { setPlaying(false); }, [src]);
  const start = () => {
    const v = ref.current;
    if (!v) return;
    v.muted = false; v.loop = false; v.currentTime = 0; v.controls = true;
    setPlaying(true);
    v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
  };
  return (
    <div className={`vid${small ? " vidsm" : ""}`} data-testid={testid}>
      <video ref={ref} key={src} src={src} autoPlay muted loop={!playing} playsInline preload="auto"
        controls={playing} controlsList="nodownload noplaybackrate" disablePictureInPicture />
      {!playing && (
        <button type="button" className="ov" onClick={start}
          data-testid={`${testid}-play`} aria-label="Play with sound from the start">
          <span className="play">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l12 7-12 7V5z" /></svg>
          </span>
          <span>Tap to watch with sound</span>
        </button>
      )}
    </div>
  );
}

function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className="logo">
      <Sparkle s={small ? 14 : 17} />
      <span>
        <b>KING</b>
        {!small && <small>Astrology &amp; Cosmic Wisdom</small>}
      </span>
    </span>
  );
}

/** Page frame: scoped stylesheet, sticky header, content, footer. */
export function KingShell({ children, onReserve }: { children: React.ReactNode; onReserve?: () => void }) {
  return (
    <div className="king-root">
      <style dangerouslySetInnerHTML={{ __html: KING_CSS }} />
      <header>
        <div className="c">
          <a href={KING_PATHS.funnel} aria-label="King Astrology"><Logo /></a>
          <nav>
            <a href={`${KING_PATHS.funnel}#hero`}>About the webinar</a>
            <a href={`${KING_PATHS.funnel}#learn`}>What you&rsquo;ll learn</a>
            <a href={`${KING_PATHS.funnel}#registration`}>Registration</a>
          </nav>
          <div className="rt">
            <a className="si" href={KING_PATHS.admin} data-testid="king-signin-link">Sign in</a>
            {onReserve ? (
              <button type="button" className="ghost" onClick={onReserve} data-testid="king-reserve">
                Reserve your spot <ArrowUpRight />
              </button>
            ) : (
              <a className="ghost" href={`${KING_PATHS.funnel}#registration`} data-testid="king-reserve">
                Reserve your spot <ArrowUpRight />
              </a>
            )}
          </div>
        </div>
      </header>

      {children}

      <footer>
        <div className="c">
          <div className="l">
            <Logo small />
            <span>Your cosmic journey begins here.</span>
          </div>
          <span>&copy; 2026 King Astrology</span>
        </div>
        <div className="c disc">
          Astrology is offered for reflection and educational purposes, not as a substitute for
          professional, medical, financial or legal advice.
        </div>
      </footer>
    </div>
  );
}
