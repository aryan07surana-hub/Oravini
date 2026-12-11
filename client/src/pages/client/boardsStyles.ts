// Scoped styles for the Boards pages. Calm-light tokens only (white surfaces, hairline borders, brand blue).
// Plain CSS classes (not inline styles) so the calm-light inline-colour rewriter leaves them alone.
export const BOARDS_CSS = `
.bd { --bd-ink:#151821; --bd-mute:#5f6677; --bd-faint:#8a91a3; --bd-line:#e6e9f0; --bd-line2:#eef0f5; --bd-bg:#f7f9fd; --bd-accent:#2e78ef; --bd-accent-soft:rgba(46,120,239,.09);
  --bd-shadow:0 1px 2px rgba(20,30,60,.05),0 8px 24px -10px rgba(20,30,60,.12); color:var(--bd-ink); font-size:14px; }
.bd *{ box-sizing:border-box; }
.bd input,.bd textarea,.bd button{ font-family:inherit; }
.bd input,.bd textarea{ user-select:text; -webkit-user-select:text; }
.bd button{ cursor:pointer; }

/* ── Buttons / chips ── */
.bd-btn{ display:inline-flex; align-items:center; gap:7px; height:34px; padding:0 14px; border-radius:10px; border:1px solid var(--bd-line); background:#fff; color:var(--bd-ink); font-weight:550; font-size:13px; transition:background .12s,border-color .12s,box-shadow .12s; }
.bd-btn:hover{ background:#f5f7fb; border-color:#d9deea; }
.bd-btn.primary{ background:var(--bd-accent); border-color:var(--bd-accent); color:#fff; box-shadow:0 1px 2px rgba(46,120,239,.35); }
.bd-btn.primary:hover{ background:#2468d6; border-color:#2468d6; }
.bd-btn.ghost{ border-color:transparent; background:transparent; color:var(--bd-mute); }
.bd-btn.ghost:hover{ background:#eef1f7; color:var(--bd-ink); }
.bd-btn.sm{ height:28px; padding:0 10px; font-size:12px; border-radius:8px; }
.bd-btn:disabled{ opacity:.55; cursor:not-allowed; }
.bd-icon-btn{ display:inline-flex; align-items:center; justify-content:center; width:30px; height:30px; border-radius:8px; border:0; background:transparent; color:var(--bd-mute); transition:background .12s,color .12s; }
.bd-icon-btn:hover{ background:#eef1f7; color:var(--bd-ink); }
.bd-icon-btn.danger:hover{ background:#fdecec; color:#c62828; }
.bd-chip{ display:inline-flex; align-items:center; gap:6px; height:28px; padding:0 11px; border-radius:999px; background:#fff; border:1px solid var(--bd-line); color:var(--bd-mute); font-size:12px; font-weight:500; max-width:230px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.bd-chip b{ color:var(--bd-ink); font-weight:600; overflow:hidden; text-overflow:ellipsis; }
.bd-chip.on{ background:var(--bd-accent-soft); border-color:rgba(46,120,239,.25); color:var(--bd-accent); }
.bd-chip.on b{ color:var(--bd-accent); }
button.bd-chip:hover{ border-color:#cfd6e6; background:#f8f9fc; }
button.bd-chip.on:hover{ background:rgba(46,120,239,.13); }

/* ── Board list ── */
.bl{ max-width:1120px; margin:0 auto; padding:36px 28px 64px; }
.bl-head{ display:flex; align-items:flex-end; justify-content:space-between; gap:16px; margin-bottom:26px; flex-wrap:wrap; }
.bl-title{ font-size:26px; font-weight:650; letter-spacing:-.02em; margin:0; }
.bl-sub{ margin:6px 0 0; color:var(--bd-mute); max-width:560px; line-height:1.5; }
.bl-grid{ display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:18px; }
.bl-card{ position:relative; display:flex; flex-direction:column; background:#fff; border:1px solid var(--bd-line); border-radius:18px; box-shadow:var(--bd-shadow); overflow:hidden; text-align:left; transition:transform .15s,box-shadow .15s,border-color .15s; cursor:pointer; padding:0; color:inherit; }
.bl-card:hover{ transform:translateY(-2px); border-color:#d6dcea; box-shadow:0 2px 4px rgba(20,30,60,.05),0 16px 32px -12px rgba(20,30,60,.18); }
.bl-prev{ position:relative; height:132px; background-color:#f6f8fc; background-image:radial-gradient(circle,#cdd4e4 1.1px,transparent 1.3px); background-size:18px 18px; border-bottom:1px solid var(--bd-line2); overflow:hidden; }
.bl-mini{ position:absolute; border-radius:7px; background:#fff; border:1px solid var(--bd-line); box-shadow:0 2px 6px rgba(20,30,60,.08); padding:6px 7px; display:flex; flex-direction:column; gap:4px; }
.bl-mini i{ display:block; height:3px; border-radius:2px; background:#dfe4ee; }
.bl-mini i:first-child{ width:42%; background:var(--mc,#c9d3ea); height:4px; }
.bl-mini.note{ background:#fffbee; border-color:#f3e6bd; } .bl-mini.video{ --mc:#f5b5b0; } .bl-mini.link{ --mc:#a9c6f7; } .bl-mini.text{ --mc:#a8dcc0; }
.bl-body{ padding:14px 16px 16px; display:flex; flex-direction:column; gap:4px; }
.bl-name{ font-size:15px; font-weight:620; letter-spacing:-.01em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; padding-right:28px; }
.bl-meta{ font-size:12px; color:var(--bd-faint); }
.bl-menu{ position:absolute; right:10px; top:10px; z-index:2; background:rgba(255,255,255,.9); backdrop-filter:blur(4px); border:1px solid var(--bd-line); }
.bl-new{ display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; min-height:214px; border:1.5px dashed #cdd5e6; border-radius:18px; background:transparent; color:var(--bd-mute); font-weight:560; transition:all .15s; }
.bl-new:hover{ border-color:var(--bd-accent); color:var(--bd-accent); background:var(--bd-accent-soft); }
.bl-new .plus{ width:40px; height:40px; border-radius:12px; background:#fff; border:1px solid var(--bd-line); display:flex; align-items:center; justify-content:center; box-shadow:var(--bd-shadow); }
.bl-empty{ display:flex; flex-direction:column; align-items:center; text-align:center; padding:56px 20px 40px; background:#fff; border:1px solid var(--bd-line); border-radius:22px; box-shadow:var(--bd-shadow); }
.bl-art{ position:relative; width:340px; max-width:100%; height:170px; margin-bottom:26px; border-radius:18px; background-color:#f6f8fc; background-image:radial-gradient(circle,#cdd4e4 1.2px,transparent 1.4px); background-size:20px 20px; border:1px solid var(--bd-line2); overflow:hidden; }
.bl-art .c{ position:absolute; background:#fff; border:1px solid var(--bd-line); border-radius:12px; box-shadow:0 6px 16px -6px rgba(20,30,60,.2); padding:9px 10px; display:flex; flex-direction:column; gap:5px; }
.bl-art .c i{ display:block; height:4px; border-radius:2px; background:#e1e6f0; } .bl-art .c i:first-child{ width:40%; background:var(--mc); height:5px; }
.bl-art svg{ position:absolute; inset:0; width:100%; height:100%; }
.bl-empty h2{ margin:0 0 8px; font-size:22px; font-weight:650; letter-spacing:-.02em; }
.bl-empty p{ margin:0 0 22px; color:var(--bd-mute); max-width:460px; line-height:1.55; }
.bl-steps{ display:flex; gap:22px; margin-top:26px; color:var(--bd-faint); font-size:12.5px; flex-wrap:wrap; justify-content:center; }
.bl-steps span b{ color:var(--bd-ink); font-weight:600; }

/* ── Canvas page shell ── */
.bc-root{ display:flex; flex-direction:column; background:var(--bd-bg); overflow:hidden; }
.bc-top{ display:flex; align-items:center; gap:10px; min-height:54px; padding:8px 14px; background:#fff; border-bottom:1px solid var(--bd-line); }
.bc-title{ flex:0 1 300px; min-width:0; height:34px; border:1px solid transparent; border-radius:9px; background:transparent; font-size:16px; font-weight:620; letter-spacing:-.01em; padding:0 10px; color:var(--bd-ink); transition:border-color .12s,background .12s; }
.bc-title:hover{ background:#f5f7fb; } .bc-title:focus{ outline:none; background:#fff; border-color:var(--bd-accent); box-shadow:0 0 0 3px var(--bd-accent-soft); }
.bc-sep{ width:1px; height:22px; background:var(--bd-line); }
.bc-spacer{ flex:1; }
.bc-status{ display:inline-flex; align-items:center; gap:6px; font-size:12px; color:var(--bd-faint); min-width:76px; }
.bc-status .dot{ width:7px; height:7px; border-radius:50%; background:#2fb26a; } .bc-status.saving .dot{ background:#e0a526; animation:bcpulse 1s infinite; } .bc-status.error .dot{ background:#d64545; } .bc-status.error{ color:#c62828; }
@keyframes bcpulse{ 50%{ opacity:.35; } }
.bc-memrow{ display:flex; align-items:center; gap:10px; padding:7px 14px; background:#fff; border-bottom:1px solid var(--bd-line); min-height:44px; }
/* The platform support-chat button is fixed bottom-right and would sit on the copilot's send button; hidden only while a board is open. */
body:has(.bc-root) button.fixed.bottom-6.right-6.w-14.h-14{ display:none; }
.bc-body{ flex:1; display:flex; min-height:0; position:relative; }

/* ── Viewport / world ── */
.bc-vp{ position:relative; flex:1; min-width:0; overflow:hidden; background-color:#f6f8fc; background-image:radial-gradient(circle,#c8d0e1 1.3px,transparent 1.6px); background-size:24px 24px; container-type:inline-size; touch-action:none; cursor:grab; user-select:none; -webkit-user-select:none; outline:none; }
.bc-vp.panning{ cursor:grabbing; } .bc-vp.connecting{ cursor:crosshair; }
.bc-world{ position:absolute; left:0; top:0; transform-origin:0 0; will-change:transform; }
.bc-links{ position:absolute; left:0; top:0; width:1px; height:1px; overflow:visible; pointer-events:none; }
.bc-links .hit{ stroke:transparent; stroke-width:18px; fill:none; pointer-events:stroke; cursor:pointer; }
.bc-links .ln{ stroke:#9aa7c4; stroke-width:2px; fill:none; transition:stroke .12s; pointer-events:none; }
.bc-links .hit:hover + .ln{ stroke:var(--bd-accent); } .bc-links .ln.sel{ stroke:var(--bd-accent); stroke-width:2.5px; }
.bc-links .temp{ stroke:var(--bd-accent); stroke-width:2px; stroke-dasharray:6 5; fill:none; }

/* ── Cards ── */
.bc-card{ position:absolute; left:0; top:0; display:flex; flex-direction:column; background:var(--tint,#fff); border:1px solid var(--edge,#e6e9f0); border-radius:16px; box-shadow:0 1px 2px rgba(20,30,60,.05),0 8px 22px -10px rgba(20,30,60,.14); transition:box-shadow .15s,border-color .15s; cursor:grab; contain:layout style; }
.bc-card:hover{ box-shadow:0 2px 4px rgba(20,30,60,.06),0 14px 30px -10px rgba(20,30,60,.2); }
.bc-card.sel{ border-color:var(--bd-accent); box-shadow:0 0 0 3px rgba(46,120,239,.2),0 14px 30px -10px rgba(20,30,60,.2); }
.bc-card.drag{ box-shadow:0 22px 44px -12px rgba(20,30,60,.3); cursor:grabbing; }
.bc-card.target{ border-color:var(--bd-accent); box-shadow:0 0 0 4px rgba(46,120,239,.28); }
.bc-card.c-blue{ --tint:#f4f8ff; --edge:#d6e4fc; } .bc-card.c-green{ --tint:#f3fbf6; --edge:#cfebd9; } .bc-card.c-amber{ --tint:#fffbef; --edge:#f1e3b8; }
.bc-card.c-rose{ --tint:#fff5f6; --edge:#f6d3d8; } .bc-card.c-violet{ --tint:#f9f6ff; --edge:#e0d6f8; } .bc-card.c-ai{ --tint:#faf7ff; --edge:#dccff7; }
.bc-in{ display:flex; flex-direction:column; flex:1; min-height:0; border-radius:15px; overflow:hidden; }
.bc-chead{ display:flex; align-items:center; gap:9px; padding:11px 12px 6px; }
.bc-badge{ flex:none; display:inline-flex; align-items:center; justify-content:center; height:21px; min-width:32px; padding:0 7px; border-radius:6px; font-size:11px; font-weight:700; letter-spacing:.04em; }
.bc-badge.YT{ background:#fdeceb; color:#d93025; } .bc-badge.VID{ background:#eaeefb; color:#4a5fc1; } .bc-badge.LINK{ background:#e8f0fe; color:#2e78ef; }
.bc-badge.NOTE{ background:#fff1cc; color:#a86b00; } .bc-badge.TX{ background:#e4f5ec; color:#1f8a4c; } .bc-badge.AI{ background:#efe8ff; color:#6d4bd8; }
.bc-ctitle{ flex:1; min-width:0; height:26px; border:0; background:transparent; font-size:15px; font-weight:620; color:var(--bd-ink); padding:0 4px; margin:0 -4px; border-radius:6px; text-overflow:ellipsis; }
.bc-ctitle::placeholder{ color:#a3aabb; font-weight:500; } .bc-ctitle:focus{ outline:none; background:rgba(255,255,255,.8); box-shadow:0 0 0 2px var(--bd-accent-soft),0 0 0 1px rgba(46,120,239,.4); }
.bc-url{ display:flex; align-items:center; gap:6px; margin:2px 12px 6px; height:28px; padding:0 9px; border-radius:8px; background:rgba(255,255,255,.75); border:1px solid var(--bd-line); color:var(--bd-mute); font-size:12.5px; }
.bc-url input{ flex:1; min-width:0; border:0; background:transparent; font-size:12.5px; color:var(--bd-ink); } .bc-url input:focus{ outline:none; } .bc-url.bad{ border-color:#e9a1a1; background:#fff6f6; }
.bc-thumb{ position:relative; margin:2px 12px 6px; height:104px; flex:none; border-radius:10px; overflow:hidden; background:linear-gradient(135deg,#e9eefb,#f4effb); display:flex; align-items:center; justify-content:center; color:#7b87b8; font-size:11.5px; text-align:center; padding:0 14px; line-height:1.4; }
.bc-thumb img{ position:absolute; inset:0; width:100%; height:100%; object-fit:cover; pointer-events:none; }
.bc-thumb .play{ position:relative; width:38px; height:38px; border-radius:50%; background:rgba(255,255,255,.92); display:flex; align-items:center; justify-content:center; box-shadow:0 4px 14px rgba(20,30,60,.25); color:#d93025; }
.bc-ta{ flex:1; min-height:0; width:calc(100% - 24px); margin:0 12px 12px; padding:0; border:0; background:transparent; resize:none; font-size:14px; line-height:1.5; color:#2a2f3d; }
.bc-ta:focus{ outline:none; } .bc-ta::placeholder{ color:#a3aabb; }
.bc-handle{ position:absolute; right:-9px; top:50%; margin-top:-8px; width:16px; height:16px; border-radius:50%; background:#fff; border:2px solid var(--bd-accent); opacity:0; transform:scale(.7); transition:opacity .12s,transform .12s; cursor:crosshair; z-index:2; }
.bc-handle::after{ content:""; position:absolute; inset:-9px; }
.bc-card:hover .bc-handle,.bc-card.sel .bc-handle,.bc-root.linking .bc-handle{ opacity:1; transform:scale(1); } .bc-handle:hover{ background:var(--bd-accent); }
.bc-grip{ position:absolute; right:3px; bottom:3px; width:18px; height:18px; cursor:nwse-resize; opacity:0; transition:opacity .12s; z-index:2; color:#97a1b8; display:flex; align-items:flex-end; justify-content:flex-end; }
.bc-card:hover .bc-grip,.bc-card.sel .bc-grip{ opacity:1; }

/* ── Floating UI ── */
.bc-float{ position:absolute; z-index:20; background:#fff; border:1px solid var(--bd-line); border-radius:14px; box-shadow:0 2px 4px rgba(20,30,60,.05),0 12px 30px -10px rgba(20,30,60,.22); }
.bc-add{ left:50%; bottom:20px; transform:translateX(-50%); display:flex; align-items:center; gap:4px; padding:5px; border-radius:16px; }
.bc-add button{ display:inline-flex; align-items:center; gap:7px; height:36px; padding:0 13px; border-radius:11px; border:0; background:transparent; color:var(--bd-ink); font-size:13px; font-weight:560; transition:background .12s; }
.bc-add button:hover{ background:#eef2fb; } .bc-add button .ic{ display:inline-flex; width:22px; height:22px; align-items:center; justify-content:center; border-radius:7px; }
.bc-add .ic.note{ background:#fff1cc; color:#a86b00; } .bc-add .ic.link{ background:#e8f0fe; color:#2e78ef; } .bc-add .ic.video{ background:#fdeceb; color:#d93025; } .bc-add .ic.text{ background:#e4f5ec; color:#1f8a4c; }
@container (max-width:760px){ .bc-add button .lbl{ display:none; } .bc-add button{ padding:0 9px; } }
.bc-zoom{ left:16px; bottom:20px; display:flex; align-items:center; padding:4px; gap:2px; }
.bc-zoom .pct{ min-width:46px; text-align:center; font-size:12px; font-weight:600; color:var(--bd-mute); font-variant-numeric:tabular-nums; }
.bc-sel{ left:0; top:0; display:none; align-items:center; gap:2px; padding:4px; z-index:30; white-space:nowrap; }
.bc-sel .sw{ width:18px; height:18px; border-radius:50%; border:2px solid #fff; box-shadow:0 0 0 1px #d4dae8; margin:0 3px; cursor:pointer; padding:0; transition:transform .1s; } .bc-sel .sw:hover{ transform:scale(1.15); } .bc-sel .sw.on{ box-shadow:0 0 0 2px var(--bd-accent); }
.bc-sel .div{ width:1px; height:20px; background:var(--bd-line); margin:0 4px; }
.bc-banner{ left:50%; top:14px; transform:translateX(-50%); padding:8px 14px; font-size:13px; font-weight:550; display:flex; align-items:center; gap:10px; }
.bc-hint{ right:16px; bottom:24px; padding:8px 12px; font-size:12px; color:var(--bd-faint); border-radius:10px; box-shadow:none; background:rgba(255,255,255,.7); backdrop-filter:blur(4px); }

/* ── Empty canvas ── */
.bc-empty{ position:absolute; left:50%; top:46%; transform:translate(-50%,-50%); width:min(500px,calc(100% - 40px)); padding:30px 28px 24px; text-align:center; z-index:10; border-radius:22px; }
.bc-empty .glyph{ width:52px; height:52px; border-radius:16px; margin:0 auto 14px; display:flex; align-items:center; justify-content:center; background:var(--bd-accent-soft); color:var(--bd-accent); }
.bc-empty h3{ margin:0 0 6px; font-size:19px; font-weight:650; letter-spacing:-.015em; }
.bc-empty p{ margin:0 auto 18px; color:var(--bd-mute); line-height:1.5; max-width:340px; font-size:13.5px; }
.bc-empty .row{ display:flex; gap:8px; justify-content:center; flex-wrap:wrap; }
.bc-empty .tip{ margin-top:16px; font-size:12px; color:var(--bd-faint); }
.bc-empty kbd{ font:inherit; font-weight:600; color:var(--bd-mute); background:#f0f3f9; border:1px solid var(--bd-line); border-radius:5px; padding:0 5px; }

/* ── Memory popover ── */
.bc-mem{ position:absolute; top:calc(100% + 10px); left:0; width:340px; padding:14px; z-index:40; display:flex; flex-direction:column; gap:10px; }
.bc-mem label{ font-size:11.5px; font-weight:600; color:var(--bd-mute); letter-spacing:.02em; display:block; margin-bottom:4px; }
.bc-mem textarea{ width:100%; min-height:54px; resize:vertical; border:1px solid var(--bd-line); border-radius:9px; padding:8px 10px; font-size:13px; line-height:1.45; color:var(--bd-ink); }
.bc-mem textarea:focus{ outline:none; border-color:var(--bd-accent); box-shadow:0 0 0 3px var(--bd-accent-soft); }
.bc-mem .note{ font-size:11.5px; color:var(--bd-faint); line-height:1.45; }

/* ── Copilot ── */
.cp{ width:360px; flex:none; display:flex; flex-direction:column; background:#fff; border-left:1px solid var(--bd-line); min-height:0; }
.cp-head{ display:flex; align-items:center; gap:10px; padding:14px 16px 12px; border-bottom:1px solid var(--bd-line2); }
.cp-ava{ width:28px; height:28px; border-radius:9px; display:flex; align-items:center; justify-content:center; background:linear-gradient(135deg,#e8f0fe,#efe8ff); color:#4a5fc1; }
.cp-head h3{ margin:0; font-size:14px; font-weight:650; } .cp-head small{ display:block; color:var(--bd-faint); font-size:11.5px; margin-top:1px; }
.cp-ctx{ display:flex; gap:6px; flex-wrap:wrap; padding:10px 16px; border-bottom:1px solid var(--bd-line2); }
.cp-scroll{ position:relative; flex:1; overflow-y:auto; padding:16px; display:flex; flex-direction:column; gap:14px; min-height:0; }
.cp-msg{ max-width:94%; font-size:13.5px; line-height:1.55; }
.cp-msg.user{ align-self:flex-end; background:var(--bd-accent); color:#fff; padding:9px 13px; border-radius:16px 16px 4px 16px; white-space:pre-wrap; }
.cp-msg.ai{ align-self:flex-start; color:#242938; }
.cp-msg.notice{ align-self:stretch; background:#fff8e8; border:1px solid #f2dfaa; color:#7a5a00; padding:10px 12px; border-radius:12px; font-size:12.5px; }
.cp-md p{ margin:0 0 8px; } .cp-md ul{ list-style:disc; } .cp-md ol{ list-style:decimal; } .cp-md ul,.cp-md ol{ margin:0 0 8px; padding-left:20px; } .cp-md li{ margin:2px 0; } .cp-md h4{ margin:10px 0 4px; font-size:13.5px; } .cp-md code{ background:#f0f3f9; border-radius:4px; padding:1px 4px; font-size:12px; } .cp-md > :last-child{ margin-bottom:0; }
.cp-sug{ margin-top:10px; display:flex; flex-direction:column; gap:8px; }
.cp-sugcard{ background:#faf7ff; border:1px solid #e3d9f8; border-radius:13px; padding:11px 12px; }
.cp-sugcard .t{ display:flex; align-items:center; gap:7px; font-weight:620; font-size:12.5px; margin-bottom:5px; }
.cp-sugcard .b{ font-size:12.5px; line-height:1.5; color:#333a4d; white-space:pre-wrap; max-height:150px; overflow:auto; }
.cp-sugcard .a{ display:flex; gap:6px; margin-top:9px; }
.cp-empty{ margin:auto; text-align:center; padding:8px 6px; }
.cp-empty .glyph{ width:44px; height:44px; border-radius:14px; margin:0 auto 12px; display:flex; align-items:center; justify-content:center; background:linear-gradient(135deg,#e8f0fe,#efe8ff); color:#4a5fc1; }
.cp-empty h4{ margin:0 0 6px; font-size:15px; font-weight:650; } .cp-empty p{ margin:0 0 14px; color:var(--bd-mute); font-size:13px; line-height:1.5; }
.cp-starters{ display:flex; flex-direction:column; gap:7px; }
.cp-starter{ text-align:left; padding:10px 12px; border:1px solid var(--bd-line); border-radius:11px; background:#fff; font-size:13px; color:var(--bd-ink); transition:all .12s; }
.cp-starter:hover{ border-color:#c3d3f6; background:#f6f9ff; }
.cp-compose{ padding:12px 14px 14px; border-top:1px solid var(--bd-line2); }
.cp-box{ display:flex; align-items:flex-end; gap:8px; border:1px solid var(--bd-line); border-radius:14px; padding:8px 8px 8px 12px; background:#fff; transition:border-color .12s,box-shadow .12s; }
.cp-box:focus-within{ border-color:var(--bd-accent); box-shadow:0 0 0 3px var(--bd-accent-soft); }
.cp-box textarea{ flex:1; border:0; resize:none; font-size:13.5px; line-height:1.45; max-height:120px; min-height:22px; padding:3px 0; background:transparent; color:var(--bd-ink); } .cp-box textarea:focus{ outline:none; }
.cp-send{ width:32px; height:32px; border-radius:10px; border:0; background:var(--bd-accent); color:#fff; display:flex; align-items:center; justify-content:center; } .cp-send:disabled{ background:#c9d4ea; cursor:not-allowed; }
.cp-foot{ margin-top:7px; display:flex; justify-content:space-between; font-size:11.5px; color:var(--bd-faint); }
.cp-typing{ display:inline-flex; gap:4px; padding:4px 0; } .cp-typing i{ width:6px; height:6px; border-radius:50%; background:#aab4cf; animation:bcpulse 1s infinite; } .cp-typing i:nth-child(2){ animation-delay:.15s; } .cp-typing i:nth-child(3){ animation-delay:.3s; }

/* ── Mobile list fallback ── */
.bm{ padding:14px; display:flex; flex-direction:column; gap:12px; }
.bm-note{ font-size:12px; color:var(--bd-mute); background:#fff; border:1px solid var(--bd-line); border-radius:12px; padding:10px 12px; line-height:1.45; }
.bm-tabs{ display:flex; gap:6px; } .bm-tabs button{ flex:1; }
.bm-card{ cursor:default; overflow:hidden; }
.bm-card:hover{ box-shadow:var(--bd-shadow); }
.bm .bc-title{ width:auto; }
.bm-card .bc-ta{ min-height:90px; margin-top:4px; width:calc(100% - 24px); }

.gd{ flex:none; margin:0; padding:10px 12px; border:1px solid var(--bd-line); border-radius:14px; background:#fff; font-size:12.5px; }
.gd-closed{ display:flex; align-items:center; gap:8px; padding:4px 8px; background:var(--bd-bg); }
.gd-head{ display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; }
.gd-head h4{ margin:0; display:flex; align-items:center; gap:6px; font-size:13px; font-weight:650; }
.gd-step{ display:flex; gap:9px; padding:7px 0; border-top:1px solid var(--bd-line2); }
.gd-step .n{ flex:none; width:18px; height:18px; border-radius:50%; background:var(--bd-accent-soft); color:var(--bd-accent); font-size:11px; font-weight:650; display:flex; align-items:center; justify-content:center; margin-top:1px; }
.gd-step .b{ flex:1; min-width:0; }
.gd-step .t{ font-weight:600; margin-bottom:5px; }
.gd-row{ display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.gd-seg{ display:inline-flex; border:1px solid var(--bd-line); border-radius:9px; overflow:hidden; }
.gd-seg button{ height:28px; padding:0 12px; border:0; background:#fff; color:var(--bd-mute); font-size:12px; font-weight:550; }
.gd-seg button.on{ background:var(--bd-accent-soft); color:var(--bd-accent); }
.gd-seg button:focus-visible, .gd button:focus-visible, .gd textarea:focus-visible{ outline:2px solid var(--bd-accent); outline-offset:1px; }
.gd-say{ margin:0 0 6px; line-height:1.45; color:var(--bd-mute); }
.gd-say.needs-context, .gd-say.empty{ color:#8a5a00; }
.gd-mini{ margin:4px 0 0; font-size:12px; color:var(--bd-faint); line-height:1.4; }
.gd-err{ margin:6px 0 0; font-size:12px; color:#b4232a; line-height:1.4; }
.gd-cards{ list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:5px; }
.gd-line{ display:flex; align-items:center; gap:7px; flex-wrap:wrap; }
.gd-line .k{ font-size:10.5px; font-weight:650; color:var(--bd-faint); text-transform:uppercase; letter-spacing:.04em; }
.gd-line .nm{ flex:1; min-width:70px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.gd-line .st{ display:inline-flex; align-items:center; gap:3px; font-size:11px; font-weight:600; padding:2px 7px; border-radius:999px; background:#eef0f5; color:var(--bd-mute); }
.gd-line .st.ready{ background:#e3f5ea; color:#17713f; }
.gd-line .st.needs-context{ background:#fdf0d5; color:#8a5a00; }
.gd-edit{ margin-top:6px; }
.gd-edit textarea{ width:100%; resize:vertical; border:1px solid var(--bd-line); border-radius:9px; padding:8px 10px; font:inherit; font-size:12.5px; }
`;
