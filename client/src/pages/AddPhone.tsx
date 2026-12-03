import { useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { OraviniMark } from "@/components/OraviniLogo";

/** One-time step for accounts with no phone (Google/Facebook signup, older accounts). */
export default function AddPhone() {
  const { user, isLoading } = useAuth();
  const [, navigate] = useLocation();
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  if (isLoading) return <div className="min-h-screen bg-white" role="status" />;
  if (!user) { navigate("/login"); return null; }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try {
      const r = await apiRequest("POST", "/api/user/phone", { phone });
      const j = await r.json().catch(() => ({}));
      if (j && j.id) queryClient.setQueryData(["/api/auth/me"], j);
      await queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      navigate("/");
    } catch (e: any) { setErr(String(e?.message || "").replace(/^\d+:\s*/, "").replace(/^\{.*"message":"([^"]+)".*$/, "$1") || "Enter a valid phone number with country code"); }
    finally { setBusy(false); }
  }
  return (
    <div className="min-h-screen" style={{ background: "#f7f9fd", color: "#101828" }}>
      <header className="max-w-md mx-auto px-5 py-5"><span className="flex items-center gap-2 font-bold"><OraviniMark size={26} />Oravini</span></header>
      <main className="max-w-md mx-auto px-5">
        <form onSubmit={save} className="rounded-2xl bg-white p-6 space-y-4" style={{ border: "1px solid #e3e9f3", boxShadow: "0 8px 30px rgba(46,120,239,.08)" }} data-testid="add-phone-form">
          <h1 className="text-2xl font-bold">One last thing</h1>
          <p className="text-sm" style={{ color: "#5b6575" }}>Add your phone number so the Oravini team can reach you about your account and your audit. We do not share it.</p>
          <label htmlFor="add-phone" className="text-sm font-medium block">Phone (with country code)</label>
          <input id="add-phone" data-testid="add-phone" type="tel" autoComplete="tel" placeholder="+1 415 555 0100" value={phone} onChange={e => setPhone(e.target.value)}
            className="w-full rounded-lg px-3 py-3 text-sm" style={{ border: "1px solid #d0d9e8", background: "#fff", color: "#101828" }} />
          {err && <p className="text-sm text-red-600" role="alert" data-testid="add-phone-error">{err}</p>}
          <button type="submit" disabled={busy || !phone.trim()} data-testid="add-phone-save" className="w-full rounded-lg font-semibold py-3 disabled:opacity-60" style={{ background: "#2e78ef", color: "#ffffff" }}>{busy ? "Saving..." : "Continue"}</button>
        </form>
      </main>
    </div>
  );
}
