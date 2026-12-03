/** Internal alert to the Oravini team when someone applies via Work with us. Never emails the applicant. */
export type AlertApplication = { name: string; email: string; phone: string; goal?: string; stage?: string; revenue?: string; budget?: string; timeline?: string; links?: string; source?: string };
type Send = (mail: { to: string; subject: string; html: string }) => Promise<void>;

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

/** Comma or space separated list from an env value; keeps only plausible email addresses. */
export function parseRecipients(raw: string | undefined): string[] {
  return Array.from(new Set(String(raw ?? "").split(/[\s,;]+/).map(s => s.trim()).filter(s => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s))));
}

export function buildApplicationAlert(a: AlertApplication, adminUrl?: string): { subject: string; html: string } {
  const row = (k: string, v?: string) => v ? `<tr><td style="padding:4px 12px 4px 0;color:#667085">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>` : "";
  const subject = `New Work with us application: ${String(a.name).replace(/[\r\n]+/g, " ").slice(0, 80)}`;
  const html = `<div style="font-family:Inter,Arial,sans-serif;color:#101828;font-size:14px"><p><b>New Work with us application</b></p><table>`
    + row("Name", a.name) + row("Email", a.email) + row("Phone", a.phone) + row("Goal (90 days)", a.goal) + row("Stage", a.stage)
    + row("Earns today", a.revenue) + row("Budget", a.budget) + row("Start", a.timeline) + row("Links", a.links) + row("Came from", a.source)
    + `</table>${adminUrl ? `<p><a href="${esc(adminUrl)}">Open in admin</a></p>` : ""}</div>`;
  return { subject, html };
}

/** Sends one email per recipient. Never throws: an alert failure must not fail the application. */
export async function notifyTeamOfApplication(a: AlertApplication, opts: { recipients: string[]; send: Send; adminUrl?: string; log?: (m: string) => void }): Promise<{ sent: number; failed: number; reason?: string }> {
  if (!opts.recipients.length) { opts.log?.("[work-with-us] team alert skipped: WORK_WITH_US_ALERT_EMAILS not set"); return { sent: 0, failed: 0, reason: "no_recipients" }; }
  const mail = buildApplicationAlert(a, opts.adminUrl);
  let sent = 0, failed = 0;
  for (const to of opts.recipients) {
    try { await opts.send({ to, ...mail }); sent++; } catch (e: any) { failed++; opts.log?.(`[work-with-us] team alert to ${to} failed: ${String(e?.message || e).slice(0, 120)}`); }
  }
  return { sent, failed };
}
