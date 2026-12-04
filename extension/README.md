# Oravini Screen Recorder (Chrome extension)

Loom-style recorder for Oravini. Record a tab, window or full screen with optional camera bubble and mic; on stop the share link (`/watch-video/:id`) is copied instantly while the file uploads in the background to `POST /api/screen-recordings/upload` using your existing Oravini login cookies.

Manifest V3. No dependencies, no bundler. Lives entirely in `/extension`; no app code is touched.

## Features
- Sources: **Tab**, **Window**, **Screen** (tab audio / system audio when the browser provides it) + optional **mic** (mixed in).
- Countdown (off / 3 / 5 s), then floating on-page controls: **pause, resume, stop** with timer.
- **Camera bubble** (like Loom): circle / rounded square / wide rectangle, small / medium / large, mirror toggle, drag anywhere. Shape, size and mirror can be changed *while recording* from the camera button on the control bar (or beforehand in the popup). Settings and position persist.
- Stop → link created and copied immediately; upload runs in the background with progress, retry (4 attempts w/ backoff), and the recording is kept in IndexedDB until the upload succeeds (resumes after browser restart).
- Popup: Start button, source/camera/mic settings, recent recordings with **Copy link**, upload status + Retry.

## How the instant link works
`/watch-video/:id` needs a server row id, and the upload endpoint only creates the row *after* the whole file arrives. Using only existing endpoints, the extension therefore:
1. `POST /api/video-events` with a placeholder `videoUrl` → id → link copied (valid immediately).
2. `POST /api/screen-recordings/upload` the real file.
3. `PATCH /api/video-events/:id` with the real `videoUrl`, then `DELETE /api/video-events/:id` the duplicate row created by step 2 (the file is kept).

Until step 3 finishes, viewers opening the link see an unavailable video. A cleaner server-side "reserve id then upload into it" endpoint would remove steps 1/3 — a suggested follow-up (not done here by design).

## Install (load unpacked)
```bash
cd extension
npm run build        # or: node scripts/build.mjs
```
Then `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `extension/dist`. Pin the Oravini icon. Sign in to Oravini in a normal tab first.

First time you enable camera/mic, a small tab asks for permission once.

Self-hosted/staging: popup → ⚙ → "Oravini address" (Chrome asks for access to that origin). The server already allows `chrome-extension://` origins with credentials for `/api`.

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
  - host `oravini.com` – upload with the user's session; content script on `http(s)://*/*` – draws the on-page controls/camera bubble (no page data is read or sent)
  - optional hosts – only if the user sets a custom Oravini address
- [ ] Data-use disclosures: handles *website content / user activity* (recordings); not sold, only sent to Oravini for the user.
- [ ] Declare no remote code (none is used).
- [ ] Submit for review; broad content-script match + capture permissions typically mean a longer review.

## Known limitations
- Chrome can't capture `chrome://` pages in Tab mode; use Window/Screen.
- In Tab mode the control bar and camera bubble are part of the page and so appear in the recording; in Screen/Window mode they appear when that page is on screen.
- Placeholder window described above; recordings > 1 GB are rejected by the server's upload limit.
- Output is WebM (what the existing web recorder uploads).
