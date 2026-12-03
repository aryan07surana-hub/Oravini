/**
 * Webinar AI closer: pure decision + drafting logic. No DB, no network, no sending.
 * Segment rule: a registrant who watched 50%+ of the webinar OR clicked the offer CTA, and has not bought,
 * gets up to two nudges.
 */
export const WATCH_PCT_THRESHOLD = 0.5;
/*
 */
export type CloserStep = "nudge_24h" | "deadline_48h";
export const STEP_DELAY_HOURS: Record<CloserStep, number> = { nudge_24h: 24, deadline_48h: 48 };
/** A step is skipped (never sent late) once it is this many hours overdue, so a deploy never blasts old webinars. */
export const STALE_AFTER_HOURS = 12;
/** Allowed send window in UTC hours (inclusive start, exclusive end). Registrant timezone is not stored. */
export const SEND_WINDOW_UTC = { from: 6, to: 20 };

export type DecideInput = {
  endedAt: Date; now: Date; clicked: boolean; watchedPct?: number; purchased: boolean; optedOut: boolean;
  doneSteps: CloserStep[]; dailyCapReached: boolean;
};
export type Decision = { step: CloserStep } | { skip: "not_interested" | "purchased" | "opted_out" | "not_due" | "stale" | "quiet_hours" | "daily_cap" | "complete" };

export function decideStep(i: DecideInput): Decision {
  if (i.purchased) return { skip: "purchased" };           // buyer check comes first, before every send
  if (i.optedOut) return { skip: "opted_out" };
  if (!i.clicked && !((i.watchedPct ?? 0) >= WATCH_PCT_THRESHOLD)) return { skip: "not_interested" };
  const next = (["nudge_24h", "deadline_48h"] as CloserStep[]).find(s => !i.doneSteps.includes(s));
  if (!next) return { skip: "complete" };
  const hrs = (i.now.getTime() - i.endedAt.getTime()) / 3600_000;
  const due = STEP_DELAY_HOURS[next];
  if (hrs < due) return { skip: "not_due" };
  if (hrs > due + STALE_AFTER_HOURS) return { skip: "stale" };
  const h = i.now.getUTCHours();
  if (h < SEND_WINDOW_UTC.from || h >= SEND_WINDOW_UTC.to) return { skip: "quiet_hours" };
  if (i.dailyCapReached) return { skip: "daily_cap" };
  return { step: next };
}

export type DraftCtx = { reason?: "watched" | "clicked"; name: string; webinarTitle: string; hostName?: string | null; ctaUrl?: string | null; deadlineAt?: Date };
const first = (n: string) => (n || "").trim().split(/\s+/)[0] || "there";
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
/** Deterministic template drafts. An AI drafter may replace the body later; templates stay the safe fallback. */
export function draftMessage(step: CloserStep, c: DraftCtx): { subject: string; text: string } {
  const link = /^https?:\/\//i.test(c.ctaUrl || "") ? c.ctaUrl!.trim() : "";
  const host = c.hostName?.trim() || "the host";
  if (step === "nudge_24h") {
    return {
      subject: `Still thinking about ${c.webinarTitle}?`,
      text: `Hi ${first(c.name)},\n\n${c.reason === "watched" ? `Thanks for staying with ${c.webinarTitle} to the end.` : `You checked out the offer after ${c.webinarTitle}.`} If you have a question before deciding, just reply and ${host} will get back to you.${link ? `\n\nOffer: ${link}` : ""}\n`,
    };
  }
  const when = c.deadlineAt ? ` The offer closes ${c.deadlineAt.toUTCString()}.` : "";
  return {
    subject: `Last call: ${c.webinarTitle} offer`,
    text: `Hi ${first(c.name)},\n\nQuick reminder from ${host}.${when}${link ? `\n\nOffer: ${link}` : ""}\n`,
  };
}
export const draftSafeHtml = (d: { text: string }) => esc(d.text).replace(/\n/g, "<br>");
