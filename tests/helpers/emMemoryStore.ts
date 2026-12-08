import type { EmStore, RunnerGroup, SendStats } from "../../server/emailSequences/store";

let n = 0;
const id = () => `id${++n}`;

/** In-memory EmStore used by tests. Mirrors the owner scoping of the drizzle store. */
export function createMemoryStore() {
  const d = {
    smtp: [] as any[], seqs: [] as any[], steps: [] as any[], emContacts: [] as any[], sends: [] as any[], crm: [] as any[],
  };
  const store: EmStore = {
    async getSmtp(u) { return d.smtp.find((x) => x.userId === u); },
    async upsertSmtp(u, data) {
      let r = d.smtp.find((x) => x.userId === u);
      if (!r) { r = { id: id(), userId: u, isVerified: false, dailySendLimit: 500, warmingEnabled: false, createdAt: new Date(), ...data }; d.smtp.push(r); } else Object.assign(r, data);
      return r;
    },
    async setSmtpVerified(u, v) { const r = d.smtp.find((x) => x.userId === u); if (r) r.isVerified = v; },
    async listSequences(u) { return d.seqs.filter((x) => x.userId === u); },
    async getSequence(u, i) { return d.seqs.find((x) => x.id === i && x.userId === u); },
    async createSequence(u, data) { const r = { id: id(), userId: u, status: "draft", type: "nurture", totalEnrolled: 0, totalSent: 0, createdAt: new Date(), ...data }; d.seqs.push(r); return r as any; },
    async updateSequence(u, i, data) { const r = d.seqs.find((x) => x.id === i && x.userId === u); if (r) Object.assign(r, data); return r; },
    async deleteSequence(u, i) {
      const k = d.seqs.findIndex((x) => x.id === i && x.userId === u); if (k < 0) return false;
      d.seqs.splice(k, 1); d.steps = d.steps.filter((s) => s.sequenceId !== i); d.sends = d.sends.filter((s) => s.sequenceId !== i); return true;
    },
    async listSteps(u, s) { return d.steps.filter((x) => x.sequenceId === s && x.userId === u).sort((a, b) => a.stepNumber - b.stepNumber); },
    async createStep(u, s, data) {
      const mine = d.steps.filter((x) => x.sequenceId === s);
      const step = { id: id(), userId: u, sequenceId: s, stepNumber: mine.length ? Math.max(...mine.map((m) => m.stepNumber)) + 1 : 1, ...data };
      d.steps.push(step);
      const contacts = new Set(d.sends.filter((x) => x.sequenceId === s).map((x) => x.contactId));
      for (const c of contacts) if (d.emContacts.find((e) => e.id === c)?.subscribed) d.sends.push({ id: id(), userId: u, sequenceId: s, stepId: step.id, contactId: c, status: "pending", trackingId: id(), createdAt: new Date(), sentAt: null });
      return step as any;
    },
    async updateStep(u, s, i, data) { const r = d.steps.find((x) => x.id === i && x.sequenceId === s && x.userId === u); if (r) Object.assign(r, data); return r; },
    async deleteStep(u, s, i) {
      const k = d.steps.findIndex((x) => x.id === i && x.sequenceId === s && x.userId === u); if (k < 0) return false;
      d.steps.splice(k, 1); d.sends = d.sends.filter((x) => x.stepId !== i);
      d.steps.filter((x) => x.sequenceId === s).sort((a, b) => a.stepNumber - b.stepNumber).forEach((x, j) => { x.stepNumber = j + 1; });
      return true;
    },
    async reorderSteps(u, s, ids) { ids.forEach((i, j) => { const r = d.steps.find((x) => x.id === i && x.sequenceId === s && x.userId === u); if (r) r.stepNumber = j + 1; }); },
    async hasSentEmails(u, s) { return d.sends.some((x) => x.sequenceId === s && x.userId === u && x.status === "sent"); },
    async sendStats(u, ids) {
      const m = new Map<string, SendStats>();
      for (const s of ids) {
        const rows = d.sends.filter((x) => x.sequenceId === s && x.userId === u);
        m.set(s, { pending: rows.filter((x) => x.status === "pending").length, failed: rows.filter((x) => x.status === "failed").length, sent: rows.filter((x) => x.status === "sent").length, enrolled: new Set(rows.map((x) => x.contactId)).size });
      }
      return m;
    },
    async listEmContacts(u, q) { return d.emContacts.filter((x) => x.userId === u && (!q || x.email.includes(q))); },
    async listCrmContacts(u, q) { return d.crm.filter((x) => x.ownerId === u && (!q || (x.email || "").includes(q))); },
    async getEmContacts(u, ids) { return d.emContacts.filter((x) => x.userId === u && ids.includes(x.id)); },
    async getCrmContacts(u, ids) { return d.crm.filter((x) => x.ownerId === u && ids.includes(x.id)); },
    async findEmContactByEmail(u, e) { return d.emContacts.find((x) => x.userId === u && x.email.toLowerCase() === e.toLowerCase()); },
    async createEmContact(u, data) { const r = { id: id(), userId: u, subscribed: true, createdAt: new Date(), ...data }; d.emContacts.push(r); return r as any; },
    async enrolledContactIds(u, s) { return new Set(d.sends.filter((x) => x.sequenceId === s && x.userId === u).map((x) => x.contactId)); },
    async enroll(u, s, ids) {
      const steps = d.steps.filter((x) => x.sequenceId === s && x.userId === u);
      for (const c of ids) for (const st of steps) d.sends.push({ id: id(), userId: u, sequenceId: s, stepId: st.id, contactId: c, status: "pending", trackingId: id(), createdAt: new Date(), sentAt: null });
      return ids.length;
    },
    async listEnrollments(u, s) {
      const out: any[] = [];
      for (const c of new Set(d.sends.filter((x) => x.sequenceId === s && x.userId === u).map((x) => x.contactId))) {
        const rows = d.sends.filter((x) => x.sequenceId === s && x.contactId === c);
        out.push({ contact: d.emContacts.find((e) => e.id === c), sent: rows.filter((x) => x.status === "sent").length, pending: rows.filter((x) => x.status === "pending").length, failed: rows.filter((x) => x.status === "failed").length, total: rows.length });
      }
      return out;
    },
    async retryFailed(u, s) { const rows = d.sends.filter((x) => x.sequenceId === s && x.userId === u && x.status === "failed"); rows.forEach((x) => { x.status = "pending"; }); return rows.length; },
    async runnerGroups() {
      const groups: RunnerGroup[] = [];
      for (const seq of d.seqs.filter((x) => x.status === "active")) {
        const smtp = d.smtp.find((x) => x.userId === seq.userId && x.isVerified);
        if (!smtp) continue;
        const byContact = new Map<string, RunnerGroup>();
        for (const send of d.sends.filter((x) => x.sequenceId === seq.id)) {
          const step = d.steps.find((x) => x.id === send.stepId); const contact = d.emContacts.find((x) => x.id === send.contactId);
          if (!step || !contact) continue;
          const g = byContact.get(contact.id) ?? { sequence: seq, smtp, contact, items: [] };
          g.items.push({ send, step }); byContact.set(contact.id, g);
        }
        for (const g of byContact.values()) { g.items.sort((a, b) => a.step.stepNumber - b.step.stepNumber); groups.push(g); }
      }
      return groups;
    },
    async countSentSince(u, since) { return d.sends.filter((x) => x.userId === u && x.sentAt && x.sentAt >= since).length; },
    async markSend(i, patch) { Object.assign(d.sends.find((x) => x.id === i)!, patch); },
    async bumpSent(s) { const r = d.seqs.find((x) => x.id === s); if (r) r.totalSent++; },
    async unsubscribeByTracking(t) {
      const s = d.sends.find((x) => x.trackingId === t); if (!s) return false;
      const c = d.emContacts.find((x) => x.id === s.contactId); if (c) { c.subscribed = false; c.unsubscribedAt = new Date(); }
      d.sends.filter((x) => x.contactId === s.contactId && x.status === "pending").forEach((x) => { x.status = "unsubscribed"; });
      return true;
    },
  };
  return { store, data: d };
}
