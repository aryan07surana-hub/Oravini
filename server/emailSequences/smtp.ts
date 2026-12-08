import dns from "node:dns/promises";
import net from "node:net";
import type { EmSmtpConfig } from "@shared/schema";
import { decryptToken } from "../security/tokenEncryption";

export interface MailTransport {
  sendMail(opts: Record<string, any>): Promise<unknown>;
}
export type TransportFactory = (smtp: EmSmtpConfig) => Promise<MailTransport>;

/** Literal-host check only (no DNS). Blocks loopback/private/link-local so a client cannot aim our server at internal services. */
export function isDisallowedHostLiteral(hostRaw: string): boolean {
  const host = hostRaw.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true;
  return isPrivateAddress(host);
}

export function isPrivateAddress(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (v === 6) {
    const l = ip.toLowerCase();
    return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80") || l.startsWith("::ffff:127.") || l.startsWith("::ffff:10.") || l.startsWith("::ffff:192.168.");
  }
  return false;
}

/** Default factory: resolves DNS first and refuses private addresses, then builds a real nodemailer transport. */
export const nodemailerFactory: TransportFactory = async (smtp) => {
  const host = smtp.host || "";
  if (isDisallowedHostLiteral(host)) throw new Error("SMTP host is not allowed");
  if (!net.isIP(host)) {
    const addrs = await dns.lookup(host, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new Error("SMTP host resolves to a private address");
  }
  const nodemailer = await import("nodemailer");
  return nodemailer.default.createTransport({
    host, port: smtp.port ?? 587, secure: !!smtp.secure,
    auth: smtp.username ? { user: smtp.username, pass: decryptToken(smtp.password || "") } : undefined,
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
  });
};

let factory: TransportFactory = nodemailerFactory;
/** Tests (and the stub-mode dev harness) swap in a transport that never touches the network. */
export function setTransportFactory(f: TransportFactory | null) { factory = f ?? nodemailerFactory; }
export const getTransport: TransportFactory = (smtp) => factory(smtp);

export function fromAddress(smtp: EmSmtpConfig, seq?: { fromName?: string | null; fromEmail?: string | null }): { name: string; email: string } | null {
  const email = (seq?.fromEmail || smtp.fromEmail || smtp.username || "").trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return null;
  const name = (seq?.fromName || smtp.fromName || "").replace(/["\r\n<>]/g, "").trim();
  return { name, email };
}

export function safeError(e: any): string {
  return String(e?.message || e || "Unknown error").replace(/[\r\n]+/g, " ").slice(0, 300);
}
export function isAuthError(e: any): boolean {
  return e?.code === "EAUTH" || e?.responseCode === 535 || e?.responseCode === 534;
}
