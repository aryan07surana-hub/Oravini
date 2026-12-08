import type { Express, Request, Response } from "express";
import { z } from "zod";
import { encryptToken } from "../security/tokenEncryption";
import { drizzleEmStore, type EmStore } from "../emailSequences/store";
import { getTransport, isDisallowedHostLiteral, fromAddress, safeError } from "../emailSequences/smtp";
import { getSequenceError, clearSequenceError } from "../emailSequences/runner";

/**
 * Client-facing email sequences (em_* tables). Every route is owner-scoped to
 * req.user.id: there is no admin override and no userId in any request body.
 * Prefix: /api/email-sequences  (+ public /api/em/unsubscribe/:trackingId)
 */

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const MAX_ENROLL = 500;
const SEQ_TYPES = ["nurture", "upsell", "winback", "welcome", "launch", "promo", "post_purchase", "feedback", "referral", "webinar", "abandonment", "milestone"] as const;
const STATUSES = ["draft", "active", "paused", "archived"] as const;
const PROVIDERS = ["gmail", "outlook", "sendgrid", "mailgun", "ses", "smtp2go", "custom"] as const;

const optText = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
const optEmail = z.string().trim().max(254).optional().nullable().refine((v) => !v || EMAIL_RE.test(v), "Invalid email address").transform((v) => (v ? v : null));

const sequenceBody = z.object({
  name: z.string().trim().min(1, "name is required").max(120),
  type: z.enum(SEQ_TYPES).optional(),
  description: optText(1000),
  fromName: optText(120), fromEmail: optEmail, replyTo: optEmail,
});
const sequencePatch = sequenceBody.partial().extend({ status: z.enum(STATUSES).optional() });

const stepBody = z.object({
  subject: z.string().trim().min(1, "subject is required").max(300),
  previewText: optText(300),
  bodyHtml: z.string().trim().min(1, "body is required").max(200_000),
  bodyText: z.string().max(200_000).optional().nullable().transform((v) => (v ? v : null)),
  delayDays: z.number().int().min(0).max(365).default(0),
  delayHours: z.number().int().min(0).max(23).default(0),
});
const stepPatch = stepBody.partial();

const smtpBody = z.object({
  provider: z.enum(PROVIDERS).default("custom"),
  host: z.string().trim().min(1, "host is required").max(255),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean().default(false),
  username: z.string().trim().min(1, "username is required").max(320),
  password: z.string().max(1000).optional(), // omitted/empty on update = keep the stored one
  fromName: optText(120), fromEmail: optEmail, replyTo: optEmail,
  dailySendLimit: z.number().int().min(1).max(100_000).default(500),
  warmingEnabled: z.boolean().default(false),
});

const enrollBody = z.object({
  source: z.enum(["crm", "em"]),
  contactIds: z.array(z.string().min(1).max(64)).min(1, "Pick at least one contact").max(MAX_ENROLL, `At most ${MAX_ENROLL} contacts at a time`),
});

const publicSmtp = (c: any) => c ? {
  configured: true, verified: !!c.isVerified, provider: c.provider, host: c.host, port: c.port, secure: !!c.secure,
  username: c.username, hasPassword: !!c.password, fromName: c.fromName, fromEmail: c.fromEmail, replyTo: c.replyTo,
  dailySendLimit: c.dailySendLimit, warmingEnabled: !!c.warmingEnabled,
} : { configured: false, verified: false };

const param = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";
function bad(res: Response, parsed: { error: z.ZodError }) {
  return res.status(400).json({ message: parsed.error.issues[0]?.message || "Invalid request", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
}

export function registerEmailSequenceRoutes(
  app: Express,
  requireAuth: (req: Request, res: Response, next: any) => void,
  store: EmStore = drizzleEmStore,
) {
  const uid = (req: Request) => (req.user as any).id as string;
  const wrap = (fn: (req: Request, res: Response) => Promise<any>) => async (req: Request, res: Response) => {
    try { await fn(req, res); } catch (e: any) { console.error("[email-sequences]", safeError(e)); res.status(500).json({ message: "Something went wrong" }); }
  };
  const testHits = new Map<string, number[]>();

  // ── SMTP ─────────────────────────────────────────────────────────────────
  app.get("/api/email-sequences/smtp", requireAuth, wrap(async (req, res) => {
    res.json(publicSmtp(await store.getSmtp(uid(req))));
  }));

  app.put("/api/email-sequences/smtp", requireAuth, wrap(async (req, res) => {
    const parsed = smtpBody.safeParse(req.body);
    if (!parsed.success) return bad(res, parsed);
    const d = parsed.data;
    if (isDisallowedHostLiteral(d.host)) return res.status(400).json({ message: "That SMTP host is not allowed. Use your provider's public SMTP hostname." });
    const existing = await store.getSmtp(uid(req));
    if (!existing && !d.password) return res.status(400).json({ message: "password is required" });
    const passwordChanged = !!d.password;
    const changed = !existing || passwordChanged || existing.host !== d.host || existing.port !== d.port || !!existing.secure !== d.secure || existing.username !== d.username;
    const saved = await store.upsertSmtp(uid(req), {
      provider: d.provider, host: d.host, port: d.port, secure: d.secure, username: d.username,
      ...(passwordChanged ? { password: encryptToken(d.password!) } : {}),
      fromName: d.fromName, fromEmail: d.fromEmail, replyTo: d.replyTo,
      dailySendLimit: d.dailySendLimit, warmingEnabled: d.warmingEnabled,
      ...(changed ? { isVerified: false } : {}),
    });
    res.json(publicSmtp(saved));
  }));

  app.post("/api/email-sequences/smtp/test", requireAuth, wrap(async (req, res) => {
    const parsed = z.object({ to: z.string().trim().refine((v) => EMAIL_RE.test(v), "Enter a valid email address to send the test to") }).safeParse(req.body);
    if (!parsed.success) return bad(res, parsed);
    const smtp = await store.getSmtp(uid(req));
    if (!smtp) return res.status(409).json({ message: "Connect your SMTP first" });
    const hits = (testHits.get(uid(req)) ?? []).filter((t) => Date.now() - t < 60_000);
    if (hits.length >= 5) return res.status(429).json({ message: "Too many test sends. Try again in a minute." });
    testHits.set(uid(req), [...hits, Date.now()]);
    const from = fromAddress(smtp);
    if (!from) return res.status(400).json({ message: "Add a From email (or use an email address as your SMTP username) first" });
    try {
      const t = await getTransport(smtp);
      await t.sendMail({
        from: from.name ? { name: from.name, address: from.email } : from.email, to: parsed.data.to,
        subject: "Oravini SMTP test", text: "This is a test email confirming your SMTP settings work. No action is needed.",
      });
    } catch (e: any) {
      await store.setSmtpVerified(uid(req), false);
      return res.status(502).json({ ok: false, message: `Test send failed: ${safeError(e)}` });
    }
    await store.setSmtpVerified(uid(req), true);
    res.json({ ok: true, verified: true });
  }));

  // ── Sequences ────────────────────────────────────────────────────────────
  app.get("/api/email-sequences", requireAuth, wrap(async (req, res) => {
    const seqs = await store.listSequences(uid(req));
    const stats = await store.sendStats(uid(req), seqs.map((s) => s.id));
    const out = [];
    for (const s of seqs) {
      const steps = await store.listSteps(uid(req), s.id);
      out.push({ ...s, stepCount: steps.length, stats: stats.get(s.id), lastError: getSequenceError(s.id) });
    }
    res.json(out);
  }));

  app.post("/api/email-sequences", requireAuth, wrap(async (req, res) => {
    const parsed = sequenceBody.safeParse(req.body);
    if (!parsed.success) return bad(res, parsed);
    const seq = await store.createSequence(uid(req), { ...parsed.data, status: "draft" });
    res.status(201).json(seq);
  }));

  app.get("/api/email-sequences/contacts", requireAuth, wrap(async (req, res) => {
    const source = req.query.source === "em" ? "em" : "crm";
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const seqId = typeof req.query.sequenceId === "string" ? req.query.sequenceId : "";
    const enrolled = seqId && (await store.getSequence(uid(req), seqId)) ? await store.enrolledContactIds(uid(req), seqId) : new Set<string>();
    if (source === "em") {
      const rows = await store.listEmContacts(uid(req), q);
      return res.json({ source, contacts: rows.map((c) => ({
        id: c.id, source, email: c.email, name: [c.firstName, c.lastName].filter(Boolean).join(" "),
        enrolled: enrolled.has(c.id), eligible: c.subscribed && EMAIL_RE.test(c.email) && !enrolled.has(c.id),
        reason: !c.subscribed ? "unsubscribed" : enrolled.has(c.id) ? "already_enrolled" : !EMAIL_RE.test(c.email) ? "invalid_email" : undefined,
      })) });
    }
    const rows = await store.listCrmContacts(uid(req), q);
    // a CRM contact counts as enrolled when its email matches an enrolled em_contact
    const emByEmail = new Map<string, { id: string; subscribed: boolean }>();
    for (const e of await store.listEmContacts(uid(req))) emByEmail.set(e.email.toLowerCase(), { id: e.id, subscribed: e.subscribed });
    res.json({ source, contacts: rows.map((c) => {
      const em = c.email ? emByEmail.get(c.email.toLowerCase()) : undefined;
      const reason = c.archivedAt ? "archived" : c.doNotContact ? "do_not_contact" : !c.email ? "no_email" : !EMAIL_RE.test(c.email) ? "invalid_email"
        : em && !em.subscribed ? "unsubscribed" : em && enrolled.has(em.id) ? "already_enrolled" : undefined;
      return { id: c.id, source, email: c.email || "", name: [c.firstName, c.lastName].filter(Boolean).join(" "), enrolled: reason === "already_enrolled", eligible: !reason, reason };
    }) });
  }));

  app.get("/api/email-sequences/:id", requireAuth, wrap(async (req, res) => {
    const seq = await store.getSequence(uid(req), param(req.params.id));
    if (!seq) return res.status(404).json({ message: "Sequence not found" });
    const steps = await store.listSteps(uid(req), seq.id);
    const stats = (await store.sendStats(uid(req), [seq.id])).get(seq.id);
    res.json({ ...seq, steps, stats, lastError: getSequenceError(seq.id) });
  }));

  app.patch("/api/email-sequences/:id", requireAuth, wrap(async (req, res) => {
    const parsed = sequencePatch.safeParse(req.body);
    if (!parsed.success) return bad(res, parsed);
    const seq = await store.getSequence(uid(req), param(req.params.id));
    if (!seq) return res.status(404).json({ message: "Sequence not found" });
    if (parsed.data.status === "active" && seq.status !== "active") {
      const smtp = await store.getSmtp(uid(req));
      if (!smtp) return res.status(409).json({ code: "smtp_required", message: "Connect your SMTP first" });
      if (!smtp.isVerified) return res.status(409).json({ code: "smtp_unverified", message: "Send a test email to verify your SMTP before activating" });
      if ((await store.listSteps(uid(req), seq.id)).length === 0) return res.status(409).json({ code: "no_steps", message: "Add at least one step before activating" });
      if (!fromAddress(smtp, { fromName: parsed.data.fromName ?? seq.fromName, fromEmail: parsed.data.fromEmail ?? seq.fromEmail })) return res.status(409).json({ code: "no_from", message: "Set a From email on the sequence or in your SMTP settings" });
      clearSequenceError(seq.id);
    }
    res.json(await store.updateSequence(uid(req), seq.id, parsed.data as any));
  }));

  app.delete("/api/email-sequences/:id", requireAuth, wrap(async (req, res) => {
    const ok = await store.deleteSequence(uid(req), param(req.params.id));
    if (!ok) return res.status(404).json({ message: "Sequence not found" });
    res.json({ success: true });
  }));

  // ── Steps ────────────────────────────────────────────────────────────────
  app.post("/api/email-sequences/:id/steps/reorder", requireAuth, wrap(async (req, res) => {
    const parsed = z.object({ stepIds: z.array(z.string()).min(1) }).safeParse(req.body);
    if (!parsed.success) return bad(res, parsed);
    const seq = await store.getSequence(uid(req), param(req.params.id));
    if (!seq) return res.status(404).json({ message: "Sequence not found" });
    const steps = await store.listSteps(uid(req), seq.id);
    const ids = parsed.data.stepIds;
    if (ids.length !== steps.length || new Set(ids).size !== ids.length || !ids.every((i) => steps.some((s) => s.id === i))) {
      return res.status(400).json({ message: "stepIds must list every step of this sequence exactly once" });
    }
    if (await store.hasSentEmails(uid(req), seq.id)) return res.status(409).json({ message: "Steps can't be reordered after emails have been sent" });
    await store.reorderSteps(uid(req), seq.id, ids);
    res.json(await store.listSteps(uid(req), seq.id));
  }));

  app.post("/api/email-sequences/:id/steps", requireAuth, wrap(async (req, res) => {
    const parsed = stepBody.safeParse(req.body);
    if (!parsed.success) return bad(res, parsed);
    const seq = await store.getSequence(uid(req), param(req.params.id));
    if (!seq) return res.status(404).json({ message: "Sequence not found" });
    res.status(201).json(await store.createStep(uid(req), seq.id, parsed.data as any));
  }));

  app.patch("/api/email-sequences/:id/steps/:stepId", requireAuth, wrap(async (req, res) => {
    const parsed = stepPatch.safeParse(req.body);
    if (!parsed.success) return bad(res, parsed);
    const step = await store.updateStep(uid(req), param(req.params.id), param(req.params.stepId), parsed.data as any);
    if (!step) return res.status(404).json({ message: "Step not found" });
    res.json(step);
  }));

  app.delete("/api/email-sequences/:id/steps/:stepId", requireAuth, wrap(async (req, res) => {
    const ok = await store.deleteStep(uid(req), param(req.params.id), param(req.params.stepId));
    if (!ok) return res.status(404).json({ message: "Step not found" });
    res.json({ success: true });
  }));

  // ── Enrollment ───────────────────────────────────────────────────────────
  app.get("/api/email-sequences/:id/enrollments", requireAuth, wrap(async (req, res) => {
    const seq = await store.getSequence(uid(req), param(req.params.id));
    if (!seq) return res.status(404).json({ message: "Sequence not found" });
    const rows = await store.listEnrollments(uid(req), seq.id);
    res.json(rows.map((r) => ({ contactId: r.contact.id, email: r.contact.email, name: [r.contact.firstName, r.contact.lastName].filter(Boolean).join(" "), subscribed: r.contact.subscribed, sent: r.sent, pending: r.pending, failed: r.failed, total: r.total })));
  }));

  app.post("/api/email-sequences/:id/enroll", requireAuth, wrap(async (req, res) => {
    const parsed = enrollBody.safeParse(req.body);
    if (!parsed.success) return bad(res, parsed);
    const seq = await store.getSequence(uid(req), param(req.params.id));
    if (!seq) return res.status(404).json({ message: "Sequence not found" });
    if (seq.status === "archived") return res.status(409).json({ message: "Archived sequences can't take new contacts" });
    if ((await store.listSteps(uid(req), seq.id)).length === 0) return res.status(409).json({ message: "Add at least one step before enrolling contacts" });

    const ids = [...new Set(parsed.data.contactIds)];
    const enrolled = await store.enrolledContactIds(uid(req), seq.id);
    const skipped: { id: string; reason: string }[] = [];
    const toEnroll: string[] = [];
    const seenEmails = new Set<string>();

    if (parsed.data.source === "em") {
      const found = new Map((await store.getEmContacts(uid(req), ids)).map((c) => [c.id, c]));
      for (const id of ids) {
        const c = found.get(id);
        if (!c) skipped.push({ id, reason: "not_found" });
        else if (!EMAIL_RE.test(c.email)) skipped.push({ id, reason: "invalid_email" });
        else if (!c.subscribed) skipped.push({ id, reason: "unsubscribed" });
        else if (enrolled.has(c.id) || seenEmails.has(c.email.toLowerCase())) skipped.push({ id, reason: "already_enrolled" });
        else { seenEmails.add(c.email.toLowerCase()); toEnroll.push(c.id); }
      }
    } else {
      // The runner reads em_contacts (em_sends.contactId), so CRM contacts are copied into em_contacts on enrollment.
      const found = new Map((await store.getCrmContacts(uid(req), ids)).map((c) => [c.id, c]));
      for (const id of ids) {
        const c = found.get(id);
        const email = c?.email?.trim() || "";
        if (!c) { skipped.push({ id, reason: "not_found" }); continue; }
        if (c.archivedAt) { skipped.push({ id, reason: "archived" }); continue; }
        if (c.doNotContact) { skipped.push({ id, reason: "do_not_contact" }); continue; }
        if (!email) { skipped.push({ id, reason: "no_email" }); continue; }
        if (!EMAIL_RE.test(email)) { skipped.push({ id, reason: "invalid_email" }); continue; }
        if (seenEmails.has(email.toLowerCase())) { skipped.push({ id, reason: "already_enrolled" }); continue; }
        let em = await store.findEmContactByEmail(uid(req), email);
        if (em && !em.subscribed) { skipped.push({ id, reason: "unsubscribed" }); continue; }
        if (em && enrolled.has(em.id)) { skipped.push({ id, reason: "already_enrolled" }); continue; }
        if (!em) em = await store.createEmContact(uid(req), { email, firstName: c.firstName, lastName: c.lastName, phone: c.phone, source: "crm" });
        seenEmails.add(email.toLowerCase());
        toEnroll.push(em.id);
      }
    }
    const count = await store.enroll(uid(req), seq.id, toEnroll);
    res.json({ enrolled: count, skipped });
  }));

  app.post("/api/email-sequences/:id/retry-failed", requireAuth, wrap(async (req, res) => {
    const seq = await store.getSequence(uid(req), param(req.params.id));
    if (!seq) return res.status(404).json({ message: "Sequence not found" });
    const n = await store.retryFailed(uid(req), seq.id);
    clearSequenceError(seq.id);
    res.json({ retried: n });
  }));

  // ── Public unsubscribe (token = per-send random tracking id) ──────────────
  const unsub = async (req: Request, res: Response, html: boolean) => {
    try {
      const ok = await store.unsubscribeByTracking(param(req.params.trackingId));
      if (!html) return res.status(ok ? 200 : 404).json({ ok });
      res.status(ok ? 200 : 404).type("html").send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe</title><body style="font-family:system-ui;max-width:420px;margin:80px auto;padding:0 20px"><h2>${ok ? "You've been unsubscribed" : "Link not recognised"}</h2><p>${ok ? "You won't receive any more emails from this sequence." : "This unsubscribe link is invalid or has already been used."}</p></body>`);
    } catch (e) { res.status(500).json({ message: "Something went wrong" }); }
  };
  app.get("/api/em/unsubscribe/:trackingId", (req, res) => unsub(req, res, true));
  app.post("/api/em/unsubscribe/:trackingId", (req, res) => unsub(req, res, false));
}
