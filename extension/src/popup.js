import { getSettings, saveSettings, getRecordings, DEFAULT_BASE } from "./lib/shared.js";
const $ = (id) => document.getElementById(id);
let settings;

async function init() {
  settings = await getSettings();
  document.querySelectorAll("#source button").forEach((b) => { b.classList.toggle("on", b.dataset.v === settings.source); b.onclick = async () => { await saveSettings({ source: b.dataset.v }); init(); }; });
  $("camera").checked = settings.camera; $("mic").checked = settings.mic;
  $("bubbleOpts").hidden = !settings.camera;
  for (const [id, key] of [["shape", "bubbleShape"], ["size", "bubbleSize"]]) document.querySelectorAll(`#${id} button`).forEach((b) => { b.classList.toggle("on", b.dataset.v === settings[key]); b.onclick = async () => { await saveSettings({ [key]: b.dataset.v }); init(); }; });
  $("mirror").checked = settings.bubbleMirror; $("mirror").onchange = (e) => saveSettings({ bubbleMirror: e.target.checked });
  $("camera").onchange = (e) => { saveSettings({ camera: e.target.checked }); $("bubbleOpts").hidden = !e.target.checked; };
  $("mic").onchange = (e) => saveSettings({ mic: e.target.checked });
  $("countdown").value = String(settings.countdown); $("baseUrl").value = settings.baseUrl;
  $("library").href = settings.baseUrl + "/screen-recorder";
  $("library").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: settings.baseUrl + "/screen-recorder" }); };
  const st = await chrome.runtime.sendMessage({ type: "get-state" });
  const busy = st && st.status !== "idle";
  $("live").hidden = !busy; $("start").hidden = busy;
  fetch(settings.baseUrl + "/api/auth/me", { credentials: "include" }).then((r) => { $("auth").hidden = r.ok; }).catch(() => {});
  $("signin").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: settings.baseUrl + "/login" }); };
  renderList();
}

function showErr(m) { $("err").hidden = !m; $("err").textContent = m || ""; }

$("gear").onclick = () => { $("settings").hidden = !$("settings").hidden; };
$("save").onclick = async () => {
  let base = ($("baseUrl").value || DEFAULT_BASE).trim().replace(/\/+$/, "");
  try {
    const u = new URL(base);
    if (!/^https:\/\/(www\.)?oravini\.com$/.test(base)) {
      const ok = await chrome.permissions.request({ origins: [u.origin + "/*"] });
      if (!ok) return showErr("Permission to reach that address was denied.");
    }
    await saveSettings({ baseUrl: u.origin, countdown: Number($("countdown").value) });
    $("settings").hidden = true; showErr(""); init();
  } catch { showErr("Enter a valid address, e.g. https://oravini.com"); }
};

$("start").onclick = async () => {
  showErr("");
  const s = await getSettings();
  if (s.camera || s.mic) { // one-time camera/mic grant for the extension origin
    const need = [];
    for (const [flag, name, key] of [[s.camera, "camera", "cam"], [s.mic, "microphone", "mic"]]) {
      if (!flag) continue;
      const p = await navigator.permissions.query({ name }).catch(() => null);
      if (!p || p.state !== "granted") need.push(key);
    }
    if (need.length) { chrome.tabs.create({ url: chrome.runtime.getURL("permissions.html?" + need.join("&")) }); return; }
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  $("start").disabled = true;
  const res = await chrome.runtime.sendMessage({ type: "start", tabId: tab?.id });
  $("start").disabled = false;
  if (res?.error === "NOT_SIGNED_IN") return ($("auth").hidden = false);
  if (res?.error && res.error !== "CANCELLED") return showErr(res.error);
  if (!res?.error) window.close();
};
$("stopbtn").onclick = async () => { const r = await chrome.runtime.sendMessage({ type: "stop" }); if (r?.error) showErr(r.error); init(); };

async function renderList() {
  const list = await getRecordings(), ul = $("list");
  if (!list.length) return;
  ul.innerHTML = "";
  for (const r of list) {
    const li = document.createElement("li");
    const status = r.status === "uploading" ? `Uploading ${r.progress || 0}%` : r.status === "error" ? `Upload failed: ${r.error || ""}` : "Uploaded";
    li.innerHTML = `<div class="meta"><b></b><small></small>${r.status === "uploading" ? `<div class="bar"><i style="width:${r.progress || 0}%"></i></div>` : ""}</div>`;
    li.querySelector("b").textContent = r.title; li.querySelector("small").textContent = `${new Date(r.createdAt).toLocaleTimeString()} · ${status}`;
    if (r.status === "error") { const b = document.createElement("button"); b.textContent = "Retry"; b.onclick = () => chrome.runtime.sendMessage({ type: "retry", key: r.key }); li.append(b); }
    if (r.link) { const b = document.createElement("button"); b.className = "copy"; b.textContent = "Copy link"; b.onclick = async () => { await navigator.clipboard.writeText(r.link); b.textContent = "Copied ✓"; setTimeout(() => (b.textContent = "Copy link"), 1500); }; li.append(b); }
    ul.append(li);
  }
}
chrome.storage.onChanged.addListener((c) => { if (c.recordings) renderList(); });
init();
