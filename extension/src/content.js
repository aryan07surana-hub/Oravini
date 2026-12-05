// Floating on-page UI: countdown, camera bubble, pause / resume / stop. Lives in a shadow root so it can't clash with page CSS.
(() => {
  if (window.top !== window || window.__oraviniRec) return;
  window.__oraviniRec = true;
  document.documentElement.setAttribute("data-oravini-extension", "1"); // lets oravini.com detect that the extension is installed
  let host, root, timer, state = { status: "idle" }, menuOpen = false;
  const SIZES = { sm: 120, md: 168, lg: 220 };
  let launcherPos = null, launcherHidden = false, lMenu = false;
  let bubble = { shape: "circle", size: "md", mirror: true, pos: null };
  const loadBubble = () => chrome.storage.local.get("settings").then(({ settings }) => {
    const s = settings || {}; bubble = { shape: s.bubbleShape || "circle", size: s.bubbleSize || "md", mirror: s.bubbleMirror !== false, pos: s.bubblePos || null };
    if (s.launcherPos && !launcherPos) launcherPos = s.launcherPos;
  });
  const saveBubble = async (patch) => {
    Object.assign(bubble, patch);
    const { settings } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...(settings || {}), bubbleShape: bubble.shape, bubbleSize: bubble.size, bubbleMirror: bubble.mirror, bubblePos: bubble.pos } });
  };

  const css = `
  :host{all:initial}
  .bar{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:6px;
    background:#fff;color:#0f172a;border:1px solid #dbe4f5;border-radius:999px;padding:6px 8px 6px 14px;font:600 13px/1 system-ui,sans-serif;
    box-shadow:0 8px 30px rgba(37,99,235,.25)}
  .dot{width:9px;height:9px;border-radius:50%;background:#dc2626;animation:p 1.2s infinite}.paused .dot{background:#f59e0b;animation:none}
  @keyframes p{50%{opacity:.35}}
  .t{min-width:44px;font-variant-numeric:tabular-nums}
  button{all:unset;cursor:pointer;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;color:#2563eb;background:#eff4ff}
  button:hover{background:#dbe7ff}button.stop{background:#2563eb;color:#fff}button.stop:hover{background:#1d4ed8}
  svg{width:16px;height:16px;fill:currentColor}
  .cd{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:rgba(15,23,42,.35);font:800 160px system-ui,sans-serif;color:#fff;text-shadow:0 4px 30px #2563eb}

  .cam{position:fixed;z-index:2147483646;overflow:hidden;border:4px solid #2563eb;box-shadow:0 8px 30px rgba(0,0,0,.3);cursor:grab;background:#fff;touch-action:none}
  .cam iframe{width:100%;height:100%;border:0;pointer-events:none}
  .menu{position:fixed;z-index:2147483647;left:50%;bottom:76px;transform:translateX(-50%);background:#fff;border:1px solid #dbe4f5;border-radius:14px;padding:10px;
    box-shadow:0 8px 30px rgba(37,99,235,.25);font:600 12px system-ui,sans-serif;color:#0f172a;display:grid;gap:8px}
  .menu .g{display:flex;gap:4px;align-items:center}.menu .g>span{width:46px;color:#64748b}
  .menu button.o{width:auto;height:auto;border-radius:8px;padding:6px 9px;font:600 12px system-ui;background:#eff4ff}
  .menu button.o.on{background:#2563eb;color:#fff}
  .toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:2147483647;background:#0f172a;color:#fff;padding:12px 18px;border-radius:12px;font:500 14px system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.3)}
  .toast b{color:#93c5fd}
  .ln{position:fixed;z-index:2147483645;width:48px;height:48px;border-radius:50%;background:#2563eb;color:#fff;display:grid;place-items:center;cursor:grab;box-shadow:0 8px 24px rgba(37,99,235,.45);touch-action:none;user-select:none;font:800 20px system-ui}
  .ln:hover{background:#1d4ed8}.lm{position:fixed;z-index:2147483645;background:#fff;border:1px solid #dbe4f5;border-radius:14px;padding:6px;box-shadow:0 8px 30px rgba(37,99,235,.25);display:grid;gap:2px;font:600 13px system-ui,sans-serif;color:#0f172a}
  .lm button{all:unset;cursor:pointer;padding:9px 14px;border-radius:9px}.lm button:hover{background:#eff4ff}.lm .x{color:#64748b;font-size:11px}`;
  const I = {
    cam: '<svg viewBox="0 0 24 24"><path d="M4 6h10a2 2 0 012 2v1.5l4-2.5v10l-4-2.5V16a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  };

  function mount() {
    if (host) return;
    host = document.createElement("oravini-recorder");
    root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${css}</style><div id="ui"></div>`;
    document.documentElement.append(host);
  }
  function unmount() { clearInterval(timer); host?.remove(); host = root = null; renderLauncher(); }
  // ── idle launcher: draggable button, bottom-left by default, on any page ──
  const launcherOn = () => state.status === "idle" && !launcherHidden;
  let lhost, lroot;
  function renderLauncher() {
    if (!launcherOn()) { lhost?.remove(); lhost = lroot = null; return; }
    if (!lhost) {
      lhost = document.createElement("oravini-launcher"); lroot = lhost.attachShadow({ mode: "open" });
      lroot.innerHTML = `<style>${css}</style><div class="ln" id="ln" title="Oravini: drag to move, click to record">O</div>`;
      document.documentElement.append(lhost); wireLauncher();
    }
    placeLauncher();
  }
  function placeLauncher() {
    const el = lroot?.getElementById("ln"); if (!el) return;
    const p = launcherPos || { x: 20, y: window.innerHeight - 68 };
    el.style.left = Math.min(Math.max(0, p.x), window.innerWidth - 48) + "px"; el.style.top = Math.min(Math.max(0, p.y), window.innerHeight - 48) + "px";
    const m = lroot.getElementById("lm"); if (m) { m.style.left = el.style.left; m.style.top = Math.max(0, parseInt(el.style.top) - 150) + "px"; }
  }
  function wireLauncher() {
    const el = lroot.getElementById("ln"); let moved = false;
    el.onpointerdown = (e) => {
      const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, sx = e.clientX, sy = e.clientY; moved = false;
      el.setPointerCapture(e.pointerId); el.style.cursor = "grabbing";
      el.onpointermove = (m) => {
        if (Math.abs(m.clientX - sx) + Math.abs(m.clientY - sy) > 4) moved = true;
        launcherPos = { x: Math.min(Math.max(0, m.clientX - dx), window.innerWidth - 48), y: Math.min(Math.max(0, m.clientY - dy), window.innerHeight - 48) }; placeLauncher();
      };
      el.onpointerup = async () => {
        el.onpointermove = null; el.style.cursor = "grab";
        if (moved) { const { settings } = await chrome.storage.local.get("settings"); chrome.storage.local.set({ settings: { ...(settings || {}), launcherPos } }); return; }
        toggleLauncherMenu();
      };
    };
  }
  function toggleLauncherMenu() {
    const old = lroot.getElementById("lm"); if (old) { old.remove(); return; }
    const m = document.createElement("div"); m.className = "lm"; m.id = "lm";
    m.innerHTML = `<button data-m="screen_cam">Screen + Camera</button><button data-m="screen">Screen only</button><button data-m="cam_only">Camera only</button><button class="x" data-m="hide">Hide on this page</button>`;
    m.onclick = async (e) => {
      const mode = e.target.closest("button")?.dataset.m; if (!mode) return; m.remove();
      if (mode === "hide") { launcherHidden = true; renderLauncher(); return; }
      const res = await chrome.runtime.sendMessage({ type: "start", mode }).catch((err) => ({ error: String(err) }));
      if (res?.error) toast(/NOT_SIGNED_IN/.test(res.error) ? "Sign in first: click the Oravini icon in the toolbar." : /CANCELLED/.test(res.error) ? "Recording cancelled." : res.error, 6000);
    };
    lroot.append(m); placeLauncher();
  }
  const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const elapsed = () => (state.status === "paused" ? state.pausedAt : Date.now()) - state.startedAt - (state.pausedMs || 0);

  function toast(html, ms = 6000) {
    mount(); const d = document.createElement("div"); d.className = "toast"; d.innerHTML = html;
    root.append(d); setTimeout(() => { d.remove(); if (state.status === "idle" && !root.querySelector(".toast")) unmount(); }, ms);
  }

  function render() {
    clearInterval(timer);
    if (state.status === "idle") menuOpen = false;
    if (state.status === "idle") { if (!root?.querySelector(".toast")) unmount(); else root.getElementById("ui").innerHTML = ""; return; }
    if (state.status === "countdown" && document.visibilityState !== "visible") return;
    mount();
    const ui = root.getElementById("ui");
    // Keep the camera bubble element across re-renders so the video doesn't restart / lose its drag position.
    let camEl = root.getElementById("cam");
    if (state.camera && !camEl) {
      camEl = document.createElement("div"); camEl.className = "cam"; camEl.id = "cam";
      camEl.innerHTML = `<iframe allow="camera" src="${chrome.runtime.getURL("camera.html")}"></iframe>`;
      root.append(camEl);
    } else if (!state.camera && camEl) { camEl.remove(); camEl = null; }
    applyBubble();
    if (state.status === "countdown") { ui.innerHTML = `<div class="cd">${state.count ?? ""}</div>`; dragify(); return; }
    ui.innerHTML = `<div class="bar ${state.status}">
      <span class="dot"></span><span class="t" id="t">${fmt(elapsed())}</span>
      ${state.camera ? `<button id="cm" title="Camera bubble">${I.cam}</button>` : ""}<button id="pr" title="${state.status === "paused" ? "Resume" : "Pause"}">${state.status === "paused" ? I.play : I.pause}</button>
      <button id="st" class="stop" title="Stop &amp; copy link">${I.stop}</button></div>`;
    const cm = root.getElementById("cm"); if (cm) cm.onclick = () => { menuOpen = !menuOpen; renderMenu(); };
    renderMenu();
    root.getElementById("pr").onclick = () => chrome.runtime.sendMessage({ type: state.status === "paused" ? "resume" : "pause" });
    root.getElementById("st").onclick = onStop;
    timer = setInterval(() => { const t = root.getElementById("t"); if (t && state.status === "recording") t.textContent = fmt(elapsed()); }, 500);
    dragify();
  }

  function applyBubble() {
    const el = root?.getElementById("cam"); if (!el) return;
    const px = SIZES[bubble.size] || 168, full = bubble.shape === "full";
    const w = full ? window.innerWidth : px, h = full ? Math.round(px * 0.75) : px;
    el.style.width = w + "px"; el.style.height = h + "px";
    el.style.borderRadius = { circle: "50%", rounded: "18%", square: "4px", full: "12px 12px 0 0" }[bubble.shape] || "50%";
    el.style.border = full ? "none" : "3px solid #2563eb"; el.style.borderTop = "3px solid #2563eb";
    el.style.cursor = full ? "default" : "grab";
    el.querySelector("iframe").style.transform = bubble.mirror ? "scaleX(-1)" : "none";
    if (full) { el.style.left = "0px"; el.style.top = window.innerHeight - h + "px"; return; } // full-width strip pins to the bottom
    const p = bubble.pos || { x: 24, y: window.innerHeight - h - 24 };
    el.style.left = Math.min(Math.max(0, p.x), Math.max(0, window.innerWidth - w)) + "px";
    el.style.top = Math.min(Math.max(0, p.y), Math.max(0, window.innerHeight - h)) + "px";
  }
  function renderMenu() {
    root.querySelector(".menu")?.remove();
    if (!menuOpen || !state.camera) return;
    const m = document.createElement("div"); m.className = "menu";
    const grp = (label, key, opts) => `<div class="g"><span>${label}</span>${opts.map(([v, t]) => `<button class="o ${bubble[key] === v ? "on" : ""}" data-k="${key}" data-v="${v}">${t}</button>`).join("")}</div>`;
    m.innerHTML = grp("Shape", "shape", [["circle", "Circle"], ["rounded", "Rounded"], ["square", "Square"], ["full", "Full"]]) +
      grp("Size", "size", [["sm", "S"], ["md", "M"], ["lg", "L"]]) +
      `<div class="g"><span>Mirror</span><button class="o ${bubble.mirror ? "on" : ""}" data-k="mirror" data-v="toggle">${bubble.mirror ? "On" : "Off"}</button></div>`;
    m.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const k = b.dataset.k; saveBubble({ [k]: k === "mirror" ? !bubble.mirror : b.dataset.v }); };
    root.append(m);
  }

  async function onStop() {
    const res = await chrome.runtime.sendMessage({ type: "stop" });
    if (res?.link) {
      try { await navigator.clipboard.writeText(res.link); } catch {}
      toast(`<b>Link copied.</b> Uploading in the background…<br>${res.link}`);
    } else toast(res?.error || "Stopped. Open the Oravini extension to finish.", 8000);
  }

  function dragify() {
    const cam = root?.getElementById("cam"); if (!cam) return;
    cam.onpointerdown = (e) => {
      if (bubble.shape === "full") return;
      const r = cam.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      cam.setPointerCapture(e.pointerId); cam.style.cursor = "grabbing";
      cam.onpointermove = (m) => {
        const x = Math.min(Math.max(0, m.clientX - dx), window.innerWidth - r.width), y = Math.min(Math.max(0, m.clientY - dy), window.innerHeight - r.height);
        cam.style.left = x + "px"; cam.style.top = y + "px"; bubble.pos = { x, y };
      };
      cam.onpointerup = () => { cam.onpointermove = null; cam.style.cursor = "grab"; saveBubble({ pos: bubble.pos }); };
    };
  }
  window.addEventListener("resize", () => { applyBubble(); placeLauncher(); });
  chrome.storage.onChanged.addListener((c) => { if (c.settings) loadBubble().then(() => { applyBubble(); renderMenu(); }); });

  chrome.runtime.onMessage.addListener((msg) => { if (msg.type === "ui") { state = msg.state; render(); renderLauncher(); } });
  loadBubble().then(() => chrome.runtime.sendMessage({ type: "get-state" })).then((s) => { if (s && s.status && s.status !== "idle") { state = s; render(); } renderLauncher(); }).catch(() => {});
})();
