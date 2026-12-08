import { and, asc, desc, eq, inArray, sql, ilike, or } from "drizzle-orm";
import { db } from "../storage";
import {
  emSequences, emSteps, emContacts, emSends, emSmtpConfigs, crmContacts,
  type EmSequence, type EmStep, type EmContact, type EmSend, type EmSmtpConfig, type CrmContact,
} from "@shared/schema";

/**
 * Data layer for client-facing email sequences (em_* tables). Every method that
 * takes a userId scopes the query to that owner. The interface exists so tests
 * can inject an in-memory implementation; production uses `drizzleEmStore`.
 */
export interface SendStats { pending: number; sent: number; failed: number; enrolled: number }

export interface RunnerGroup {
  sequence: EmSequence;
  smtp: EmSmtpConfig;
  contact: EmContact;
  /** sends for this (sequence, contact) with their step, ordered by step number */
  items: { send: EmSend; step: EmStep }[];
}

export interface EmStore {
  getSmtp(userId: string): Promise<EmSmtpConfig | undefined>;
  upsertSmtp(userId: string, data: Partial<EmSmtpConfig>): Promise<EmSmtpConfig>;
  setSmtpVerified(userId: string, verified: boolean): Promise<void>;

  listSequences(userId: string): Promise<EmSequence[]>;
  getSequence(userId: string, id: string): Promise<EmSequence | undefined>;
  createSequence(userId: string, data: Partial<EmSequence> & { name: string }): Promise<EmSequence>;
  updateSequence(userId: string, id: string, data: Partial<EmSequence>): Promise<EmSequence | undefined>;
  deleteSequence(userId: string, id: string): Promise<boolean>;

  listSteps(userId: string, sequenceId: string): Promise<EmStep[]>;
  createStep(userId: string, sequenceId: string, data: Partial<EmStep> & { subject: string; bodyHtml: string }): Promise<EmStep>;
  updateStep(userId: string, sequenceId: string, stepId: string, data: Partial<EmStep>): Promise<EmStep | undefined>;
  deleteStep(userId: string, sequenceId: string, stepId: string): Promise<boolean>;
  reorderSteps(userId: string, sequenceId: string, orderedIds: string[]): Promise<void>;
  hasSentEmails(userId: string, sequenceId: string): Promise<boolean>;

  sendStats(userId: string, sequenceIds: string[]): Promise<Map<string, SendStats>>;

  listEmContacts(userId: string, q?: string): Promise<EmContact[]>;
  listCrmContacts(userId: string, q?: string): Promise<CrmContact[]>;
  getEmContacts(userId: string, ids: string[]): Promise<EmContact[]>;
  getCrmContacts(userId: string, ids: string[]): Promise<CrmContact[]>;
  findEmContactByEmail(userId: string, email: string): Promise<EmContact | undefined>;
  createEmContact(userId: string, data: Partial<EmContact> & { email: string }): Promise<EmContact>;
  enrolledContactIds(userId: string, sequenceId: string): Promise<Set<string>>;
  enroll(userId: string, sequenceId: string, contactIds: string[]): Promise<number>;
  listEnrollments(userId: string, sequenceId: string): Promise<{ contact: EmContact; sent: number; pending: number; failed: number; total: number }[]>;
  retryFailed(userId: string, sequenceId: string): Promise<number>;

  // runner
  runnerGroups(): Promise<RunnerGroup[]>;
  countSentSince(userId: string, since: Date): Promise<number>;
  markSend(sendId: string, patch: Partial<EmSend>): Promise<void>;
  bumpSent(sequenceId: string): Promise<void>;
  unsubscribeByTracking(trackingId: string): Promise<boolean>;
}

const now = () => new Date();

export const drizzleEmStore: EmStore = {
  async getSmtp(userId) {
    const [r] = await db.select().from(emSmtpConfigs).where(eq(emSmtpConfigs.userId, userId));
    return r;
  },
  async upsertSmtp(userId, data) {
    const existing = await this.getSmtp(userId);
    if (existing) {
      const [r] = await db.update(emSmtpConfigs).set(data).where(eq(emSmtpConfigs.userId, userId)).returning();
      return r;
    }
    const [r] = await db.insert(emSmtpConfigs).values({ ...data, userId } as any).returning();
    return r;
  },
  async setSmtpVerified(userId, verified) {
    await db.update(emSmtpConfigs).set({ isVerified: verified }).where(eq(emSmtpConfigs.userId, userId));
  },

  listSequences: (userId) => db.select().from(emSequences).where(eq(emSequences.userId, userId)).orderBy(desc(emSequences.createdAt)),
  async getSequence(userId, id) {
    const [r] = await db.select().from(emSequences).where(and(eq(emSequences.id, id), eq(emSequences.userId, userId)));
    return r;
  },
  async createSequence(userId, data) {
    const [r] = await db.insert(emSequences).values({ ...data, userId } as any).returning();
    return r;
  },
  async updateSequence(userId, id, data) {
    const [r] = await db.update(emSequences).set({ ...data, updatedAt: now() })
      .where(and(eq(emSequences.id, id), eq(emSequences.userId, userId))).returning();
    return r;
  },
  async deleteSequence(userId, id) {
    const r = await db.delete(emSequences).where(and(eq(emSequences.id, id), eq(emSequences.userId, userId))).returning({ id: emSequences.id });
    return r.length > 0;
  },

  listSteps: (userId, sequenceId) =>
    db.select().from(emSteps).where(and(eq(emSteps.sequenceId, sequenceId), eq(emSteps.userId, userId))).orderBy(asc(emSteps.stepNumber)),
  async createStep(userId, sequenceId, data) {
    return db.transaction(async (tx) => {
      const [m] = await tx.select({ n: sql<number>`coalesce(max(${emSteps.stepNumber}), 0)` }).from(emSteps)
        .where(and(eq(emSteps.sequenceId, sequenceId), eq(emSteps.userId, userId)));
      const [step] = await tx.insert(emSteps).values({ ...data, userId, sequenceId, stepNumber: Number(m?.n ?? 0) + 1 } as any).returning();
      // contacts already enrolled get the new step appended, otherwise they would silently skip it
      const enrolled = await tx.selectDistinct({ contactId: emSends.contactId }).from(emSends)
        .innerJoin(emContacts, eq(emContacts.id, emSends.contactId))
        .where(and(eq(emSends.sequenceId, sequenceId), eq(emSends.userId, userId), eq(emContacts.subscribed, true)));
      if (enrolled.length) {
        await tx.insert(emSends).values(enrolled.map((e) => ({
          userId, sequenceId, stepId: step.id, contactId: e.contactId, status: "pending",
          trackingId: crypto.randomUUID().replace(/-/g, ""),
        })));
      }
      return step;
    });
  },
  async updateStep(userId, sequenceId, stepId, data) {
    const [r] = await db.update(emSteps).set(data)
      .where(and(eq(emSteps.id, stepId), eq(emSteps.sequenceId, sequenceId), eq(emSteps.userId, userId))).returning();
    return r;
  },
  async deleteStep(userId, sequenceId, stepId) {
    return db.transaction(async (tx) => {
      const del = await tx.delete(emSteps)
        .where(and(eq(emSteps.id, stepId), eq(emSteps.sequenceId, sequenceId), eq(emSteps.userId, userId))).returning({ id: emSteps.id });
      if (!del.length) return false;
      const rest = await tx.select().from(emSteps).where(and(eq(emSteps.sequenceId, sequenceId), eq(emSteps.userId, userId))).orderBy(asc(emSteps.stepNumber));
      for (let i = 0; i < rest.length; i++) {
        if (rest[i].stepNumber !== i + 1) await tx.update(emSteps).set({ stepNumber: i + 1 }).where(eq(emSteps.id, rest[i].id));
      }
      return true;
    });
  },
  async reorderSteps(userId, sequenceId, orderedIds) {
    await db.transaction(async (tx) => {
      for (let i = 0; i < orderedIds.length; i++) {
        await tx.update(emSteps).set({ stepNumber: i + 1 })
          .where(and(eq(emSteps.id, orderedIds[i]), eq(emSteps.sequenceId, sequenceId), eq(emSteps.userId, userId)));
      }
    });
  },
  async hasSentEmails(userId, sequenceId) {
    const r = await db.select({ id: emSends.id }).from(emSends)
      .where(and(eq(emSends.sequenceId, sequenceId), eq(emSends.userId, userId), eq(emSends.status, "sent"))).limit(1);
    return r.length > 0;
  },

  async sendStats(userId, sequenceIds) {
    const out = new Map<string, SendStats>();
    if (!sequenceIds.length) return out;
    const rows = await db.select({
      sequenceId: emSends.sequenceId, status: emSends.status, n: sql<number>`count(*)`, c: sql<number>`count(distinct ${emSends.contactId})`,
    }).from(emSends).where(and(eq(emSends.userId, userId), inArray(emSends.sequenceId, sequenceIds)))
      .groupBy(emSends.sequenceId, emSends.status);
    const enrolled = await db.select({ sequenceId: emSends.sequenceId, c: sql<number>`count(distinct ${emSends.contactId})` })
      .from(emSends).where(and(eq(emSends.userId, userId), inArray(emSends.sequenceId, sequenceIds))).groupBy(emSends.sequenceId);
    for (const id of sequenceIds) out.set(id, { pending: 0, sent: 0, failed: 0, enrolled: 0 });
    for (const r of rows) {
      const s = out.get(r.sequenceId)!;
      const n = Number(r.n);
      if (r.status === "pending") s.pending += n;
      else if (r.status === "failed") s.failed += n;
      else if (r.status !== "unsubscribed") s.sent += n; // sent|delivered|opened|clicked|bounced
    }
    for (const e of enrolled) out.get(e.sequenceId)!.enrolled = Number(e.c);
    return out;
  },

  listEmContacts(userId, q) {
    const cond = q ? and(eq(emContacts.userId, userId), or(ilike(emContacts.email, `%${q}%`), ilike(emContacts.firstName, `%${q}%`), ilike(emContacts.lastName, `%${q}%`)))
      : eq(emContacts.userId, userId);
    return db.select().from(emContacts).where(cond).orderBy(desc(emContacts.createdAt)).limit(200);
  },
  listCrmContacts(userId, q) {
    const own = eq(crmContacts.ownerId, userId);
    const cond = q ? and(own, or(ilike(crmContacts.email, `%${q}%`), ilike(crmContacts.firstName, `%${q}%`), ilike(crmContacts.lastName, `%${q}%`))) : own;
    return db.select().from(crmContacts).where(cond).orderBy(desc(crmContacts.createdAt)).limit(200);
  },
  async getEmContacts(userId, ids) {
    if (!ids.length) return [];
    return db.select().from(emContacts).where(and(eq(emContacts.userId, userId), inArray(emContacts.id, ids)));
  },
  async getCrmContacts(userId, ids) {
    if (!ids.length) return [];
    return db.select().from(crmContacts).where(and(eq(crmContacts.ownerId, userId), inArray(crmContacts.id, ids)));
  },
  async findEmContactByEmail(userId, email) {
    const [r] = await db.select().from(emContacts).where(and(eq(emContacts.userId, userId), sql`lower(${emContacts.email}) = ${email.toLowerCase()}`)).limit(1);
    return r;
  },
  async createEmContact(userId, data) {
    const [r] = await db.insert(emContacts).values({ ...data, userId } as any).returning();
    return r;
  },
  async enrolledContactIds(userId, sequenceId) {
    const r = await db.selectDistinct({ id: emSends.contactId }).from(emSends)
      .where(and(eq(emSends.userId, userId), eq(emSends.sequenceId, sequenceId)));
    return new Set(r.map((x) => x.id));
  },
  async enroll(userId, sequenceId, contactIds) {
    if (!contactIds.length) return 0;
    return db.transaction(async (tx) => {
      const steps = await tx.select().from(emSteps).where(and(eq(emSteps.sequenceId, sequenceId), eq(emSteps.userId, userId))).orderBy(asc(emSteps.stepNumber));
      const rows = contactIds.flatMap((contactId) => steps.map((s) => ({
        userId, sequenceId, stepId: s.id, contactId, status: "pending", trackingId: crypto.randomUUID().replace(/-/g, ""),
      })));
      if (rows.length) await tx.insert(emSends).values(rows);
      await tx.update(emSequences).set({ totalEnrolled: sql`${emSequences.totalEnrolled} + ${contactIds.length}`, updatedAt: now() })
        .where(and(eq(emSequences.id, sequenceId), eq(emSequences.userId, userId)));
      return contactIds.length;
    });
  },
  async listEnrollments(userId, sequenceId) {
    const rows = await db.select({ send: emSends, contact: emContacts }).from(emSends)
      .innerJoin(emContacts, eq(emContacts.id, emSends.contactId))
      .where(and(eq(emSends.userId, userId), eq(emSends.sequenceId, sequenceId)));
    const m = new Map<string, { contact: EmContact; sent: number; pending: number; failed: number; total: number }>();
    for (const { send, contact } of rows) {
      const e = m.get(contact.id) ?? { contact, sent: 0, pending: 0, failed: 0, total: 0 };
      e.total++;
      if (send.status === "pending") e.pending++; else if (send.status === "failed") e.failed++; else if (send.status !== "unsubscribed") e.sent++;
      m.set(contact.id, e);
    }
    return [...m.values()];
  },
  async retryFailed(userId, sequenceId) {
    const r = await db.update(emSends).set({ status: "pending" })
      .where(and(eq(emSends.userId, userId), eq(emSends.sequenceId, sequenceId), eq(emSends.status, "failed"))).returning({ id: emSends.id });
    return r.length;
  },

  async runnerGroups() {
    // Active sequences whose owner has a verified SMTP config and that still have something pending.
    const pendingSeq = db.selectDistinct({ id: emSends.sequenceId }).from(emSends).where(eq(emSends.status, "pending")).limit(500);
    const seqs = await db.select({ sequence: emSequences, smtp: emSmtpConfigs }).from(emSequences)
      .innerJoin(emSmtpConfigs, and(eq(emSmtpConfigs.userId, emSequences.userId), eq(emSmtpConfigs.isVerified, true)))
      .where(and(eq(emSequences.status, "active"), inArray(emSequences.id, pendingSeq)));
    const groups: RunnerGroup[] = [];
    for (const { sequence, smtp } of seqs) {
      const rows = await db.select({ send: emSends, step: emSteps, contact: emContacts }).from(emSends)
        .innerJoin(emSteps, eq(emSteps.id, emSends.stepId))
        .innerJoin(emContacts, eq(emContacts.id, emSends.contactId))
        .where(eq(emSends.sequenceId, sequence.id)).orderBy(asc(emSteps.stepNumber));
      const by = new Map<string, RunnerGroup>();
      for (const r of rows) {
        const g = by.get(r.contact.id) ?? { sequence, smtp, contact: r.contact, items: [] };
        g.items.push({ send: r.send, step: r.step });
        by.set(r.contact.id, g);
      }
      groups.push(...by.values());
    }
    return groups;
  },
  async countSentSince(userId, since) {
    const [r] = await db.select({ n: sql<number>`count(*)` }).from(emSends)
      .where(and(eq(emSends.userId, userId), sql`${emSends.sentAt} >= ${since}`));
    return Number(r?.n ?? 0);
  },
  async markSend(sendId, patch) { await db.update(emSends).set(patch).where(eq(emSends.id, sendId)); },
  async bumpSent(sequenceId) {
    await db.update(emSequences).set({ totalSent: sql`${emSequences.totalSent} + 1` }).where(eq(emSequences.id, sequenceId));
  },
  async unsubscribeByTracking(trackingId) {
    const [s] = await db.select().from(emSends).where(eq(emSends.trackingId, trackingId));
    if (!s) return false;
    await db.update(emContacts).set({ subscribed: false, unsubscribedAt: now() }).where(and(eq(emContacts.id, s.contactId), eq(emContacts.userId, s.userId)));
    await db.update(emSends).set({ status: "unsubscribed" })
      .where(and(eq(emSends.contactId, s.contactId), eq(emSends.userId, s.userId), eq(emSends.status, "pending")));
    return true;
  },
};
