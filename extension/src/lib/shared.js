// Shared helpers (ES module) used by the service worker, popup and offscreen document.
export const DEFAULT_BASE = "https://oravini.com";

export const DEFAULT_SETTINGS = {
  baseUrl: DEFAULT_BASE,
  source: "tab",        // "tab" | "window" | "screen"
  camera: false,
  mic: true,
  bubbleShape: "circle", // "circle" | "square" | "rectangle"
  bubbleSize: "medium",  // "small" | "medium" | "large"
  bubbleMirror: true,
  countdown: 3,         // seconds, 0 disables
};

export async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  const s = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  s.baseUrl = (s.baseUrl || DEFAULT_BASE).replace(/\/+$/, "");
  return s;
}

export async function saveSettings(patch) {
  const cur = await getSettings();
  await chrome.storage.local.set({ settings: { ...cur, ...patch } });
}

// Same format the web app uses: `${origin}/watch-video/${id}`
export const watchUrl = (baseUrl, id) => `${baseUrl.replace(/\/+$/, "")}/watch-video/${id}`;

// Placeholder shown until the real file is uploaded. The server requires a non-empty videoUrl.
export const PLACEHOLDER_VIDEO_URL = "/uploads/oravini-extension-processing.webm";

export async function getRecordings() {
  const { recordings } = await chrome.storage.local.get("recordings");
  return recordings || [];
}

// Serialised read-modify-write so concurrent progress events don't clobber each other.
let chain = Promise.resolve();
export function updateRecordings(fn) {
  chain = chain.then(async () => {
    const list = await getRecordings();
    const next = fn(list) || list;
    await chrome.storage.local.set({ recordings: next.slice(0, 25) });
    return next;
  }).catch(() => {});
  return chain;
}
