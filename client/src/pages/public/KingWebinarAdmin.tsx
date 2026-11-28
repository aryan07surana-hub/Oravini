// King Astrology — host sign-in and registrations dashboard
// (/king-astrology/admin). Its own sign-in, separate from any platform login:
// the session flag lives server-side in server/kingWebinar.ts.
import { useEffect, useMemo, useState } from "react";
import { Arrow, Check, KingShell } from "@/components/king/shared";
import { KING_EVENT, KING_PATHS, KING_WHOP } from "@shared/kingWebinar";

type Reg = {
  id: string; name: string; email: string; phone: string | null;
  tier: string; paid: boolean; paid_at: string | null; paid_source: string | null;
  amount_cents: number | null; currency: string | null; created_at: string;
};
type Totals = { all: number; general: number; vip: number; vipPaid: number; vipUnpaid: number; revenueCents: number };

const money = (cents: number, currency: string = KING_WHOP.currency) =>
  `${currency === "USD" ? "$" : ""}${(cents / 100).toFixed(2)}${currency === "USD" ? "" : ` ${currency}`}`;

function when(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "—"
    : d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

// ── Sign in ──────────────────────────────────────────────────────────────────
function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/king/admin/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const d = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(d.message || "Sign-in failed.");
      onDone();
    } catch (err: any) {
      setError(err?.message || "Sign-in failed."); setBusy(false);
    }
  };

  return (
    <KingShell>
      <div className="c">
        <div className="signin">
          <h1 className="serif">Host sign-in</h1>
          <p className="s">See every registration, General and VIP.</p>
          <form onSubmit={submit} noValidate data-testid="king-admin-signin">
            <label htmlFor="ka-e">Email</label>
            <input id="ka-e" type="email" value={email} autoComplete="username"
              onChange={e => setEmail(e.target.value)} placeholder="you@example.com" data-testid="king-admin-email" />
            <label htmlFor="ka-p">Password</label>
            <input id="ka-p" type="password" value={password} autoComplete="current-password"
              onChange={e => setPassword(e.target.value)} placeholder="Password" data-testid="king-admin-password" />
            <div className="er" role="alert" data-testid="king-admin-error">{error}</div>
            <button type="submit" className="btn gold ctr" disabled={busy} data-testid="king-admin-submit">
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    </KingShell>
  );
}

// ── Dashboard ────────────────────────────────────────────────────────────────
function Dashboard({ onSignedOut }: { onSignedOut: () => void }) {
  const [rows, setRows] = useState<Reg[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | "vip" | "general">("all");
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState<string | null>(null);

  const load = async () => {
    setLoading(true); setError("");
    try {
      const res = await fetch("/api/king/admin/registrations");
      if (res.status === 401) return onSignedOut();
      if (!res.ok) throw new Error("Could not load registrations.");
      const d = await res.json();
      setRows(Array.isArray(d.registrations) ? d.registrations : []);
      setTotals(d.totals || null);
    } catch (err: any) {
      setError(err?.message || "Could not load registrations.");
    } finally { setLoading(false); }
  };

  useEffect(() => { void load(); document.title = "Registrations — King Astrology"; }, []);

  const togglePaid = async (r: Reg) => {
    setSaving(r.id);
    try {
      const res = await fetch(`/api/king/admin/registrations/${r.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paid: !r.paid }),
      });
      if (res.status === 401) return onSignedOut();
      if (!res.ok) throw new Error();
      await load();
    } catch { setError("Could not update that row."); }
    finally { setSaving(null); }
  };

  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return rows
      .filter(r => filter === "all" || r.tier === filter)
      .filter(r => !n || r.name.toLowerCase().includes(n) || r.email.toLowerCase().includes(n) || (r.phone || "").toLowerCase().includes(n));
  }, [rows, filter, q]);

  const tabs: { k: "all" | "vip" | "general"; l: string; n: number }[] = [
    { k: "all", l: "Everyone", n: totals?.all ?? 0 },
    { k: "vip", l: "VIP", n: totals?.vip ?? 0 },
    { k: "general", l: "General", n: totals?.general ?? 0 },
  ];

  return (
    <KingShell>
      <div className="c adm">
        <div className="admhead">
          <div>
            <h1 className="serif">Registrations</h1>
            <p className="sub">{KING_EVENT.dateLine} &middot; {KING_EVENT.label}</p>
          </div>
          <div className="acts">
            <button type="button" className="btn" onClick={() => void load()} data-testid="king-admin-refresh">Refresh</button>
            <a className="btn" href="/api/king/admin/registrations.csv" data-testid="king-admin-csv">Export CSV</a>
            <button type="button" className="btn" data-testid="king-admin-signout"
              onClick={async () => { await fetch("/api/king/admin/logout", { method: "POST" }).catch(() => {}); onSignedOut(); }}>
              Sign out
            </button>
          </div>
        </div>

        <div className="tiles">
          <div className="tile" data-testid="king-total-all">
            <small>Total registered</small><b>{totals?.all ?? "—"}</b>
            <span>{totals?.general ?? 0} General &middot; {totals?.vip ?? 0} VIP</span>
          </div>
          <div className="tile" data-testid="king-total-vip-paid">
            <small>VIP paid</small><b>{totals?.vipPaid ?? "—"}</b>
            <span>{totals ? `${totals.vipUnpaid} awaiting payment` : ""}</span>
          </div>
          <div className="tile" data-testid="king-total-revenue">
            <small>VIP revenue</small><b>{totals ? money(totals.revenueCents) : "—"}</b>
            <span>{KING_WHOP.price} per VIP seat</span>
          </div>
          <div className="tile" data-testid="king-total-general">
            <small>General</small><b>{totals?.general ?? "—"}</b><span>Free access</span>
          </div>
        </div>

        <div className="bar">
          <div className="tabs" role="tablist" aria-label="Filter by tier">
            {tabs.map(t => (
              <button key={t.k} role="tab" type="button" aria-selected={filter === t.k}
                onClick={() => setFilter(t.k)} data-testid={`king-tab-${t.k}`}>
                {t.l} {t.n}
              </button>
            ))}
          </div>
          <input className="search" value={q} onChange={e => setQ(e.target.value)}
            placeholder="Search name, email or phone" aria-label="Search registrations" data-testid="king-admin-search" />
        </div>

        {error && <div className="er" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

        <div className="tbl">
          {loading ? (
            <div className="empty">Loading registrations&hellip;</div>
          ) : !shown.length ? (
            <div className="empty" data-testid="king-admin-empty">
              <b>{rows.length ? "Nothing matches that filter" : "No registrations yet"}</b>
              {rows.length ? "Try a different tier or search." : <>Share <span style={{ color: "var(--gold)" }}>{KING_PATHS.funnel}</span> to start filling this up.</>}
            </div>
          ) : (
            <table data-testid="king-admin-table">
              <thead>
                <tr>
                  <th scope="col">Name</th><th scope="col">Email</th><th scope="col">Phone</th>
                  <th scope="col">Access</th><th scope="col">Payment</th><th scope="col">Registered</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>{r.name}</td>
                    <td><a href={`mailto:${r.email}`} style={{ color: "var(--mut)" }}>{r.email}</a></td>
                    <td style={{ color: "var(--mut)", whiteSpace: "nowrap" }}>{r.phone || "—"}</td>
                    <td><span className={`tag${r.tier === "vip" ? " v" : ""}`}>{r.tier === "vip" ? "VIP" : "General"}</span></td>
                    <td>
                      {r.tier === "vip" ? (
                        <button type="button" className={`pay${r.paid ? " on" : ""}`} disabled={saving === r.id}
                          onClick={() => void togglePaid(r)} data-testid={`king-toggle-paid-${r.id}`}
                          title={r.paid ? `Paid${r.paid_source ? ` via ${r.paid_source}` : ""} — click to undo` : "Click to mark as paid"}>
                          {r.paid ? <><Check /> {money(r.amount_cents ?? KING_WHOP.amount * 100, r.currency || KING_WHOP.currency)}</> : "Unpaid"}
                        </button>
                      ) : <span style={{ color: "var(--mut)", fontSize: 10 }}>Free</span>}
                    </td>
                    <td style={{ color: "var(--mut)", whiteSpace: "nowrap" }}>{when(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <p className="note">
          VIP payments flip to paid on their own once the Whop webhook is registered. Until then &mdash; or if
          Whop ever misses one &mdash; click the payment cell to set it by hand.
        </p>
        <p style={{ marginTop: 22 }}>
          <a className="btn" href={KING_PATHS.funnel} style={{ width: "auto", display: "inline-flex" }}>
            Open the webinar page <Arrow />
          </a>
        </p>
      </div>
    </KingShell>
  );
}

export default function KingWebinarAdmin() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/king/admin/session");
        const d = await res.json().catch(() => ({} as any));
        setSignedIn(!!d.signedIn);
      } catch { setSignedIn(false); }
    })();
  }, []);

  if (signedIn === null) {
    return <KingShell><div className="c"><div className="empty" style={{ padding: "110px 20px" }}>Loading&hellip;</div></div></KingShell>;
  }
  return signedIn ? <Dashboard onSignedOut={() => setSignedIn(false)} /> : <SignIn onDone={() => setSignedIn(true)} />;
}
