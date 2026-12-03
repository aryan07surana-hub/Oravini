import { normalizePhone } from "./auditFlow/content";
/** Phone for accounts that signed up without one (Google/Facebook, older accounts). */
export function resolvePhoneUpdate(body: any): { ok: true; phone: string } | { ok: false; message: string } {
  const phone = normalizePhone(String(body?.phone ?? "").trim());
  return phone ? { ok: true, phone } : { ok: false, message: "Enter a valid phone number with country code" };
}
