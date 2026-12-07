// Shared helpers (ES module) used by the service worker, popup and offscreen document.
export const DEFAULT_BASE = "https://oravini.com";

export const DEFAULT_SETTINGS = {
  baseUrl: DEFAULT_BASE,   // configurable API base (staging / self-hosted)
  mode: "screen_cam",      // "screen" | "screen_cam" | "cam_only"  (same as the web recorder popover)
  source: "tab",           // what "Screen" captures: "tab" | "window" | "screen"
  mic: true,
  countdown: 3,            // seconds, 0 disables
  bubbleShape: "circle",   // "circle" | "rounded" | "square" | "full"
  bubbleSize: "md",        // "sm" | "md" | "lg"
  bubbleMirror: true,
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

// Same link format as the web app.
export const watchUrl = (baseUrl, id) => `${baseUrl.replace(/\/+$/, "")}/watch-video/${id}`;

// ───────── Bearer-token auth (chrome-extension:// origins can't use the site's cookies) ─────────
// Contract (built server-side in a separate PR):
//   POST /api/extension/token  { email, password }  ->  { token, expiresAt, user:{id,name,email} }   (verified against origin/main server/routes.ts)
//   then every /api/screen-recordings request carries  Authorization: Bearer <token>
export async function getToken() { const { auth } = await chrome.storage.local.get("auth"); return auth?.token || null; }
export async function getAuth() { const { auth } = await chrome.storage.local.get("auth"); return auth || null; }
export const clearAuth = () => chrome.storage.local.remove("auth");

export async function login(email, password) {
  const { baseUrl } = await getSettings();
  let r;
  try {
    r = await fetch(`${baseUrl}/api/extension/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  } catch { throw new Error("Can't reach Oravini. Check the address in settings and your connection."); }
  const data = await r.json().catch(() => ({}));
  const token = data.token || data.accessToken || data.access_token;
  if (!r.ok || !token) throw new Error(data.message || (r.status === 401 ? "Wrong email or password." : `Sign-in failed (${r.status}).`));
  await chrome.storage.local.set({ auth: { token, email: data.user?.email || email, expiresAt: data.expiresAt || null } });
  return true;
}

export class AuthError extends Error { constructor() { super("NOT_SIGNED_IN"); } }

// fetch with the Bearer token. A 401 clears the stored token and throws AuthError.
export async function apiFetch(path, init = {}) {
  const [{ baseUrl }, token] = await Promise.all([getSettings(), getToken()]);
  if (!token) throw new AuthError();
  const r = await fetch(baseUrl + path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` } });
  if (r.status === 401) { await clearAuth(); throw new AuthError(); }
  return r;
}

export async function getRecordings() { const { recordings } = await chrome.storage.local.get("recordings"); return recordings || []; }
// Serialised read-modify-write so concurrent progress events don't clobber each other.
let chain = Promise.resolve();
export function updateRecordings(fn) {
  chain = chain.then(async () => {
    const next = fn(await getRecordings()) || (await getRecordings());
    await chrome.storage.local.set({ recordings: next.slice(0, 25) });
    return next;
  }).catch(() => {});
  return chain;
}
