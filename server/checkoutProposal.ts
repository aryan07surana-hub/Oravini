// Oravi (the in-app chatbot) can PROPOSE a checkout link. It never creates one.
// The model writes one line: CHECKOUT_PROPOSAL: {json}. We parse and validate it here, strip it from
// the visible reply, and send the clean fields to the browser as a confirmation card. Creating the link
// happens only when the user presses Confirm, through the normal POST /api/whop-platform/checkouts route,
// which enforces the $1-$5,000 limit and the 1.5% fee on the server.
import { z } from "zod";

export const PROPOSAL_MIN_USD = 1;
export const PROPOSAL_MAX_USD = 5000;
const MARKER = /\n?CHECKOUT_PROPOSAL:\s*(\{.*\})\s*$/m;

const schema = z.object({
  title: z.string().trim().min(2).max(80),
  price: z.number().finite().min(PROPOSAL_MIN_USD).max(PROPOSAL_MAX_USD),
  redirectUrl: z.union([z.string().trim().max(500).url().refine((u) => /^https:\/\//i.test(u)), z.literal(""), z.null()]).optional(),
});
export type CheckoutProposal = { title: string; price: number; redirectUrl: string };

export function extractCheckoutProposal(raw: string): { reply: string; proposal: CheckoutProposal | null; rejected: boolean } {
  const m = raw.match(MARKER);
  if (!m || m.index === undefined) return { reply: raw, proposal: null, rejected: raw.includes("CHECKOUT_PROPOSAL:") };
  const reply = (raw.slice(0, m.index) + raw.slice(m.index + m[0].length)).trim();
  let parsed: unknown;
  try { parsed = JSON.parse(m[1]); } catch { return { reply, proposal: null, rejected: true }; }
  const r = schema.safeParse(parsed);
  if (!r.success) return { reply, proposal: null, rejected: true };
  const price = Math.round(r.data.price * 100) / 100;
  return { reply, proposal: { title: r.data.title, price, redirectUrl: r.data.redirectUrl || "" }, rejected: false };
}

export const CHECKOUT_PROMPT = `

━━ CREATING CHECKOUT LINKS (Oravini Payments) ━━
Users can ask you to create a payment / checkout link. You cannot create it yourself. You propose it and the user confirms with a button.
Rules:
- Needed: a product name (2-80 characters) and a one-time price in US dollars from $1 to $5,000. Optional: a thank-you page (https link) to send buyers to after they pay. Ask only for what is missing, in one short message.
- If the price is outside $1-$5,000 or in another currency, say so and ask for a valid price. Links are one-time payments only, no subscriptions.
- Once you have the name and price, reply in one or two short lines stating the name, price and that Oravini takes 1.5% of all payments, then tell them to press Confirm below. Then on a NEW line write exactly: CHECKOUT_PROPOSAL: followed by one JSON object like {"title":"VIP coaching call","price":97,"redirectUrl":""}
- Never say the link was created. Never put the JSON in your sentence. Never write CHECKOUT_PROPOSAL unless the user clearly asked for a link and gave the details. They must also connect their own Whop account on the Oravini Payments page before buyers can pay.`;
