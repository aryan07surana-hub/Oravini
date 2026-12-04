import { getSettings, saveSettings, getAuth, clearAuth, login, apiFetch, AuthError, getRecordings, watchUrl, DEFAULT_BASE } from "./lib/shared.js";
const $ = (id) => document.getElementById(id);
let settings, serverList = [];

const showErr = (m) => { $("err").hidden = !m; $("err").textContent = m || ""; };
const wantsCam = (s) => s.mode !== "screen";

async function init() {
  settings = await getSettings();
  const auth = await getAuth();
  $("login").hidden = !!auth; $("main").hidden = !auth; $("signout").hidden = !auth; $("who").textContent = auth?.email || "";
  $("library").href = "#"; $("library").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: settings.baseUrl + "/screen-recorder" }); };
  $("countdown").value = String(settings.countdown); $("baseUrl").value = settings.baseUrl;
  if (!auth) { $("list").innerHTML = ""; $("recentH").hidden = true; return; }

  document.querySelectorAll("#modes button").forEach((b) => { b.classList.toggle("on", b.dataset.v === settings.mode); b.onclick = async () => { await saveSettings({ mode: b.dataset.v }); init(); }; });
  $("source").hidden = settings.mode === "cam_only";
  document.querySelectorAll("#source button").forEach((b) => { b.classList.toggle("on", b.dataset.v === settings.source); b.onclick = async () => { await saveSettings({ source: b.dataset.v }); init(); }; });
  $("mic").checked = settings.mic; $("micLabel").textContent = settings.mic ? "Microphone on" : "Microphone off";
  $("mic").onchange = async (e) => { await saveSettings({ mic: e.target.checked }); $("micLabel").textContent = e.target.checked ? "Microphone on" : "Microphone off"; };
  $("bubbleOpts").hidden = settings.mode !== "screen_cam";
  for (const [id, key] of [["shape", "bubbleShape"], ["size", "bubbleSize"]]) document.querySelectorAll(`#${id} button`).forEach((b) => { b.classList.toggle("on", b.dataset.v === settings[key]); b.onclick = async () => { await saveSettings({ [key]: b.dataset.v }); init(); }; });
  $("mirror").checked = settings.bubbleMirror; $("mirror").onchange = (e) => saveSettings({ bubbleMirror: e.target.checked });

  const st = await chrome.runtime.sendMessage({ type: "get-state" });
  const busy = st && st.status !== "idle";
  $("live").hidden = !busy; $("start").hidden = busy;
  renderList();
  loadServerList();
}

// Recent recordings from GET /api/screen-recordings (Bearer)
async function loadServerList() {
  try {
    const r = await apiFetch("/api/screen-recordings");
    if (r.ok) { serverList = (await r.json()).slice(0, 8); renderList(); }
  } catch (e) { if (e instanceof AuthError) init(); }
}

$("login").onsubmit = async (e) => {
  e.preventDefault(); showErr(""); $("loginBtn").disabled = true;
  try { await login($("email").value.trim(), $("password").value); $("password").value = ""; await init(); }
  catch (err) { showErr(err.message); }
  $("loginBtn").disabled = false;
};
$("signout").onclick = async () => { await clearAuth(); $("settings").hidden = true; serverList = []; init(); };
$("gear").onclick = () => { $("settings").hidden = !$("settings").hidden; };
$("save").onclick = async () => {
  const base = ($("baseUrl").value || DEFAULT_BASE).trim().replace(/\/+$/, "");
  try {
    const u = new URL(base);
    if (!/^https:\/\/(www\.)?oravini\.com$/.test(u.origin)) {
      const ok = await chrome.permissions.request({ origins: [u.origin + "/*"] });
      if (!ok) return showErr("Permission to reach that address was denied.");
    }
    const changed = u.origin !== settings.baseUrl;
    await saveSettings({ baseUrl: u.origin, countdown: Number($("countdown").value) });
    if (changed) await clearAuth(); // a token is only valid for the server that issued it
    $("settings").hidden = true; showErr(""); init();
  } catch { showErr("Enter a valid address, e.g. https://oravini.com"); }
};

$("start").onclick = async () => {
  showErr("");
  const s = await getSettings();
  const need = [];
  for (const [flag, name, key] of [[wantsCam(s), "camera", "cam"], [s.mic, "microphone", "mic"]]) {
    if (!flag) continue; // one-time camera/mic grant for the extension origin
    const p = await navigator.permissions.query({ name }).catch(() => null);
    if (!p || p.state !== "granted") need.push(key);
  }
  if (need.length) { chrome.tabs.create({ url: chrome.runtime.getURL("permissions.html?" + need.join("&")) }); return; }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  $("start").disabled = true;
  const res = await chrome.runtime.sendMessage({ type: "start", tabId: tab?.id });
  $("start").disabled = false;
  if (res?.error === "NOT_SIGNED_IN") { await clearAuth(); return init(); }
  if (res?.error && res.error !== "CANCELLED") return showErr(res.error);
  if (!res?.error) window.close();
};
$("stopbtn").onclick = async () => { const r = await chrome.runtime.sendMessage({ type: "stop" }); if (r?.error) showErr(r.error); init(); };

async function renderList() {
  const local = await getRecordings(), ul = $("list");
  const ids = new Set(local.map((r) => r.id));
  const items = [...local.slice(0, 5), ...serverList.filter((s) => !ids.has(s.id)).map((s) => ({ id: s.id, title: s.title, createdAt: new Date(s.createdAt).getTime(), link: watchUrl(settings.baseUrl, s.id), status: s.videoUrl ? "done" : "processing" }))].slice(0, 6);
  $("recentH").hidden = !items.length; ul.innerHTML = "";
  for (const r of items) {
    const li = document.createElement("li");
    const status = r.status === "uploading" ? `Uploading ${r.progress || 0}%` : r.status === "error" ? `Upload failed: ${r.error || ""}` : r.status === "processing" ? "Processing" : "Ready";
    li.innerHTML = `<div class="meta"><b></b><small></small>${r.status === "uploading" ? `<div class="bar"><i style="width:${r.progress || 0}%"></i></div>` : ""}</div>`;
    li.querySelector("b").textContent = r.title; li.querySelector("small").textContent = `${new Date(r.createdAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })} · ${status}`;
    if (r.status === "error" && r.key) { const b = document.createElement("button"); b.textContent = "Retry"; b.onclick = () => chrome.runtime.sendMessage({ type: "retry", key: r.key }); li.append(b); }
    if (r.link) { const b = document.createElement("button"); b.className = "copy"; b.textContent = "Copy link"; b.onclick = async () => { await navigator.clipboard.writeText(r.link); b.textContent = "Copied ✓"; setTimeout(() => (b.textContent = "Copy link"), 1500); }; li.append(b); }
    ul.append(li);
  }
}
chrome.storage.onChanged.addListener((c) => { if (c.recordings) renderList(); if (c.auth) init(); });
init();
