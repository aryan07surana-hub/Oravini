# AI Setter: what Oravini needs vs does not need

Judged against what is already in the repo (AI Brain BYOK config, `/api/dm/ai-generate`, `dm_webhook_events`, `dm_leads` CRM, the manual Send DM composer, `/api/instagram/send-dm`) and the spec for this branch. Hard constraints: no auto-send, no billing/auth/webhook-send changes, no full thread sync.

| Feature | Verdict | Reason |
|---|---|---|
| Suggestion endpoint (2-3 JSON drafts, intent enum) | **Need** | `/api/dm/ai-generate` returns one free-text reply. Chips/pills need structured, validated drafts. This is the core of the feature. |
| Reuse AI Brain key, systemPrompt, voice, few-shot examples | **Need** | Already built and encrypted. Reuse avoids a second key store and keeps cost on the user's own key. |
| Inbox of recent inbound senders (from `dm_webhook_events`) | **Need** | It is the only conversation source we have. Without it the user must type sender IDs by hand. |
| Paste box for the thread | **Need** | Webhook events hold inbound text only, never the user's replies. Pasting is the only way to give the model both sides. |
| 24h window badge, unknown = outside, confirm dialog outside window | **Need** | Meta policy risk lands on the user's account. Cheap to compute from the last inbound `dm` event. |
| Pill click fills the existing composer (human sends) | **Need** | Keeps one send path, so "no auto-send" holds by construction. |
| `/choose` and `/verdict` capture (edit delta, verdict) | **Need** | Cheapest training signal. It also gives the accept/edit rate that says whether the setter is worth using. |
| Human takeover toggle + auto-pause on manual send | **Need** | Prevents drafts for a conversation the human has taken over. Done client-side after send, so the send route is untouched. |
| Unqualified lead guard | **Need** | A stated guardrail, and `dm_leads` already has the status. |
| Opted-out lead guard | **Need (small add)** | `dm_leads.is_opted_out` already exists. Suggesting replies to opted-out people is a compliance risk and costs one condition. |
| Per-suggestion log of sender_id + timestamp | **Need** | Free (it is the suggestions table) and enables rate limiting later. |
| Playbook form (business, offer, price, goal, rules, links) | **Need (stage 2)** | AI Brain has no structured business context. Needed for qualify/book-call drafts to be on-offer. |
| Training tab (draft vs sent, verdict buttons, stats) | **Need (stage 2)** | Surfaces the signal from `/choose` and `/verdict`. Without a view the data is dead weight. |
| Playground (user plays lead, simulated) | **Need (stage 2)** | Lets the user test the playbook with no real lead and no send. Low risk because it stores nothing. |
| Inbox + thread helper endpoints (`/inbox`, `/thread`) | **Need** | Not in the spec's endpoint list but the UI cannot list senders or load context without them. Read-only. |
| Admin-only `clientId` passthrough | **Need (changed)** | Existing `/api/dm` routes trust any `clientId`. The new routes honour it only for admins to avoid cross-account reads. |
| Server-side rate limiting on `/suggest` | **Later** | Spec says only to log for later. Each call spends the user's own key, so the blast radius is small. Add once usage data exists. |
| Auto-learning from verdicts (weekly pass, feed edits back into prompt) | **Later** | Needs enough labelled rows first. Out of scope per spec. |
| Edit-delta similarity score (beyond "edited or not") | **Later** | Edited/as-is is enough for accept rate. Word-level highlight is UI only. |
| Pulling the user's own sent messages into the thread | **Later** | Needs Meta conversation read/sync, which is not available. Paste box covers it. |
| Per-lead voice/intent overrides | **Later** | Not needed until training data shows which intents miss. |
| Auto-send / Away Mode / idle timers | **Skip** | Violates the core rule (human reviews and sends). Out of scope. |
| Rate-limited send queue, broadcast or bulk setter use | **Skip** | Bulk use is a guardrail violation and a Meta policy risk. |
| Team lead share, multi-seat review | **Skip** | No team model in the DM module. Out of scope. |
| Full DM thread sync | **Skip** | Not available from Meta with current scopes. UI states the limit instead. |
| Oravini-hosted AI / credits / paid tier | **Skip** | BYOK is the model. Billing is off-limits for this change. |
| New DB tables in `shared/schema.ts` + drizzle push | **Skip** | The `dmOnboarding` bootstrap pattern (`CREATE TABLE IF NOT EXISTS`) avoids a migration step. |
| Model picker per user | **Skip** | The AI Brain already fixes provider/model. A second setting would drift from it. |
