import { getSettings, getToken } from "./lib/shared.js";

// ───────── IndexedDB blob store (so a crash / offline stop never loses a recording) ─────────
const dbp = new Promise((res, rej) => {
  const r = indexedDB.open("oravini-recordings", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("blobs");
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const idb = async (mode, fn) => { const db = await dbp; return new Promise((res, rej) => { const t = db.transaction("blobs", mode); const rq = fn(t.objectStore("blobs")); t.oncomplete = () => res(rq.result); t.onerror = () => rej(t.error); }); };
const putBlob = (k, v) => idb("readwrite", (s) => s.put(v, k));
const getBlob = (k) => idb("readonly", (s) => s.get(k));
const delBlob = (k) => idb("readwrite", (s) => s.delete(k));

// ───────── capture ─────────
let rec = null, chunks = [], streams = [], audioCtx = null, startedAt = 0;

function cleanup() {
  streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
  streams = []; chunks = []; rec = null;
  if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
}

async function prepare({ streamId, source, mode, mic }) {
  cleanup();
  const src = source === "tab" ? "tab" : "desktop";
  const mandatory = { chromeMediaSource: src, chromeMediaSourceId: streamId };
  let display;
  if (mode === "cam_only") { // camera is the recording itself
    display = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: 30 }, audio: false });
  } else try {
    display = await navigator.mediaDevices.getUserMedia({ audio: { mandatory }, video: { mandatory: { ...mandatory, maxFrameRate: 30 } } });
  } catch {
    // System audio isn't available for every window/screen share: fall back to video only.
    display = await navigator.mediaDevices.getUserMedia({ video: { mandatory: { ...mandatory, maxFrameRate: 30 } } });
  }
  streams.push(display);

  audioCtx = new AudioContext();
  const dest = audioCtx.createMediaStreamDestination();
  let hasAudio = false;
  if (display.getAudioTracks().length) {
    const s = audioCtx.createMediaStreamSource(new MediaStream(display.getAudioTracks()));
    s.connect(dest);
    if (src === "tab") s.connect(audioCtx.destination); // tabCapture mutes the tab; keep it audible for the user
    hasAudio = true;
  }
  if (mic) {
    try {
      const m = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streams.push(m);
      audioCtx.createMediaStreamSource(m).connect(dest);
      hasAudio = true;
    } catch (e) { console.warn("mic unavailable", e); }
  }
  const tracks = [...display.getVideoTracks(), ...(hasAudio ? dest.stream.getAudioTracks() : [])];
  const out = new MediaStream(tracks);
  const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
  rec = new MediaRecorder(out, { mimeType, videoBitsPerSecond: 4_000_000 });
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  display.getVideoTracks()[0].addEventListener("ended", () => chrome.runtime.sendMessage({ type: "capture-ended" }));
}

function stop() {
  return new Promise((resolve, reject) => {
    if (!rec || rec.state === "inactive") return reject(new Error("Nothing is being recorded"));
    rec.onstop = async () => {
      try {
        const blob = new Blob(chunks, { type: "video/webm" });
        const key = `rec-${Date.now()}`;
        await putBlob(key, blob);
        cleanup();
        resolve({ ok: true, key, size: blob.size });
      } catch (e) { reject(e); }
    };
    rec.stop();
  });
}

// ───────── upload (XHR for progress; Bearer token) ─────────
const running = new Set();
function xhr(method, url, body, onProgress, token) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open(method, url);
    x.setRequestHeader("Authorization", `Bearer ${token}`); // cookies are unusable from a chrome-extension:// origin
    if (onProgress) x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve(x.responseText ? JSON.parse(x.responseText) : {}) : reject(Object.assign(new Error(x.status === 401 ? "Signed out — sign in to Oravini in the extension, then retry" : `Server error ${x.status}`), { status: x.status })));
    x.onerror = () => reject(new Error("Network error"));
    x.send(body);
  });
}

async function upload(key) {
  if (running.has(key)) return; running.add(key);
  try {
    const { baseUrl } = await getSettings();
    const { recordings } = await chrome.storage.local.get("recordings");
    const item = (recordings || []).find((r) => r.key === key);
    const blob = await getBlob(key);
    if (!item || !blob) throw new Error("Recording not found locally");
    if (!item.id) throw new Error("No share link yet — press Retry");
    let lastErr;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const token = await getToken();
        if (!token) throw Object.assign(new Error("Signed out — sign in to Oravini in the extension, then retry"), { status: 401 });
        const fd = new FormData();
        fd.append("video", blob, `oravini-recording-${key}.webm`);
        fd.append("title", item.title);
        if (item.duration) fd.append("duration", String(item.duration));
        let last = -1;
        // Fills in the draft that already backs the shared link (POST /api/screen-recordings/:id/upload).
        await xhr("POST", `${baseUrl}/api/screen-recordings/${item.id}/upload`, fd, (p) => { if (p !== last) { last = p; chrome.runtime.sendMessage({ type: "upload-progress", key, progress: p }); } }, token);
        await delBlob(key);
        chrome.runtime.sendMessage({ type: "upload-done", key });
        return;
      } catch (e) {
        lastErr = e;
        if (e.status === 401 || e.status === 404 || e.status === 413) break;
        await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
      }
    }
    throw lastErr;
  } catch (e) {
    chrome.runtime.sendMessage({ type: "upload-failed", key, error: e.message });
  } finally { running.delete(key); }
}

function copy(text) {
  const ta = document.createElement("textarea");
  ta.value = text; document.body.append(ta); ta.select();
  const ok = document.execCommand("copy"); ta.remove(); return ok;
}

// ───────── messages ─────────
chrome.runtime.onMessage.addListener((msg, _s, send) => {
  if (msg.target !== "offscreen") return;
  (async () => {
    switch (msg.type) {
      case "prepare": await prepare(msg); return { ok: true };
      case "start": rec.start(1000); startedAt = Date.now(); return { ok: true };
      case "pause": rec.pause(); return { ok: true };
      case "resume": rec.resume(); return { ok: true };
      case "stop": return stop();
      case "discard": cleanup(); return { ok: true };
      case "copy": return { ok: copy(msg.text) };
      case "upload": upload(msg.key); return { ok: true };
    }
  })().then(send).catch((e) => send({ ok: false, error: e.message || String(e) }));
  return true;
});
