// King Astrology — the funnel's own stylesheet, scoped under `.king-root`.
//
// Kept as plain CSS rather than utility classes because the design is exact:
// a theatre-framed VSL, a serif countdown and card rules that have to match
// the approved page pixel for pixel. Scoping means it cannot leak into the
// rest of the app, and the app's styling cannot reach in.
export const KING_CSS = `
.king-root{
  --bg:#000; --fg:#fafafa; --gold:#c9a45c; --mut:#a3a3a3; --bd:#2c2c2c;
  --serif:'Cormorant Garamond',Georgia,'Times New Roman',serif;
  --sans:'Manrope',system-ui,-apple-system,'Segoe UI',sans-serif;
  background:#000; color:var(--fg); font-family:var(--sans);
  -webkit-font-smoothing:antialiased; min-height:100vh;
}
.king-root *{box-sizing:border-box}
.king-root a{color:inherit;text-decoration:none}
.king-root .serif{font-family:var(--serif);font-weight:500}
.king-root .c{max-width:1200px;margin:0 auto;padding-left:max(24px,env(safe-area-inset-left,0px));padding-right:max(24px,env(safe-area-inset-right,0px))}
.king-root section{border-bottom:1px solid var(--bd)}

/* Header */
.king-root header{position:sticky;top:env(safe-area-inset-top,0px);z-index:20;background:#000;border-bottom:1px solid var(--bd)}
.king-root header .c{display:flex;align-items:center;justify-content:space-between;height:62px;gap:12px}
.king-root .logo{display:flex;align-items:center;gap:8px;color:var(--gold)}
.king-root .logo b{font-family:var(--serif);font-weight:500;font-size:30px;color:var(--fg);letter-spacing:.02em;line-height:1;display:block}
.king-root .logo small{display:block;font-size:8px;letter-spacing:.04em;color:var(--mut);text-transform:uppercase;margin-top:2px}
.king-root nav{display:flex;gap:26px;font-size:12px;color:var(--mut)}
.king-root nav a:hover{color:var(--fg)}
.king-root .rt{display:flex;align-items:center;gap:14px}
.king-root .si{white-space:nowrap;font-size:13px;color:var(--mut);padding:6px 2px}
.king-root .si:hover{color:var(--gold)}
.king-root .ghost{border:1px solid rgba(201,164,92,.55);color:var(--gold);background:transparent;padding:11px 14px;font:600 11px var(--sans);letter-spacing:.04em;text-transform:uppercase;display:inline-flex;gap:8px;align-items:center;cursor:pointer;border-radius:3px;white-space:nowrap}
.king-root .ghost:hover{background:rgba(201,164,92,.08)}

/* Hero */
.king-root .hero{text-align:center;padding:48px 0 56px}
.king-root h1{font-family:var(--serif);font-weight:500;font-size:clamp(34px,5vw,58px);line-height:1.1;margin:0 auto 22px;max-width:800px;text-wrap:balance}
.king-root .lead{font-size:clamp(16px,2vw,19px);color:#d4d4d4;margin:0 0 34px}
.king-root .vid{position:relative;max-width:877px;height:min(500px,80vh);margin:0 auto;border:1px solid var(--bd);border-radius:4px;background:#000;overflow:hidden}
.king-root .vid video{width:100%;height:100%;object-fit:contain;display:block}
.king-root .ov{position:absolute;inset:0;border:0;background:rgba(0,0,0,.18);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:var(--fg);font:500 12px var(--sans);letter-spacing:.08em;text-transform:uppercase}
.king-root .play{width:50px;height:50px;border-radius:50%;border:1px solid var(--gold);background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;color:var(--gold)}

/* Countdown */
.king-root .cd{display:flex;justify-content:center;gap:48px;padding:44px 0 6px}
.king-root .cd div{text-align:center}
.king-root .cd b{display:block;font:500 46px/1 var(--serif);color:var(--gold);font-variant-numeric:lining-nums tabular-nums}
.king-root .cd span{font-size:9px;letter-spacing:.08em;color:var(--mut);text-transform:uppercase}
.king-root .when{text-align:center;color:var(--gold);font-size:12px;letter-spacing:.02em;text-transform:uppercase;margin:22px 0 10px}
.king-root .loc{text-align:center;color:var(--mut);font-size:11.5px;padding-bottom:26px;margin:0}
.king-root .livebar{max-width:620px;margin:30px auto 8px;border:1px solid rgba(201,164,92,.5);background:rgba(201,164,92,.07);border-radius:4px;padding:20px;text-align:center}
.king-root .livebar b{display:block;font:500 28px/1.1 var(--serif);color:var(--gold)}
.king-root .livebar p{margin:7px 0 16px;font-size:12.5px;color:var(--mut)}

/* Sections */
.king-root .sec{padding:70px 0}
.king-root .sec h2{font-family:var(--serif);font-weight:500;font-size:clamp(32px,4.4vw,44px);text-align:center;margin:0 0 44px}
.king-root .g4{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.king-root .k{border:1px solid var(--bd);border-radius:4px;padding:18px;min-height:198px}
.king-root .k .t{display:flex;justify-content:space-between;align-items:center;font-size:10px;color:var(--mut)}
.king-root .ic{width:34px;height:34px;border:1px solid rgba(201,164,92,.5);border-radius:50%;display:flex;align-items:center;justify-content:center;color:var(--gold);flex:none}
.king-root .k h3{font:500 22px/1.2 var(--serif);margin:28px 0 14px}
.king-root .k p{margin:0;font-size:11.5px;line-height:1.75;color:var(--mut)}

/* Tier cards */
.king-root .g2{display:grid;grid-template-columns:1fr 1fr;gap:18px;max-width:935px;margin:0 auto}
.king-root .p{border:1px solid var(--bd);border-radius:4px;padding:28px;display:flex;flex-direction:column}
.king-root .p.v{border-color:rgba(201,164,92,.55)}
.king-root .p .ey{display:flex;justify-content:space-between;align-items:center;font-size:10px;letter-spacing:.03em;color:var(--gold);text-transform:uppercase}
.king-root .p .h{display:flex;justify-content:space-between;align-items:flex-end;margin:26px 0 20px;gap:14px}
.king-root .p h3{font:500 34px/1 var(--serif);margin:0}
.king-root .pr{text-align:right}
.king-root .pr b{display:block;font:500 30px/1 var(--serif)}
.king-root .pr small{white-space:nowrap;font-size:8px;letter-spacing:.04em;color:var(--mut);text-transform:uppercase}
.king-root .p .d{font-size:12px;line-height:1.9;color:var(--mut);margin:0 0 22px;padding-bottom:22px;border-bottom:1px solid var(--bd)}
.king-root .p ul{list-style:none;margin:0 0 22px;padding:0;flex:1}
.king-root .p li{display:flex;gap:12px;font-size:11.5px;margin-bottom:14px;align-items:center}
.king-root .p li svg{color:var(--gold);flex:none}

/* Buttons */
.king-root .btn{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;padding:14px 18px;font:700 10.5px var(--sans);letter-spacing:.03em;text-transform:uppercase;border-radius:3px;cursor:pointer;border:1px solid var(--bd);background:transparent;color:var(--fg)}
.king-root .btn:hover{border-color:rgba(201,164,92,.5)}
.king-root .btn.gold{background:var(--gold);color:#111;border-color:var(--gold)}
.king-root .btn.gold:hover{background:#d8b570}
.king-root .btn.ctr{justify-content:center}
.king-root .btn:disabled{opacity:.5;cursor:not-allowed}
.king-root :focus-visible{outline:2px solid var(--gold);outline-offset:2px}

/* Footer */
.king-root footer .c{display:flex;justify-content:space-between;align-items:center;padding-top:34px;padding-bottom:6px;font-size:10px;color:var(--mut);gap:14px;flex-wrap:wrap}
.king-root footer .logo b{font-size:22px}
.king-root footer .l{display:flex;gap:18px;align-items:center;flex-wrap:wrap}
.king-root .disc{font-size:9.5px;color:var(--mut);padding-bottom:34px;line-height:1.7}

/* Modal */
.king-root .mo{position:fixed;inset:0;background:rgba(0,0,0,.8);display:none;align-items:center;justify-content:center;z-index:50;padding:16px}
.king-root .mo.on{display:flex}
.king-root .mb{background:#0a0a0a;border:1px solid var(--bd);border-radius:6px;width:100%;max-width:420px;padding:28px;position:relative;max-height:92vh;overflow:auto}
.king-root .mb h3{font:500 30px/1.1 var(--serif);margin:0 0 6px}
.king-root .mb .s{color:var(--mut);font-size:12px;margin:0 0 18px}
.king-root .x{position:absolute;top:10px;right:14px;background:none;border:0;color:var(--mut);font-size:24px;cursor:pointer;line-height:1}
.king-root .mb label{display:block;font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);margin:12px 0 6px}
.king-root .mb input{width:100%;background:#000;border:1px solid var(--bd);border-radius:3px;padding:13px;color:var(--fg);font:16px var(--sans)}
.king-root .mb input:focus{outline:none;border-color:var(--gold)}
.king-root .er{color:#ff8a7a;font-size:12px;min-height:16px;margin:10px 0 0}
.king-root .mb .btn{margin-top:14px}

/* Confirmation pages */
.king-root .stp{border-top:1px solid var(--bd);margin-top:18px;padding-top:16px;text-align:center}
.king-root .stp small{display:block;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--gold);margin-bottom:8px}
.king-root .stp b{display:block;font:500 20px var(--serif)}
.king-root .wrapnarrow{max-width:760px;margin:0 auto}
.king-root .paid{display:inline-flex;align-items:center;gap:8px;border:1px solid rgba(201,164,92,.5);background:rgba(201,164,92,.08);color:var(--gold);border-radius:3px;padding:9px 14px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;font-weight:700}
.king-root .cal{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px}
.king-root .cal a{justify-content:center}
.king-root .vidsm{max-width:420px;height:auto;aspect-ratio:9/16;margin:0 auto}
.king-root .vidsm video{object-fit:cover}


/* Host dashboard */
.king-root .adm{padding:46px 0 70px}
.king-root .admhead{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end;justify-content:space-between;margin-bottom:30px}
.king-root .admhead h1{font-size:clamp(30px,4vw,42px);margin:0;text-align:left;max-width:none}
.king-root .admhead .sub{color:var(--mut);font-size:11.5px;letter-spacing:.03em;text-transform:uppercase;margin:8px 0 0}
.king-root .acts{display:flex;gap:10px;flex-wrap:wrap}
.king-root .acts .btn{width:auto;padding:11px 15px}
.king-root .tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:26px}
.king-root .tile{border:1px solid var(--bd);border-radius:4px;padding:18px}
.king-root .tile small{display:block;font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--mut)}
.king-root .tile b{display:block;font:500 38px/1 var(--serif);color:var(--gold);margin-top:10px;font-variant-numeric:lining-nums tabular-nums}
.king-root .tile span{display:block;font-size:10.5px;color:var(--mut);margin-top:10px}
.king-root .bar{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:18px}
.king-root .tabs{display:flex;border:1px solid var(--bd);border-radius:3px;overflow:hidden}
.king-root .tabs button{background:transparent;border:0;color:var(--mut);font:700 10px var(--sans);letter-spacing:.06em;text-transform:uppercase;padding:10px 15px;cursor:pointer}
.king-root .tabs button[aria-selected="true"]{background:var(--gold);color:#111}
.king-root .search{flex:1;min-width:200px;max-width:340px;background:#000;border:1px solid var(--bd);border-radius:3px;padding:11px 13px;color:var(--fg);font:13px var(--sans)}
.king-root .search:focus{outline:none;border-color:var(--gold)}
.king-root .tbl{border:1px solid var(--bd);border-radius:4px;overflow-x:auto}
.king-root table{width:100%;border-collapse:collapse;font-size:12.5px;min-width:720px}
.king-root thead th{text-align:left;font:700 9.5px var(--sans);letter-spacing:.08em;text-transform:uppercase;color:var(--mut);padding:14px 16px;border-bottom:1px solid var(--bd);white-space:nowrap}
.king-root tbody td{padding:14px 16px;border-bottom:1px solid rgba(44,44,44,.6);vertical-align:middle}
.king-root tbody tr:last-child td{border-bottom:0}
.king-root tbody tr:hover{background:rgba(255,255,255,.015)}
.king-root .tag{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--bd);border-radius:3px;padding:4px 8px;font-size:9.5px;letter-spacing:.06em;text-transform:uppercase;font-weight:700;color:var(--mut)}
.king-root .tag.v{border-color:rgba(201,164,92,.5);color:var(--gold)}
.king-root .pay{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--bd);background:transparent;border-radius:3px;padding:5px 9px;font:700 9.5px var(--sans);letter-spacing:.05em;text-transform:uppercase;color:var(--mut);cursor:pointer}
.king-root .pay.on{border-color:rgba(201,164,92,.55);color:var(--gold);background:rgba(201,164,92,.08)}
.king-root .pay:disabled{opacity:.5;cursor:wait}
.king-root .empty{text-align:center;padding:64px 20px;color:var(--mut);font-size:13px}
.king-root .empty b{display:block;font:500 24px var(--serif);color:var(--fg);margin-bottom:8px}
.king-root .signin{max-width:400px;margin:70px auto;border:1px solid var(--bd);border-radius:6px;padding:30px;background:#0a0a0a}
.king-root .signin h1{font-size:32px;margin:0 0 6px;text-align:left;max-width:none}
.king-root .signin p.s{color:var(--mut);font-size:12px;margin:0 0 16px}
.king-root .signin label{display:block;font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);margin:12px 0 6px}
.king-root .signin input{width:100%;background:#000;border:1px solid var(--bd);border-radius:3px;padding:13px;color:var(--fg);font:16px var(--sans)}
.king-root .signin input:focus{outline:none;border-color:var(--gold)}
.king-root .note{font-size:10px;color:var(--mut);line-height:1.8;margin-top:16px;max-width:70ch}
@media(max-width:900px){.king-root .tiles{grid-template-columns:1fr 1fr}}
@media(max-width:700px){.king-root .tiles{grid-template-columns:1fr 1fr}.king-root .tile b{font-size:30px}}

@media(max-width:900px){
  .king-root .g4{grid-template-columns:1fr 1fr}
  .king-root .vid{height:auto;width:min(100%,calc(78svh*9/16));aspect-ratio:9/16;max-height:78svh}
  .king-root .vid video{object-fit:cover}
  .king-root .ov{justify-content:center}
}
@media(max-width:700px){
  .king-root .hero{padding:30px 0 40px}
  .king-root h1{font-size:clamp(30px,8.6vw,40px)}
  .king-root .vid{width:min(100%,calc(80svh*9/16))}
  .king-root nav{display:none}
  .king-root .g2{grid-template-columns:1fr}
  .king-root .g4{grid-template-columns:1fr}
  .king-root .cd{gap:22px}
  .king-root .cd b{font-size:36px}
  .king-root .sec{padding:50px 0}
  .king-root .ghost{padding:10px 11px}
  .king-root .c{padding-left:max(18px,env(safe-area-inset-left,0px));padding-right:max(18px,env(safe-area-inset-right,0px))}
  .king-root .p{padding:22px}
  .king-root .p h3{font-size:30px}
  .king-root .mb{padding:22px}
  .king-root .when{margin-top:14px}
  .king-root .cal{grid-template-columns:1fr}
}
@media(max-width:560px){.king-root .si{font-size:12px}.king-root .rt{gap:10px}}
@media(max-width:360px){.king-root .logo small{display:none}.king-root .ghost{font-size:10px}}
@media(prefers-reduced-motion:reduce){.king-root *{animation:none!important;transition:none!important}}
`;
