# Oravini Screen Recorder (Chrome extension)

Loom-style recorder for Oravini. Record a tab, window or full screen with optional camera bubble and mic; on stop the share link (`/watch-video/:id`) is copied instantly while the file uploads in the background. Auth is a **Bearer token** (a `chrome-extension://` origin can't use the site's session cookies).

Manifest V3. No dependencies, no bundler. Lives entirely in `/extension`; no app code is touched.

## Features
- Popup mirrors the web recorder's sidebar popover: **Screen / Screen + Camera / Camera only**, mic toggle, Start, and recent recordings (with Copy link). "Screen" can capture a Tab, Window or whole Screen.
- Countdown (off / 3 / 5 s), then floating on-page controls: **pause, resume, stop** with timer.
- **Camera bubble** (same options as the web recorder): circle / rounded / square / full-width strip, S / M / L, mirror toggle, draggable (the full strip pins to the bottom). Switch any of it *while recording* from the camera button on the control bar, or beforehand in the popup. Choices and position persist.
- Stop -> link copied immediately; upload continues in the background with progress, retries (4 with backoff), and the recording is kept in IndexedDB until it succeeds (resumes after browser restart).

## Auth and API contract
The extension talks only to these endpoints (server side is built in a separate PR; the extension makes no server changes):

| Step | Request | Notes |
|---|---|---|
| Sign in | `POST /api/extension/token` `{email, password}` | Response (verified against `server/routes.ts` on main): `{ token, expiresAt, user }`; 30-day stateless token, stored in `chrome.storage.local`. |
| List | `GET /api/screen-recordings` | `Authorization: Bearer <token>` |
| Instant link | `POST /api/screen-recordings/draft` `{title}` -> `{id}` | Bearer. Added in web-recorder PR #117. Link = `<base>/watch-video/<id>`. |
| Upload | `POST /api/screen-recordings/:id/upload` multipart `video`, `title`, `duration` | Bearer. Added in PR #117. Fills the draft behind the link. |

No cookies are sent. A `401` clears the token and the popup returns to the sign-in form. The server's CORS must allow the `Authorization` header from `chrome-extension://` origins (the current `allowedHeaders` already does). Because the draft/upload endpoints come from PR #117, this PR needs #117 and the token PR deployed to work end to end.

**API base URL** is configurable in the popup (gear): default `https://oravini.com`; any other origin triggers a Chrome host-permission prompt, and changing it signs you out (tokens are per server).

## Install (load unpacked)
```bash
cd extension
npm run build        # or: node scripts/build.mjs
```
Then `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `extension/dist`. Pin the Oravini icon. Open the popup and sign in with your Oravini email and password.

First time you enable camera/mic, a small tab asks for permission once.


## Package
`npm run build` also writes `extension/oravini-extension-<version>.zip` (contents of `dist/`, manifest at the zip root) — upload that to the Web Store. Bump `version` in `src/manifest.json` for each release. Regenerate icons with `npm run icons` (needs Python + Pillow).

## Chrome Web Store checklist
- [ ] Developer account ($5 one-time) and 2-step verification on.
- [ ] Bump `version`; run `npm run build`; test the zip by unzipping and loading unpacked.
- [ ] Listing: name, short description (≤132 chars), detailed description, category *Productivity*.
- [ ] Assets: 128×128 icon (included), ≥1 screenshot 1280×800 (up to 5), small promo tile 440×280 (add yourself; none are bundled).
- [ ] Privacy policy URL (required: the extension handles screen/camera/mic and sends recordings to oravini.com).
- [ ] Privacy tab: single-purpose statement; justify each permission:
  - `tabCapture`, `desktopCapture` – record the chosen tab/window/screen
  - `offscreen` – MediaRecorder + upload outside the service worker
  - `storage` – settings and recent list; `tabs`/`activeTab` – find the tab to record and show controls
  - `clipboardWrite` – copy share link
  - host `oravini.com` – sign in and upload with the user's token; content script on `http(s)://*/*` – draws the on-page controls/camera bubble (no page data is read or sent)
  - optional hosts – only if the user sets a custom Oravini address
- [ ] Data-use disclosures: handles *website content / user activity* (recordings); not sold, only sent to Oravini for the user.
- [ ] Declare no remote code (none is used).
- [ ] Submit for review; broad content-script match + capture permissions typically mean a longer review.

## Known limitations
- Chrome can't capture `chrome://` pages in Tab mode; use Window/Screen.
- In Tab mode the control bar and camera bubble are part of the page and so appear in the recording; in Screen/Window mode they appear when that page is on screen.
- Until the upload finishes, the watch page shows the server's "processing" state. Recordings over the server's upload limit are rejected.
- Password sign-in only (no SSO/OAuth accounts without a password) — follows the token contract.
- Output is WebM (what the existing web recorder uploads).
