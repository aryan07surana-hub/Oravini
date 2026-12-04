import { normalizePhone } from "./auditFlow/content";

/** Contact details from the last onboarding step. Phone is required: from the form or already on the account. */
export function resolveOnboardingContact(body: any, existingPhone?: string | null):
  { ok: true; phone: string; name: string } | { ok: false; message: string } {
  const given = String(body?.contactPhone ?? "").trim();
  const phone = given ? normalizePhone(given) : normalizePhone(existingPhone);
  if (!phone) return { ok: false, message: given ? "Enter a valid phone number with country code" : "Please add a phone number so our team can reach you" };
  const name = typeof body?.contactName === "string" ? body.contactName.replace(/\s+/g, " ").trim().slice(0, 100) : "";
  return { ok: true, phone, name };
}
