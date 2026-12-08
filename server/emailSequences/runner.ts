import { drizzleEmStore, type EmStore, type RunnerGroup } from "./store";
import { getTransport, fromAddress, safeError, isAuthError } from "./smtp";

/** Last send problem per sequence. In memory only: em_sends has no error column (see PR notes). */
const lastErrors = new Map<string, { message: string; at: Date }>();
export function getSequenceError(sequenceId: string) { return lastErrors.get(sequenceId) ?? null; }
export function clearSequenceError(sequenceId: string) { lastErrors.delete(sequenceId); }
export function _resetRunnerErrors() { lastErrors.clear(); }

export function stepDelayMs(step: { delayDays: number; delayHours: number }) {
  return ((step.delayDays || 0) * 24 + (step.delayHours || 0)) * 3600_000;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderTemplate(src: string, vars: Record<string, string>, escapeValues: boolean) {
  return src.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k) => { const v = vars[k] ?? ""; return escapeValues ? esc(v) : v; });
}

export function appBase() { return (process.env.APP_URL || "https://oravini.com").replace(/\/$/, ""); }

/** Next group item that may be sent now, or null. A failed earlier step blocks later ones until retried. */
export function nextDue(group: RunnerGroup, now: Date) {
  for (let i = 0; i < group.items.length; i++) {
    const { send, step } = group.items[i];
    if (send.status === "sent" || send.status === "delivered" || send.status === "opened" || send.status === "clicked" || send.status === "bounced") continue;
    if (send.status !== "pending") return null; // failed / unsubscribed blocks the rest
    const prev = group.items[i - 1]?.send;
    const base = (prev?.sentAt ?? send.createdAt ?? now).getTime();
    return base + stepDelayMs(step) <= now.getTime() ? group.items[i] : null;
  }
  return null;
}

function dayStart(d: Date) { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; }

export function effectiveDailyCap(smtp: { dailySendLimit: number; warmingEnabled: boolean; createdAt: Date | null }, now: Date) {
  const limit = Math.max(1, smtp.dailySendLimit || 500);
  if (!smtp.warmingEnabled) return limit;
  const ageDays = Math.floor((now.getTime() - (smtp.createdAt ?? now).getTime()) / 86400_000);
  return Math.min(limit, 20 * (1 + Math.max(0, ageDays)));
}

export function buildMessage(group: RunnerGroup, item: RunnerGroup["items"][number], base = appBase()) {
  const { contact, sequence, smtp } = group;
  const from = fromAddress(smtp, sequence)!;
  const vars = { firstName: contact.firstName || "there", lastName: contact.lastName || "", email: contact.email };
  const unsub = `${base}/api/em/unsubscribe/${item.send.trackingId}`;
  const subject = renderTemplate(item.step.subject, vars, false).replace(/[\r\n]+/g, " ").trim();
  const html = renderTemplate(item.step.bodyHtml, vars, true) +
    `<p style="margin-top:32px;font-size:12px;color:#888">You are receiving this because you are on ${esc(from.name || from.email)}'s list. <a href="${unsub}">Unsubscribe</a></p>`;
  const text = (item.step.bodyText ? renderTemplate(item.step.bodyText, vars, false) : "") + `\n\nUnsubscribe: ${unsub}`;
  return {
    from: from.name ? { name: from.name, address: from.email } : from.email,
    to: contact.email,
    replyTo: sequence.replyTo || group.smtp.replyTo || undefined,
    subject, html, text,
    headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

/**
 * Hourly runner for em_* sequences. Sends at most one step per contact per run,
 * only for active sequences whose owner's SMTP config is verified, within the
 * owner's daily cap. Never throws; errors are recorded per send / per sequence.
 */
export async function processEmSequences(opts: { store?: EmStore; now?: Date } = {}): Promise<{ sent: number; failed: number; skipped: number }> {
  const store = opts.store ?? drizzleEmStore;
  const now = opts.now ?? new Date();
  const res = { sent: 0, failed: 0, skipped: 0 };
  let groups: RunnerGroup[];
  try { groups = await store.runnerGroups(); } catch (e) { console.error("[em-sequences] load failed:", safeError(e)); return res; }

  const sentToday = new Map<string, number>();
  const blockedUsers = new Set<string>();
  for (const group of groups) {
    const uid = group.sequence.userId;
    if (blockedUsers.has(uid)) { res.skipped++; continue; }
    const item = nextDue(group, now);
    if (!item) continue;
    if (!group.contact.subscribed) {
      await store.markSend(item.send.id, { status: "unsubscribed" });
      res.skipped++; continue;
    }
    if (!fromAddress(group.smtp, group.sequence)) {
      lastErrors.set(group.sequence.id, { message: "No valid From address. Set one on the sequence or in your SMTP settings.", at: now });
      res.skipped++; continue;
    }
    if (!sentToday.has(uid)) sentToday.set(uid, await store.countSentSince(uid, dayStart(now)));
    if (sentToday.get(uid)! >= effectiveDailyCap(group.smtp, now)) { res.skipped++; continue; }
    try {
      const transport = await getTransport(group.smtp);
      await transport.sendMail(buildMessage(group, item));
      await store.markSend(item.send.id, { status: "sent", sentAt: new Date() });
      await store.bumpSent(group.sequence.id);
      sentToday.set(uid, sentToday.get(uid)! + 1);
      res.sent++;
    } catch (e: any) {
      const message = safeError(e);
      if (isAuthError(e)) {
        // credentials broke: stop this user's sending until they re-verify; the send itself stays pending
        await store.setSmtpVerified(uid, false);
        blockedUsers.add(uid);
        lastErrors.set(group.sequence.id, { message: `SMTP login was rejected. Re-verify your SMTP settings. (${message})`, at: now });
        res.skipped++;
      } else {
        await store.markSend(item.send.id, { status: "failed" });
        lastErrors.set(group.sequence.id, { message, at: now });
        res.failed++;
      }
    }
  }
  return res;
}
