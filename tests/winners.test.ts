import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "../server/storage";
import {
  FETCH_MAX_BYTES, WINNERS_ANALYSIS_CREDITS, WinnersError, _resetRateLimit, analyzeContent, assertPublicUrl, assertReadablePage,
  deps, defaultRequest, fetchPublicUrl, isPrivateAddress, loadSource, registerWinnersRoutes, type RawResponse,
} from "../server/routes/winners";
import { EXCERPT_MAX_CHARS, capExcerpt, detectSourceType, extractYoutubeId, normalizeWinnerAnalysis } from "../shared/winnersBoard";

const GOOD = { hook: "Stop scrolling: you're overpaying for ads", angle: "Cut CAC with creative testing", proof: "3 case studies, 42% lower CPA", cta: "Book a free audit", whyItWorked: "Specific number plus a clear next step." };
const LONG = "This is a pasted transcript about growing an audience with short form video. ".repeat(10);

async function rejects(p: Promise<unknown>, status: number, code?: string) {
  await assert.rejects(p, (e: any) => { assert.ok(e instanceof WinnersError, `expected WinnersError, got ${e}`); assert.equal(e.status, status); if (code) assert.equal(e.code, code); return true; });
}

// ── source-type validation ───────────────────────────────────────────────────
test("loadSource rejects unknown or missing source types and bad inputs", async () => {
  await rejects(loadSource({ sourceType: "tiktok", text: LONG }), 400, "bad_source_type");
  await rejects(loadSource({ sourceType: undefined, url: "https://a.com" }), 400, "bad_source_type");
  await rejects(loadSource({ sourceType: "transcript" }), 400, "missing_text");
  await rejects(loadSource({ sourceType: "pdf_text", text: "too short" }), 400, "text_too_short");
  await rejects(loadSource({ sourceType: "transcript", text: "x".repeat(100_001) }), 400, "text_too_long");
  await rejects(loadSource({ sourceType: "url_page" }), 400, "missing_url");
  await rejects(loadSource({ sourceType: "url_page", url: "not a url" }), 400, "bad_url");
  await rejects(loadSource({ sourceType: "url_youtube", url: "https://example.com/watch?v=abc" }), 400, "bad_url");
  await rejects(loadSource({ sourceType: "url_instagram", url: "https://example.com/reel/abc" }), 400, "bad_url");
  await rejects(loadSource({ sourceType: "url_page", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }), 400, "wrong_source_type");
});

test("loadSource uses pasted text directly and the YouTube transcript function for YouTube links", async () => {
  const t = await loadSource({ sourceType: "pdf_text", text: `  ${LONG}  `, title: "  My   doc " });
  assert.equal(t.title, "My doc");
  assert.equal(t.url, null);
  assert.equal(t.text, LONG.trim());
  let asked = "";
  const y = await loadSource({ sourceType: "url_youtube", url: "https://youtu.be/dQw4w9WgXcQ?t=5", title: "Given" }, { transcript: async (id) => { asked = id; return { text: "hello transcript" }; } });
  assert.equal(asked, "dQw4w9WgXcQ");
  assert.equal(y.text, "hello transcript");
  assert.equal(y.title, "Given");
});

test("source helpers", () => {
  assert.equal(extractYoutubeId("https://www.youtube.com/shorts/abcDEF12345"), "abcDEF12345");
  assert.equal(extractYoutubeId("https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(detectSourceType("https://www.instagram.com/reel/Cxyz/"), "url_instagram");
  assert.equal(detectSourceType("https://example.com/pricing"), "url_page");
  assert.equal(detectSourceType("just some pasted words https://example.com"), "transcript");
});

// ── excerpt cap ──────────────────────────────────────────────────────────────
test("capExcerpt caps length and normalises whitespace", () => {
  assert.equal(capExcerpt("a".repeat(EXCERPT_MAX_CHARS + 500)).length, EXCERPT_MAX_CHARS);
  assert.equal(capExcerpt("  short \r\n\r\n\r\n\r\ntext  "), "short\n\ntext");
  assert.equal(capExcerpt("abcdef", 3), "abc");
});

// ── analysis shape ───────────────────────────────────────────────────────────
test("normalizeWinnerAnalysis returns the fixed shape and fails closed", () => {
  assert.deepEqual(normalizeWinnerAnalysis(GOOD), GOOD);
  assert.deepEqual(normalizeWinnerAnalysis(JSON.stringify({ analysis: GOOD })), GOOD);
  const partial = normalizeWinnerAnalysis({ hook: "H", why_it_worked: "W", cta: ["a", "b"], extra: "ignored", proof: 5 });
  assert.deepEqual(partial, { hook: "H", angle: "", proof: "", cta: "a b", whyItWorked: "W" });
  assert.deepEqual(Object.keys(partial!).sort(), ["angle", "cta", "hook", "proof", "whyItWorked"]);
  assert.equal(normalizeWinnerAnalysis({ whyItWorked: "only this" }), null);
  assert.equal(normalizeWinnerAnalysis("not json"), null);
  assert.equal(normalizeWinnerAnalysis(null), null);
  assert.ok(normalizeWinnerAnalysis({ hook: "x".repeat(2000) })!.hook.length <= 500);
});

test("analyzeContent calls the injected analyser with capped content context", async () => {
  let seen: any;
  const out = await analyzeContent("body", { title: "T", sourceType: "transcript" }, { analyze: async (c, ctx) => { seen = { c, ctx }; return GOOD; } });
  assert.deepEqual(out, GOOD);
  assert.deepEqual(seen, { c: "body", ctx: { title: "T", sourceType: "transcript" } });
});

test("credits stay at 0 until the owner approves a price", () => {
  assert.equal(WINNERS_ANALYSIS_CREDITS, 0);
});

// ── private-IP blocking ──────────────────────────────────────────────────────
test("isPrivateAddress blocks private / loopback / link-local / reserved ranges and allows public ones", () => {
  for (const ip of ["127.0.0.1", "127.255.255.254", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "198.18.0.1",
    "::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "::ffff:10.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:db8::1", "not-an-ip", ""]) {
    assert.equal(isPrivateAddress(ip), true, `${ip} should be blocked`);
  }
  for (const ip of ["8.8.8.8", "1.1.1.1", "93.184.216.34", "172.32.0.1", "172.15.255.255", "100.63.255.255", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) {
    assert.equal(isPrivateAddress(ip), false, `${ip} should be allowed`);
  }
});

test("assertPublicUrl blocks private literals, internal names, bad schemes/ports/credentials and private DNS answers", async () => {
  const never = async () => { throw new Error("resolver must not be called"); };
  for (const u of ["http://127.0.0.1/", "http://localhost/x", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://2130706433/", "http://0x7f.1/", "http://box.internal/", "http://printer.local/"]) {
    await rejects(assertPublicUrl(u, never), 400, "private_address");
  }
  await rejects(assertPublicUrl("ftp://example.com/", never), 400, "bad_url");
  await rejects(assertPublicUrl("file:///etc/passwd", never), 400, "bad_url");
  await rejects(assertPublicUrl("https://user:pw@example.com/", never), 400, "bad_url");
  await rejects(assertPublicUrl("http://example.com:6379/", never), 400, "bad_url");
  await rejects(assertPublicUrl("http://rebind.example/", async () => ["8.8.8.8", "10.0.0.5"]), 400, "private_address");
  await rejects(assertPublicUrl("http://gone.example/", async () => { throw new Error("ENOTFOUND"); }), 422, "dns_failed");
  const ok = await assertPublicUrl("https://example.com/a", async () => ["93.184.216.34"]);
  assert.equal(ok.address, "93.184.216.34");
});

function res(status: number, headers: Record<string, string>, body = ""): RawResponse {
  return { status, headers, body: Buffer.from(body), truncated: false };
}

test("fetchPublicUrl re-checks every redirect hop and never forwards auth", async () => {
  const resolve = async (h: string) => (h === "evil.example" ? ["10.0.0.9"] : h === "meta.example" ? ["169.254.169.254"] : ["93.184.216.34"]);
  // public -> redirect to a host that resolves to a private address
  await rejects(fetchPublicUrl("https://start.example/", { resolve, request: async (t) => t.url.hostname === "start.example" ? res(302, { location: "https://evil.example/x" }) : res(200, {}, "secret") }), 400, "private_address");
  // public -> redirect straight to a private IP literal (relative + absolute forms)
  await rejects(fetchPublicUrl("https://start.example/", { resolve, request: async () => res(301, { location: "http://169.254.169.254/latest/meta-data/" }) }), 400, "private_address");
  await rejects(fetchPublicUrl("https://start.example/", { resolve, request: async () => res(307, { location: "http://127.0.0.1:80/" }) }), 400, "private_address");
  // redirect loop is bounded
  await rejects(fetchPublicUrl("https://start.example/", { resolve, request: async () => res(302, { location: "/again" }) }), 422, "too_many_redirects");
  // happy path: relative redirect followed, request carries only the target (no headers argument at all)
  const seen: string[] = [];
  const page = await fetchPublicUrl("https://start.example/a", { resolve, request: async (t, o) => {
    seen.push(t.url.pathname); assert.deepEqual(Object.keys(t).sort(), ["address", "family", "url"]); assert.ok(o.deadline > Date.now());
    return t.url.pathname === "/a" ? res(302, { location: "/b" }) : res(200, { "content-type": "text/html" }, "<p>hi</p>");
  } });
  assert.deepEqual(seen, ["/a", "/b"]);
  assert.equal(page.finalUrl, "https://start.example/b");
});

test("real fetcher: refuses loopback before opening any socket (no server on 127.0.0.1 is ever reached)", async () => {
  const http = await import("node:http");
  let hit = false;
  const srv = http.createServer((_q, r) => { hit = true; r.end("secret"); });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const port = (srv.address() as any).port;
  try {
    await rejects(fetchPublicUrl(`http://127.0.0.1:${port}/`), 400, "private_address");
    await rejects(fetchPublicUrl(`http://localhost:${port}/`), 400, "private_address");
    assert.equal(hit, false);
  } finally { srv.close(); }
  assert.ok(FETCH_MAX_BYTES >= 900_000 && FETCH_MAX_BYTES <= 1_100_000);
});

// ── login-wall / private page handling ───────────────────────────────────────
const page = (over: Partial<Parameters<typeof assertReadablePage>[0]>) => ({ finalUrl: "https://shop.example/offer", status: 200, contentType: "text/html", text: "", truncated: false, ...over });

test("assertReadablePage gives clear errors for login walls, 403s, non-HTML and empty pages", () => {
  const throwsCode = (fn: () => unknown, code: string) => assert.throws(fn, (e: any) => e instanceof WinnersError && e.code === code);
  throwsCode(() => assertReadablePage(page({ status: 403 }), "url_page"), "login_wall");
  throwsCode(() => assertReadablePage(page({ finalUrl: "https://shop.example/login?next=/offer" }), "url_page"), "login_wall");
  throwsCode(() => assertReadablePage(page({ text: '<html><body><form><input type="password"></form>Sign in</body></html>' }), "url_page"), "login_wall");
  throwsCode(() => assertReadablePage(page({ status: 404 }), "url_page"), "not_found");
  throwsCode(() => assertReadablePage(page({ contentType: "application/pdf" }), "url_page"), "unsupported_type");
  throwsCode(() => assertReadablePage(page({ text: "<html><body><div id=app></div><script>x</script></body></html>" }), "url_page"), "no_content");
  const ok = assertReadablePage(page({ text: `<html><head><title>Big Offer</title><meta name="description" content="Save time."></head><body><h1>Big Offer</h1><p>${"Real copy that sells well. ".repeat(10)}</p><script>track()</script></body></html>` }), "url_page");
  assert.equal(ok.title, "Big Offer");
  assert.ok(ok.text.includes("Real copy that sells well.") && !ok.text.includes("track()"));
});

test("Instagram permalinks that hit a login wall return the documented error", () => {
  const igPage = (over: any) => page({ finalUrl: "https://www.instagram.com/reel/Cabc123/", ...over });
  for (const p of [
    igPage({ finalUrl: "https://www.instagram.com/accounts/login/?next=/reel/Cabc123/" }),
    igPage({ text: "<html><head><title>Instagram</title></head><body>Log in</body></html>" }),
    igPage({ text: '<html><head><meta property="og:description" content="Create an account or log in to Instagram - Share what you\'re into with the people who get you."></head></html>' }),
  ]) assert.throws(() => assertReadablePage(p, "url_instagram"), (e: any) => e instanceof WinnersError && e.code === "instagram_login_wall" && /paste/i.test(e.message));
  const ok = assertReadablePage(igPage({ text: '<html><head><meta property="og:title" content="Creator on Instagram"><meta property="og:description" content="3 hooks I use to double watch time: question, number, pattern interrupt. Save this."></head></html>' }), "url_instagram");
  assert.match(ok.text, /3 hooks/);
});

// ── routes: owner-only delete, create/list/reanalyze, no charge ──────────────
type Row = Record<string, any>;
function harness() {
  const rows: Row[] = [];
  let seq = 0;
  const calls: string[] = [];
  (pool as any).query = async (sql: string, p: any[] = []) => {
    const q = sql.replace(/\s+/g, " ").trim();
    calls.push(q.split(" ").slice(0, 3).join(" "));
    if (q.startsWith("CREATE")) return { rows: [] };
    if (q.startsWith("INSERT INTO winners_items")) {
      const row = { id: `id-${++seq}`, user_id: p[0], source_type: p[1], url: p[2], title: p[3], content_excerpt: p[4], analysis: JSON.parse(p[5]), created_at: new Date(2026, 0, seq) };
      rows.push(row); return { rows: [row] };
    }
    if (q.startsWith("SELECT * FROM winners_items WHERE user_id")) return { rows: rows.filter(r => r.user_id === p[0]).sort((a, b) => +b.created_at - +a.created_at) };
    if (q.startsWith("SELECT * FROM winners_items WHERE id")) return { rows: rows.filter(r => r.id === p[0] && r.user_id === p[1]) };
    if (q.startsWith("DELETE FROM winners_items")) {
      const i = rows.findIndex(r => r.id === p[0] && r.user_id === p[1]);
      return { rows: i < 0 ? [] : rows.splice(i, 1).map(r => ({ id: r.id })) };
    }
    if (q.startsWith("UPDATE winners_items")) { const r = rows.find(x => x.id === p[0] && x.user_id === p[1]); if (r) r.analysis = JSON.parse(p[2]); return { rows: r ? [r] : [] }; }
    throw new Error("unexpected sql: " + q);
  };
  const routes: Record<string, any> = {};
  const reg = (m: string) => (p: string, ...h: any[]) => { routes[`${m} ${p}`] = h[h.length - 1]; };
  registerWinnersRoutes({ get: reg("GET"), post: reg("POST"), delete: reg("DELETE") } as any, (_q, _s, n) => n());
  const call = async (key: string, userId: string, opts: { body?: any; params?: any } = {}) => {
    let status = 200, body: any;
    const r: any = { status(s: number) { status = s; return r; }, json(b: any) { body = b; return r; } };
    await routes[key]({ user: { id: userId, plan: "free" }, body: opts.body || {}, params: opts.params || {} }, r);
    return { status, body };
  };
  return { rows, call, calls };
}

test("routes: create, list newest-first scoped to owner, reanalyze, owner-only delete", async () => {
  _resetRateLimit();
  const h = harness();
  let n = 0;
  deps.analyze = async () => ({ ...GOOD, hook: `hook ${++n}` });
  try {
    const a = await h.call("POST /api/winners", "alice", { body: { sourceType: "transcript", text: LONG, title: "One" } });
    assert.equal(a.status, 201);
    assert.equal(a.body.sourceType, "transcript");
    assert.deepEqual(Object.keys(a.body.analysis).sort(), ["angle", "cta", "hook", "proof", "whyItWorked"]);
    const huge = await h.call("POST /api/winners", "alice", { body: { sourceType: "pdf_text", text: "word ".repeat(10_000), title: "Two" } });
    assert.equal(huge.status, 201);
    assert.equal(huge.body.contentExcerpt.length <= EXCERPT_MAX_CHARS, true);
    await h.call("POST /api/winners", "bob", { body: { sourceType: "transcript", text: LONG, title: "Bob's" } });

    const list = await h.call("GET /api/winners", "alice");
    assert.deepEqual(list.body.items.map((i: any) => i.title), ["Two", "One"]); // newest first, no bob rows

    // another user cannot delete or reanalyze it
    const bobId = h.rows.find(r => r.user_id === "bob")!.id;
    assert.equal((await h.call("DELETE /api/winners/:id", "alice", { params: { id: bobId } })).status, 404);
    assert.equal((await h.call("POST /api/winners/:id/reanalyze", "alice", { params: { id: bobId } })).status, 404);
    assert.equal(h.rows.length, 3);
    // owner can
    const re = await h.call("POST /api/winners/:id/reanalyze", "alice", { params: { id: a.body.id } });
    assert.equal(re.status, 200);
    assert.match(re.body.analysis.hook, /^hook \d+$/);
    assert.equal((await h.call("DELETE /api/winners/:id", "alice", { params: { id: a.body.id } })).status, 200);
    assert.equal((await h.call("DELETE /api/winners/:id", "alice", { params: { id: a.body.id } })).status, 404);
    assert.equal(h.rows.length, 2);
    // invalid source type is a 400 and writes nothing
    const bad = await h.call("POST /api/winners", "alice", { body: { sourceType: "reddit", text: LONG } });
    assert.equal(bad.status, 400);
    assert.equal(h.rows.length, 2);
  } finally { delete deps.analyze; }
});

test("routes: failed fetch returns a clear 4xx, saves nothing, and no AI call is made", async () => {
  _resetRateLimit();
  const h = harness();
  let aiCalls = 0;
  deps.analyze = async () => { aiCalls++; return GOOD; };
  deps.resolve = async () => ["93.184.216.34"];
  deps.request = async () => res(200, { "content-type": "text/html" }, "<html><body>Log in</body><input type=password></html>");
  try {
    const priv = await h.call("POST /api/winners", "alice", { body: { sourceType: "url_page", url: "http://169.254.169.254/latest/meta-data/" } });
    assert.equal(priv.status, 400);
    assert.match(priv.body.message, /private or internal/);
    const ig = await h.call("POST /api/winners", "alice", { body: { sourceType: "url_instagram", url: "https://www.instagram.com/reel/Cabc123/" } });
    assert.equal(ig.status, 422);
    assert.equal(ig.body.code, "instagram_login_wall");
    const wall = await h.call("POST /api/winners", "alice", { body: { sourceType: "url_page", url: "https://members.example/area" } });
    assert.equal(wall.status, 422);
    assert.equal(wall.body.code, "login_wall");
    assert.equal(aiCalls, 0);
    assert.equal(h.rows.length, 0);
  } finally { delete deps.analyze; delete deps.resolve; delete deps.request; }
});

// Exercises the real socket code against a local server. The SSRF guard is bypassed on purpose here (the target is built by hand),
// so this checks the byte cap, deadline and outgoing headers, not the address policy.
test("defaultRequest: ~1MB cap, deadline, and no cookie/authorization headers", async () => {
  const http = await import("node:http");
  let seen: http.IncomingHttpHeaders = {};
  const srv = http.createServer((q, r) => {
    seen = q.headers;
    if (q.url === "/big") { r.writeHead(200, { "content-type": "text/plain" }); r.write("a".repeat(600_000)); r.write("b".repeat(600_000)); r.end("c".repeat(600_000)); }
    else if (q.url === "/slow") { r.writeHead(200); r.write("start"); /* never ends */ }
    else r.end("ok");
  });
  await new Promise<void>(r => srv.listen(0, "127.0.0.1", r));
  const port = (srv.address() as any).port;
  const target = (p: string) => ({ url: new URL(`http://127.0.0.1:${port}${p}`), address: "127.0.0.1", family: 4 as const });
  try {
    const big = await defaultRequest(target("/big"), { deadline: Date.now() + 5000 });
    assert.equal(big.truncated, true);
    assert.equal(big.body.length, FETCH_MAX_BYTES);
    const ok = await defaultRequest(target("/ok"), { deadline: Date.now() + 5000 });
    assert.equal(ok.body.toString(), "ok");
    assert.equal(seen.cookie, undefined);
    assert.equal(seen.authorization, undefined);
    assert.equal(seen["accept-encoding"], "identity");
    await rejects(defaultRequest(target("/slow"), { deadline: Date.now() + 300 }), 504, "timeout");
  } finally { srv.closeAllConnections(); srv.close(); }
});
