import { useEffect, useRef, useState } from "react";

const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Time-driven animation loop. `t` (ms) runs 0..cycle while the element is on screen and pauses off screen.
 * With prefers-reduced-motion the loop never runs: `t` is pinned to `endT`, the frame where everything is visible.
 */
export function useLoop(cycle: number, endT: number, threshold = 0.35) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useRef(reducedMotion()).current;
  const [t, setT] = useState(reduce ? endT : 0);
  useEffect(() => {
    const el = ref.current; if (!el || reduce) return;
    let iv: any = null;
    const stop = () => { clearInterval(iv); iv = null; };
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { if (!iv) { const start = performance.now(); setT(0); iv = setInterval(() => setT((performance.now() - start) % cycle), 80); } }
      else stop();
    }, { threshold });
    io.observe(el);
    return () => { io.disconnect(); stop(); };
  }, [cycle, reduce, threshold]);
  return { ref, t, reduce };
}

export const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
export const ease = (p: number) => 1 - Math.pow(1 - clamp(p), 3);
/** Typewriter: the part already typed at time t and the rest (render the rest hidden to reserve layout). */
export const typed = (s: string, t: number, from: number, per: number): [string, string] => {
  const n = clamp(Math.floor((t - from) / per), 0, s.length);
  return [s.slice(0, n), s.slice(n)];
};
/** Fades the frame out just before the loop restarts. */
export const fadeStyle = (t: number, cycle: number, reduce: boolean): React.CSSProperties =>
  reduce ? {} : { opacity: t > cycle - 450 ? 0 : 1, transition: "opacity .4s ease" };
