import { getSettings, watchUrl, PLACEHOLDER_VIDEO_URL, updateRecordings, getRecordings } from "./lib/shared.js";

// ───────── recording state (persisted so it survives service-worker restarts) ─────────
const IDLE = { status: "idle" };
async function getState() { const { rec } = await chrome.storage.local.get("rec"); return rec || IDLE; }
async function setState(rec) { await chrome.storage.local.set({ rec }); }

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["USER_MEDIA", "CLIPBOARD", "BLOBS"],
    justification: "Record the captured stream, copy the share link and upload the recording in the background.",
  });
}
const toOffscreen = async (msg) => { await ensureOffscreen(); return chrome.runtime.sendMessage({ target: "offscreen", ...msg }); };

async function api(path, init = {}) {
  const { baseUrl } = await getSettings();
  return fetch(baseUrl + path, { credentials: "include", ...init });
}

// ───────── UI broadcast to the page the user is looking at ─────────
async function pushUi(tabId) {
  const state = await getState();
  const send = (id) => chrome.tabs.sendMessage(id, { type: "ui", state }).catch(() => {});
  if (tabId) return send(tabId);
  const tabs = await chrome.tabs.query({ active: true });
  tabs.forEach((t) => t.id && send(t.id));
}
async function clearAllUi() {
  const tabs = await chrome.tabs.query({});
  tabs.forEach((t) => t.id && chrome.tabs.sendMessage(t.id, { type: "ui", state: IDLE }).catch(() => {}));
}
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const s = await getState();
  if (s.status === "recording" || s.status === "paused") pushUi(tabId);
});
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.status !== "complete") return;
  const s = await getState();
  if (s.status === "recording" || s.status === "paused") pushUi(tabId);
});
function badge(text, color = "#2563EB") {
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color });
}

// ───────── start ─────────
async function startRecording({ tabId }) {
  const cur = await getState();
  if (cur.status !== "idle") throw new Error("Already recording");
  const settings = await getSettings();
  const tab = tabId ? await chrome.tabs.get(tabId) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (!tab) throw new Error("No active tab");

  // Must be signed in, otherwise we cannot create a share link.
  const me = await api("/api/auth/me").catch(() => null);
  if (!me || !me.ok) throw new Error("NOT_SIGNED_IN");

  let streamId;
  if (settings.source === "tab") {
    if (/^(chrome|edge|about|chrome-extension):/.test(tab.url || "")) throw new Error("This page can't be captured. Open a normal website tab or pick Window/Screen.");
    streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
  } else {
    const types = settings.source === "window" ? ["window"] : ["screen"];
    streamId = await new Promise((resolve) => chrome.desktopCapture.chooseDesktopMedia([...types, "audio"], tab, (id) => resolve(id || null)));
    if (!streamId) throw new Error("CANCELLED");
  }

  const prep = await toOffscreen({ type: "prepare", streamId, source: settings.source, mic: settings.mic });
  if (!prep?.ok) throw new Error(prep?.error || "Could not start capture");

  const state = { status: "countdown", tabId: tab.id, countdown: settings.countdown, camera: settings.camera, source: settings.source };
  await setState(state);
  await pushUi(tab.id);
  for (let n = settings.countdown; n > 0; n--) {
    await setState({ ...state, status: "countdown", count: n });
    badge(String(n), "#F59E0B");
    await pushUi();
    await new Promise((r) => setTimeout(r, 1000));
    if ((await getState()).status !== "countdown") return; // cancelled
  }
  const r = await toOffscreen({ type: "start" });
  if (!r?.ok) { await resetAll(); throw new Error(r?.error || "Recorder failed to start"); }
  await setState({ ...state, status: "recording", startedAt: Date.now(), pausedMs: 0 });
  badge("REC", "#DC2626");
  await pushUi();
}

async function resetAll() {
  await setState(IDLE);
  badge("");
  await clearAllUi();
  await toOffscreen({ type: "discard" }).catch(() => {});
}

async function pause() {
  const s = await getState(); if (s.status !== "recording") return;
  await toOffscreen({ type: "pause" });
  await setState({ ...s, status: "paused", pausedAt: Date.now() });
  badge("II", "#F59E0B"); pushUi();
}
async function resume() {
  const s = await getState(); if (s.status !== "paused") return;
  await toOffscreen({ type: "resume" });
  await setState({ ...s, status: "recording", pausedAt: undefined, pausedMs: (s.pausedMs || 0) + (Date.now() - s.pausedAt) });
  badge("REC", "#DC2626"); pushUi();
}

// ───────── stop → instant link → background upload ─────────
async function stopRecording() {
  const s = await getState();
  if (s.status === "countdown") { await resetAll(); return { cancelled: true }; }
  if (s.status !== "recording" && s.status !== "paused") return { error: "Not recording" };
  const elapsed = Math.max(1, Math.round(((s.status === "paused" ? s.pausedAt : Date.now()) - s.startedAt - (s.pausedMs || 0)) / 1000));
  await setState(IDLE); badge(""); clearAllUi();

  const res = await toOffscreen({ type: "stop" });   // blob is persisted to IndexedDB before this resolves
  if (!res?.ok) return { error: res?.error || "Recording failed" };
  const settings = await getSettings();
  const title = `Recording ${new Date().toLocaleString()}`;

  // The share id only exists once the server has a row. Create the row first (placeholder URL),
  // so the link is valid immediately; the real file is swapped in when the upload finishes.
  let id = null;
  try {
    const r = await api("/api/video-events", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, videoUrl: PLACEHOLDER_VIDEO_URL, videoType: "screen_recording", category: "Screen Recording", duration: elapsed, allowDownload: true, isPublic: false, showOraviniWatermark: false }),
    });
    if (r.ok) id = (await r.json()).id;
  } catch {}

  const link = id ? watchUrl(settings.baseUrl, id) : null;
  const item = { key: res.key, id, link, title, createdAt: Date.now(), duration: elapsed, size: res.size, status: "uploading", progress: 0 };
  await updateRecordings((l) => [item, ...l]);
  if (link) await toOffscreen({ type: "copy", text: link }).catch(() => {});
  badge(""); 
  toOffscreen({ type: "upload", key: res.key }); // fire and forget
  return { link, key: res.key, error: link ? undefined : "Saved locally. Link will be created when you're back online/signed in — open the extension to retry." };
}

// Called by the offscreen doc when an upload settles.
async function retryUpload(key) {
  const list = await getRecordings();
  const it = list.find((x) => x.key === key); if (!it) return;
  const settings = await getSettings();
  if (!it.id) { // link was never created: create it now
    try {
      const r = await api("/api/video-events", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: it.title, videoUrl: PLACEHOLDER_VIDEO_URL, videoType: "screen_recording", category: "Screen Recording", duration: it.duration, allowDownload: true, isPublic: false, showOraviniWatermark: false }) });
      if (r.ok) { const id = (await r.json()).id; await updateRecordings((l) => l.map((x) => x.key === key ? { ...x, id, link: watchUrl(settings.baseUrl, id) } : x)); }
    } catch {}
  }
  await updateRecordings((l) => l.map((x) => x.key === key ? { ...x, status: "uploading", progress: 0, error: undefined } : x));
  toOffscreen({ type: "upload", key });
}

// ───────── messages ─────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.target === "offscreen") return; // not for us
  (async () => {
    switch (msg.type) {
      case "start": await startRecording({ tabId: msg.tabId }); return { ok: true };
      case "pause": await pause(); return { ok: true };
      case "resume": await resume(); return { ok: true };
      case "stop": return stopRecording();
      case "get-state": return getState();
      case "retry": await retryUpload(msg.key); return { ok: true };
      case "upload-progress":
        await updateRecordings((l) => l.map((x) => x.key === msg.key ? { ...x, progress: msg.progress, status: "uploading" } : x)); return;
      case "upload-done":
        await updateRecordings((l) => l.map((x) => x.key === msg.key ? { ...x, status: "done", progress: 100, error: undefined } : x)); return;
      case "upload-failed":
        await updateRecordings((l) => l.map((x) => x.key === msg.key ? { ...x, status: "error", error: msg.error } : x)); return;
      case "capture-ended": { // user hit the browser's native "Stop sharing"
        const s = await getState();
        if (s.status === "recording" || s.status === "paused") return stopRecording();
        return;
      }
      case "open-popup-hint": return;
    }
  })().then(sendResponse).catch((e) => sendResponse({ error: e.message || String(e) }));
  return true;
});

// Resume interrupted uploads after browser restart.
chrome.runtime.onStartup.addListener(async () => {
  await setState(IDLE);
  for (const it of await getRecordings()) if (it.status === "uploading") retryUpload(it.key);
});
chrome.runtime.onInstalled.addListener(() => setState(IDLE));
