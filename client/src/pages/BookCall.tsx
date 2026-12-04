import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { OraviniMark } from "@/components/OraviniLogo";

const CALENDLY = "https://calendly.com/aryan07surana/30min";
const SECONDS = 10;

/** Shown once, right after onboarding: send new signups to book a call, with a clear way to continue instead. */
export default function BookCall() {
  const { user, isLoading } = useAuth();
  const [, navigate] = useLocation();
  const next = (() => { const n = new URLSearchParams(window.location.search).get("next") || "/select-plan"; return /^\/[a-zA-Z0-9\-_/]*$/.test(n) ? n : "/select-plan"; })();
  const [secs, setSecs] = useState(SECONDS);
  const [paused, setPaused] = useState(false);
  const bookUrl = `${CALENDLY}?${new URLSearchParams({ name: user?.name || "", email: user?.email || "" }).toString()}`;
  useEffect(() => {
    if (isLoading || !user || paused) return;
    if (secs <= 0) { window.location.assign(bookUrl); return; }
    const t = setTimeout(() => setSecs(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secs, paused, isLoading, user]);
  if (isLoading) return <div className="min-h-screen bg-white" role="status" />;
  if (!user) { navigate("/login"); return null; }
  return (
    <div className="min-h-screen" style={{ background: "#f7f9fd", color: "#101828" }}>
      <header className="max-w-md mx-auto px-5 py-5"><span className="flex items-center gap-2 font-bold"><OraviniMark size={26} />Oravini</span></header>
      <main className="max-w-md mx-auto px-5">
        <div className="rounded-2xl bg-white p-8 text-center space-y-4" style={{ border: "1px solid #e3e9f3", boxShadow: "0 8px 30px rgba(46,120,239,.08)" }} data-testid="book-call">
          <h1 className="text-2xl font-bold">Your answers are saved</h1>
          <p className="text-sm" style={{ color: "#5b6575" }}>Book a free 30 minute call with the Oravini team and we will go through your audit with you.{!paused && secs > 0 ? ` Taking you to the booking page in ${secs}...` : ""}</p>
          <a href={bookUrl} data-testid="book-call-go"><span className="block rounded-lg font-semibold px-6 py-3 cursor-pointer" style={{ background: "#2e78ef", color: "#ffffff" }}>Pick a time now</span></a>
          <button type="button" data-testid="book-call-skip" onClick={() => navigate(next)} className="text-sm underline" style={{ color: "#5b6575" }}>Not now, continue to my account</button>
        </div>
      </main>
    </div>
  );
}
