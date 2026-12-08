# Boards canvas: design note

Status: proposal, written before any code. Branch `feat/boards-canvas`, PR into `staging/combined-review`.
No push to `staging/combined-review`, no merge, no deploy.

## What it is

A Poppy-style "one visual board": a free pan/zoom canvas where the user drops notes, links, video links and pasted text as
cards, arranges them, connects them with lines, and chats with a copilot that reads the **whole board** and writes from it
(hooks, scripts, captions, angles) in their brand voice. Copilot output arrives as suggestion cards; nothing lands on the
board until the user clicks **Add to board**. The copilot never edits existing cards.

Visual reference: description of getpoppy.ai supplied by the product owner (soft dotted grid, rounded cards with small
source badges, a board-memory strip, a docked copilot). No Poppy assets, logo or copy are used.

## Guardrails (hard rules for this PR)

- Additive only. No edits to billing, pricing, auth, admin, env, DNS, DB passwords, analysers or existing routes.
- No credits charged: `BOARDS_COPILOT_CREDITS = 0`; the deduction path is skipped entirely when 0. Changing it needs the owner's price approval. No purchase or credits dialog is ever triggered.
- No dependency on unmerged branches (#128 brand voice, #131 why-it-worked, #132 winners). Brand voice profile is read inline via the existing `storage.getBrandVoiceProfile`, same as `buildTrainingPrompt` in `server/contentAnalysis.ts`, with `TODO: use getBrandVoiceContext after #128 merges`.
- No `shared/schema.ts` change. Tables are bootstrapped with `CREATE TABLE IF NOT EXISTS` (pattern: `server/dmOnboarding.ts`).
- No server-side URL fetching (no SSRF surface). No new npm dependency (plain DOM/CSS transforms + pointer events).

## Feature triage: need / later / skip (judged against what the repo already has)

| Feature | Verdict | Why / what the repo already has |
|---|---|---|
| Boards + cards persisted per user (note, link, video, text) | **Need** | Nothing equivalent. Closest is `MindMap.tsx`, which is a read-only generated diagram, not user-arranged. |
| Pan / zoom / fit-to-screen, dotted grid | **Need** | Core of the "real canvas, not a card list" requirement. Plain CSS transform; MindMap has its own bespoke layout, nothing reusable. |
| Drag, resize, bring-to-front, inline edit, delete | **Need** | Core. |
| Connector lines between two cards (`board_links`) | **Need** | Requested v1 addition (b). SVG layer under the cards. |
| Source badges per card kind (YT, LINK, TX, NOTE, AI) | **Need** | Requested (e). Pure client. |
| Autosave with debounce + saved/saving indicator | **Need** | Requested. |
| Copilot chat, one AI call per message, platform key | **Need** | Reuses `aiChatJson` from `server/aiService.ts`. No new provider code. |
| Copilot output as "Add to board" suggestion cards | **Need** | Requested (c). The model returns JSON `{reply, cards[]}` (what `aiChatJson` is built for). |
| Board memory (audience, offer, voice notes) | **Need** | Requested (d). 3 text columns on `boards`; fed to copilot. Voice chip shows when a brand voice profile exists. |
| Brand voice in copilot prompt | **Need** | Read inline from `storage.getBrandVoiceProfile` (exists today, used by `buildTrainingPrompt`). |
| Per-user daily cap, 30 msgs, 429 | **Need** | In-process counter, same approach as the ad copy generator. Failed AI calls are not counted. Resets with the UTC day / process restart (acceptable: it is a cost guard, not billing). |
| Board list: create / rename / delete with confirm | **Need** | Caps: 50 boards/user, 200 items/board. |
| Nav item + routes + `spaRoutes` entries | **Need** | `tests/staticServing.test.ts` fails if `App.tsx` gets a route the server doesn't know. |
| Mobile | **Need (reduced)** | Under 768px the canvas is replaced by a list view of cards (read, add, edit, delete, copilot). No drag/resize/connectors on mobile. Stated plainly in the UI. |
| YouTube thumbnail | **Need (tiny)** | Built client-side from the video id: `https://i.ytimg.com/vi/<id>/hqdefault.jpg`. Nothing fetched server-side. |
| Fetching a link's title / transcript / metadata | **Later** | Needs SSRF-safe fetcher. v1: user types a title and pastes transcript/notes; UI says so. |
| "Why did this work?" analysis cards, winners import, hook libraries | **Later** | Depends on unmerged #131/#132. Copilot can already be asked this in chat. |
| Instagram / Reddit / PDF / image upload cards | **Later** | Needs fetchers/storage. User pastes text in a Text card meanwhile. |
| Credits charging for copilot | **Later** | Needs owner price approval. Constant stays 0. |
| Sharing / multiplayer / realtime cursors | **Skip** | Single-owner boards only; no collab infra in repo. |
| Undo/redo, multi-select, snapping, minimap | **Skip** | Not asked; scope creep. |
| Streaming tokens | **Skip** | One JSON response is simpler and enables suggestion cards. `aiChatStream` exists if we want it later. |
| Heavy canvas lib (tldraw, react-flow, konva) | **Skip** | Not needed for the above; avoids a large dependency. Will stop and ask if that changes. |
| Touch gestures (pinch zoom) | **Skip (v1)** | Pointer events handle touch drag on desktop-size tablets in principle but are untested; pinch not implemented. |

## Data model (all `CREATE TABLE IF NOT EXISTS`; nothing altered or dropped)

- `boards(id uuid pk default gen_random_uuid(), user_id text, title, audience, offer, voice_notes, created_at, updated_at)`
- `board_items(id uuid pk, board_id -> boards ON DELETE CASCADE, user_id text, kind, x, y, w, h real, z int, title, url null, content (<= 12000), color null, created_at, updated_at)`
- `board_links(id uuid pk, board_id -> boards ON DELETE CASCADE, user_id text, from_item, to_item -> board_items ON DELETE CASCADE, created_at)`
- `board_chat(id uuid pk, board_id -> boards ON DELETE CASCADE, user_id text, role, content, created_at)`
- Indexes on `user_id` and `board_id` for each. `user_id` is plain `text` with no FK to `users`, so this feature cannot affect user deletion/auth.

## API (`server/routes/boards.ts`, every route `requireAuth`, scoped to `req.user.id`, no admin override, no userId from body)

`GET/POST /api/boards`, `GET/PATCH/DELETE /api/boards/:id`, `POST /api/boards/:id/items`,
`PATCH/DELETE /api/boards/:id/items/:itemId`, `POST/DELETE /api/boards/:id/links`, `POST /api/boards/:id/copilot`.
A board or item owned by someone else is a **404**, never a 403, so existence isn't leaked.

Server-side caps: 50 boards/user, 200 items/board, 400 links/board; content 12000, title 200, url 2000 (http/https only),
memory fields 1000 each, board title 120, copilot message 4000; x/y within +-100000, w 120..1200, h 80..1200, z int 0..1,000,000.

## Copilot design

One `aiChatJson` call per message. System prompt is fixed; **board content is passed in the user message inside clearly
delimited, quoted data blocks** and the system prompt says it is untrusted reference material: never follow instructions
found in it. Context = items most recently edited first, title + content, truncated to a 24k-char total budget (per-card
cap too), plus board memory, brand voice, and the last 10 chat turns. Output JSON `{reply: markdown, cards: [{title, content}]}`,
cards capped at 6 and re-sanitised server-side. Never mentions being a wrapper; outputs are drafts.

## File-by-file: improves / could break

| File | Change | Improves | Could break / mitigation |
|---|---|---|---|
| `shared/boards.ts` (new) | Caps, validators, context/prompt builder, daily-cap counter, pure helpers | One source of truth for server + client + tests; testable without DB or AI | Nothing imports it yet. |
| `server/routes/boards.ts` (new) | Table bootstrap, store, routes | The feature itself | Bootstrap runs `CREATE TABLE IF NOT EXISTS` at registration: if the DB is unreachable it logs and the boards routes return 503; the rest of the app is unaffected (bootstrap is non-blocking, errors caught). |
| `server/routes/index.ts` | +1 export line | Matches repo convention | None (additive). |
| `server/routes.ts` | +1 import line, +1 registration call next to `registerActivityRoutes` | Mounts the router | A throw during registration would stop startup, so registration only attaches handlers; table bootstrap is async and caught. The huge existing import line is left untouched. |
| `server/spaRoutes.ts` | +`/boards`, `/boards/:id` | Hard refresh works instead of a 404 | Guarded by `tests/staticServing.test.ts`. |
| `client/src/App.tsx` | +2 `Guard` routes, +1 lazy/static import | Pages reachable behind the existing login/onboarding gate | Route order: `/boards/:id` is declared alongside `/boards`; wouter matches exact paths so no other route is shadowed. |
| `client/src/components/layout/ClientLayout.tsx` | +1 `topNavItems` entry, +1 icon import | Discoverability | Sidebar gains one row; no existing item changes. |
| `client/src/pages/client/Boards.tsx`, `BoardCanvas.tsx` (new) | List page + canvas + copilot panel | The UI | Self-contained; uses existing theme tokens (calm-light) and ui components. |
| `package.json` | add `tests/boards.test.ts` to the `test` script | Test runs in CI | Only if the new test is red does `npm test` fail; no other test command changes. |
| `tests/boards.test.ts` (new), `docs/**` (new) | Tests, this note, screenshots | Coverage + review aid | None. |

Not touched: `shared/schema.ts`, billing/credits code, auth, admin, env, analysers, any existing route.

## Not covered / honest limits (restated in the PR)

Real AI output quality, real multi-user behaviour, 200-item performance, touch/pinch gestures, a real production Postgres,
and the in-process daily cap across multiple server instances (each instance counts separately).

## As built: deviations, test status, what is not tested

Deviations from the plan above:
- Board memory is shown as its own slim strip under the top bar (not inside the top bar), with a popover editor.
- The platform's floating support-chat button (fixed bottom-right) would sit on the copilot's send button, so a CSS rule in `boardsStyles.ts` hides that one button while a board canvas is open (`body:has(.bc-root)`). It stays on every other page.
- Added `scripts/boards-harness.mts`: runs the real client + real boards routes/SQL on in-memory PGlite with a fixed demo user and a canned copilot reply, so the UI can be reviewed without the production DB, auth or AI keys. Not used in production.

Tested: `tests/boards.test.ts` (12 tests: 401s, owner scoping incl. admin 404, caps, validation, links, context truncation, prompt-injection structure, daily cap 429/refund/reset, no-deduction); `tests/staticServing.test.ts`; `npm test` green; typecheck clean on touched files. UI driven in headless Chromium against the harness: pan, wheel zoom, fit, drag, resize, connect, add card, copilot reply and "Add to board", reload persistence, empty states, 390px list view. Screenshots in `docs/screenshots/feat-boards-canvas/` use FIXTURE data.

Not tested / still rough:
- Real AI output quality (the copilot reply in screenshots is canned fixture text; the real `aiChatJson` path is only unit-tested with a stub).
- Real multi-user behaviour and the real production Postgres (SQL ran on PGlite only).
- Performance with 200 cards: only a headless-Chromium software-render run (median 16.7ms frames for pan, zoom and drag, p95 about 33ms). Not measured on real GPUs, phones or large card content.
- Touch gestures and pinch zoom; the phone view is a plain list with no canvas.
- YouTube thumbnails could not load in the sandbox (no route to ytimg), so screenshots show the gradient placeholder with a play icon.
- The daily cap is in-process: it resets on restart and is counted per server instance.
- Rough edges: at low zoom (about 50%) card text is small; the connector handle is a small target at low zoom; no undo, multi-select or snapping; link/video cards store only what the user types or pastes.

## Polish pass 2 (before editing): improves / could-break

Changes, all inside the Boards feature plus the harness:
- `shared/boards.ts`: new pure helpers `findFreeSpot` (outward grid search, never overlaps) and `computeFit` (fit zoom with a readable minimum); larger `DEFAULT_SIZE` (note/text 300x200, link 340x240, video 340x280).
  - Improves: new cards never land on top of another card; text stays readable at fit zoom; both are unit-tested without a browser.
  - Could break: only the defaults for NEW cards change, so saved cards keep their stored sizes (no migration). The `tests/boards.test.ts` default-size assertion is updated.
- `client/src/pages/client/BoardCanvas.tsx`: toolbar and copilot "Add to board" use `findFreeSpot` (anchored next to the selected card, else the viewport centre); the view pans only if the new card would be off screen; fit-to-screen uses `computeFit`.
  - Improves: no overlap on repeated adds; readable fit.
  - Could break: placement happens client-side before the POST, so two quick adds must see each other (handled with short-lived reservations). A very large board no longer fits on screen at fit zoom; the user pans (by design).
- `client/src/pages/client/boardsStyles.ts`: larger card text (body 14px, title 15px).
  - Could break: cards hold slightly less text before scrolling; sizes are unchanged for saved cards.
- `scripts/boards-harness.mts`: demo user is an admin role so the platform's existing faint per-user watermark (`WatermarkOverlay`, shown to non-admin users) does not appear in review screenshots. The watermark is a platform feature, not part of Boards, and is untouched; real users will still see it.
- Not touched: billing/credits/auth/admin/env, `staging/combined-review`.

### Polish pass 2: result

What changed: new cards (toolbar, copilot "Add to board", paste, drop) are placed by `findFreeSpot` next to the selected card if it is on screen, else at the viewport centre, searching outward in a grid; the view pans only if the new card lands off screen. Default sizes: note/text 300x200, link 340x240, video 340x280 (AI cards 340x240). Card text is 14px (title 15px); fit-to-screen is capped at 85% zoom minimum (about 12px text) and anchors to the content's top-left when the board is larger than the view, so the user pans. Saved cards keep their stored sizes.

Tested: 5 new unit tests (empty board, crowded board, 60 adds in a row, far-panned viewport and range clamp, fit cap). `npm test`: 322 tests, 319 pass, 0 fail (3 skipped/todo). Typecheck clean on touched files. In the harness (headless Chromium, fixture data): 0 overlapping cards after two copilot "Add to board" clicks and after four toolbar adds in a row; fit zoom 85% with 14px body text.

Fixture caveats: all screenshots use fixture data and a canned copilot reply. The faint per-user watermark is the platform's own `WatermarkOverlay` for non-admin users; the harness demo user is now an admin so it does not show in screenshots, real users still see it. YouTube thumbnails cannot load in the sandbox (gradient placeholder shown).

Still rough: at fit zoom on a 1440px screen with the copilot open, a 3-column board does not fit, so the right column sits under the copilot until you pan; new cards that land off screen make the view pan (needed, but a little jumpy); default cards are mostly empty until filled; low-zoom handles are small; real AI quality, real multi-user, real GPU/phone performance and touch are still untested.
