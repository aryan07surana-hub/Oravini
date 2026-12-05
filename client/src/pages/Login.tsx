import { useState, useEffect, useRef } from "react";
import PhoneInput from "@/components/PhoneInput";
import { OraviniMark } from "@/components/OraviniLogo";
import { useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Eye, EyeOff, Lock, Mail, ArrowLeft, User, Phone } from "lucide-react";
import { SiGoogle, SiFacebook } from "react-icons/si";
import { Turnstile } from "@/components/Turnstile";
const oraviniLogoPath = "/oravini-logo.png";

const GOLD = "#2e78ef";

type Tab = "login" | "register" | "forgot";

function AnimatedBackground() {
  const ref = useRef<HTMLCanvasElement>(null);
  const mouse = useRef({ x: -999, y: -999 });
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    let raf: number;
    const resize = () => { canvas.width = canvas.offsetWidth; canvas.height = canvas.offsetHeight; };
    resize();
    window.addEventListener("resize", resize);
    const N = 36;
    type P = { x: number; y: number; vx: number; vy: number; r: number; o: number };
    const ps: P[] = Array.from({ length: N }, () => ({
      x: Math.random() * canvas.width, y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.22, vy: (Math.random() - 0.5) * 0.22,
      r: Math.random() * 1.3 + 0.3, o: Math.random() * 0.22 + 0.05,
    }));
    const onMouse = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.current = { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    window.addEventListener("mousemove", onMouse);
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const { x: mx, y: my } = mouse.current;
      ps.forEach(p => {
        const dx = p.x - mx, dy = p.y - my, d = Math.sqrt(dx * dx + dy * dy);
        if (d < 90) { p.vx += (dx / d) * 0.016; p.vy += (dy / d) * 0.016; }
        p.vx *= 0.99; p.vy *= 0.99; p.x += p.vx; p.y += p.vy;
        if (p.x < 0) p.x = canvas.width; if (p.x > canvas.width) p.x = 0;
        if (p.y < 0) p.y = canvas.height; if (p.y > canvas.height) p.y = 0;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${p.o})`; ctx.fill();
      });
      for (let i = 0; i < ps.length; i++) {
        for (let j = i + 1; j < ps.length; j++) {
          const dx = ps[i].x - ps[j].x, dy = ps[i].y - ps[j].y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < 100) {
            ctx.beginPath(); ctx.moveTo(ps[i].x, ps[i].y); ctx.lineTo(ps[j].x, ps[j].y);
            ctx.strokeStyle = `rgba(255,255,255,${0.09 * (1 - d / 100)})`; ctx.lineWidth = 0.5; ctx.stroke();
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); window.removeEventListener("mousemove", onMouse); };
  }, []);
  return <canvas ref={ref} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />;
}

export default function Login() {
  const { user, isLoading } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const params = new URLSearchParams(window.location.search);
  const redirectTo = params.get("redirect");
  const tabParam = params.get("tab");

  const [tab, setTab] = useState<Tab>(tabParam === "register" ? "register" : "login");
  const [googleHint, setGoogleHint] = useState(false);
  const [fbHint, setFbHint] = useState(false);
  const [loginCaptcha, setLoginCaptcha] = useState(""); const [loginCaptchaReset, setLoginCaptchaReset] = useState(0);
  const [regCaptcha, setRegCaptcha] = useState(""); const [regCaptchaReset, setRegCaptchaReset] = useState(0);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirm, setRegConfirm] = useState("");
  const [regPhone, setRegPhone] = useState("");
  // Prefill from the free audit (name/email/phone captured there).
  useEffect(() => {
    try {
      const c = JSON.parse(sessionStorage.getItem("oravini.audit.contact") || "null");
      if (c) { setRegName(n => n || c.name || ""); setRegEmail(e => e || c.email || ""); setRegPhone(ph => ph || c.phone || ""); }
    } catch {}
  }, []);
  const [showRegPw, setShowRegPw] = useState(false);

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotCode, setForgotCode] = useState("");
  const [forgotNewPw, setForgotNewPw] = useState("");
  const [forgotConfirmPw, setForgotConfirmPw] = useState("");
  const [forgotStep, setForgotStep] = useState<"email" | "code" | "done">("email");
  const [showForgotPw, setShowForgotPw] = useState(false);

  useEffect(() => {
    if (!isLoading && user) {
      if (user.email === "oravini@gmail.com") return navigate("/portal");
      if (user.role === "admin") return navigate("/admin");
      if (redirectTo === "audit") return navigate("/audit");
      if (redirectTo && redirectTo.startsWith("/")) return navigate(redirectTo);
      navigate(!(user as any).surveyCompleted ? "/onboarding" : user.planConfirmed ? "/dashboard" : "/select-plan");
    }
  }, [user, isLoading]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const error = p.get("error");
    const msg = p.get("msg");
    if (error === "google_failed") {
      toast({ title: "Google sign-in failed", description: msg ? decodeURIComponent(msg) : "Could not sign in with Google.", variant: "destructive" });
      window.history.replaceState({}, "", "/login");
    } else if (error === "facebook_failed") {
      toast({ title: "Facebook sign-in failed", description: msg ? decodeURIComponent(msg) : "Could not sign in with Facebook.", variant: "destructive" });
      window.history.replaceState({}, "", "/login");
    } else if (error === "whop_failed") {
      toast({ title: "Whop sign-in failed", description: msg ? decodeURIComponent(msg) : "Could not sign in with Whop.", variant: "destructive" });
      window.history.replaceState({}, "", "/login");
    }
  }, []);

  const redirectAfterAuth = (u: any) => {
    queryClient.setQueryData(["/api/auth/me"], u);
    if (u.email === "oravini@gmail.com") return navigate("/portal");
    if (u.role === "admin") return navigate("/admin");
    if (redirectTo === "audit") return navigate("/audit");
    if (redirectTo && redirectTo.startsWith("/")) return navigate(redirectTo);
    navigate(!u.surveyCompleted ? "/onboarding" : u.planConfirmed ? "/dashboard" : "/select-plan");
  };

  const login = useMutation({
    mutationFn: () => apiRequest("POST", "/api/auth/login", { email, password, turnstileToken: loginCaptcha }),
    onSettled: () => setLoginCaptchaReset(n => n + 1),
    onSuccess: redirectAfterAuth,
    onError: (err: any) => {
      if (err.message === "NO_ACCOUNT") {
        setTab("register"); setRegEmail(email);
        toast({ title: "No account found", description: "Create an account below to get started.", variant: "destructive" });
      } else if (err.message === "GOOGLE_ACCOUNT") {
        setGoogleHint(true);
        toast({ title: "This account uses Google sign-in", description: "Click 'Continue with Google' to log in.", variant: "destructive" });
      } else if (err.message === "FACEBOOK_ACCOUNT") {
        setFbHint(true);
        toast({ title: "This account uses Facebook sign-in", description: "Click 'Continue with Facebook' to log in.", variant: "destructive" });
      } else {
        toast({ title: "Login failed", description: err.message, variant: "destructive" });
      }
    },
  });

  const register = useMutation({
    mutationFn: async () => {
      if (!regName.trim()) throw new Error("Full name is required");
      if (!regEmail.trim()) throw new Error("Email is required");
      if (regPhone.replace(/\D/g, "").length < 7) throw new Error("A valid phone number with country code is required");
      if (regPassword.length < 8) throw new Error("Password must be at least 8 characters");
      if (regPassword !== regConfirm) throw new Error("Passwords do not match");
      // Read referral code: prefer URL ?ref= param, fallback to cookie
      const urlRef = new URLSearchParams(window.location.search).get("ref");
      const refCookie = document.cookie.split(";").map(c => c.trim()).find(c => c.startsWith("referral_code="));
      const referralCode = urlRef || (refCookie ? decodeURIComponent(refCookie.split("=").slice(1).join("=")) : undefined);
      // If we got the code from URL param only, fire the track API to also set the cookie for Google sign-in path
      if (urlRef && !refCookie) {
        fetch(`/api/referral/track?code=${encodeURIComponent(urlRef)}`).catch(() => {});
      }
      return apiRequest("POST", "/api/auth/register", { name: regName.trim(), email: regEmail.trim(), phone: regPhone.trim(), password: regPassword, turnstileToken: regCaptcha, ...(referralCode ? { referralCode } : {}) });
    },
    onSettled: () => setRegCaptchaReset(n => n + 1),
    onSuccess: redirectAfterAuth,
    onError: (err: any) => toast({ title: "Registration failed", description: err.message, variant: "destructive" }),
  });

  const sendResetCode = useMutation({
    mutationFn: () => apiRequest("POST", "/api/auth/forgot-password", { email: forgotEmail.trim() }),
    onSuccess: () => {
      setForgotStep("code");
      toast({ title: "Code sent!", description: "Check your email for the 6-digit reset code." });
    },
    onError: (err: any) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const resetPassword = useMutation({
    mutationFn: async () => {
      if (!forgotCode || forgotCode.length !== 6) throw new Error("Enter the 6-digit code from your email");
      if (!forgotNewPw) throw new Error("Enter a new password");
      if (forgotNewPw !== forgotConfirmPw) throw new Error("Passwords do not match");
      return apiRequest("POST", "/api/auth/reset-password", { email: forgotEmail.trim(), code: forgotCode.trim(), newPassword: forgotNewPw });
    },
    onSuccess: () => {
      setForgotStep("done");
      toast({ title: "Password reset!", description: "You can now sign in with your new password." });
    },
    onError: (err: any) => toast({ title: "Reset failed", description: err.message, variant: "destructive" }),
  });

  const [whopEnabled, setWhopEnabled] = useState(false);
  useEffect(() => {
    fetch("/api/auth/whop/enabled").then(r => r.json()).then(d => setWhopEnabled(!!d?.enabled)).catch(() => {});
  }, []);

  if (isLoading) return null;

  // Build Google auth URL carrying ref code so it survives the OAuth redirect
  const googleAuthUrl = (() => {
    const urlRef = new URLSearchParams(window.location.search).get("ref");
    const refCookie = document.cookie.split(";").map(c => c.trim()).find(c => c.startsWith("referral_code="));
    const refCode = urlRef || (refCookie ? decodeURIComponent(refCookie.split("=").slice(1).join("=")) : null);
    const params = new URLSearchParams();
    if (redirectTo) params.set("redirect", redirectTo);
    if (refCode) params.set("ref", refCode);
    const qs = params.toString();
    return `/api/auth/google${qs ? `?${qs}` : ""}`;
  })();

  const facebookAuthUrl = (() => {
    const urlRef = new URLSearchParams(window.location.search).get("ref");
    const params = new URLSearchParams();
    if (urlRef) params.set("ref", urlRef);
    const qs = params.toString();
    return `/api/auth/facebook${qs ? `?${qs}` : ""}`;
  })();

  const whopBtn = whopEnabled ? (
    <div className="mt-3">
      <a href={`/api/auth/whop${new URLSearchParams(window.location.search).get("ref") ? `?ref=${encodeURIComponent(new URLSearchParams(window.location.search).get("ref") as string)}` : ""}`} data-testid="button-whop-login">
        <Button type="button" className="w-full h-11 font-medium gap-2 transition-all duration-300"
          style={{ border: "1px solid #d6dde8", background: "#ffffff", color: "#344054" }}>
          <span className="inline-flex items-center justify-center w-4 h-4 rounded-sm text-[10px] font-bold" style={{ background: "#FA4616", color: "#fff" }}>W</span>
          Continue with Whop
        </Button>
      </a>
    </div>
  ) : null;

  const googleBtn = (
    <div>
      <a href={googleAuthUrl} data-testid="button-google-login">
        <Button type="button" className="w-full h-11 font-medium gap-2 transition-all duration-300"
          style={{ border: googleHint ? `1.5px solid ${GOLD}` : "1px solid #d6dde8", background: googleHint ? "rgba(46,120,239,0.12)" : "#ffffff", color: googleHint ? GOLD : "#344054", boxShadow: googleHint ? "0 0 18px rgba(46,120,239,0.25)" : "none" }}>
          <SiGoogle className="w-4 h-4" />
          Continue with Google
        </Button>
      </a>
      {googleHint && <p style={{ fontSize: 12, color: GOLD, textAlign: "center", marginTop: 8, fontWeight: 500 }}>↑ Your account was created with Google</p>}
    </div>
  );

  const facebookBtn = (
    <div className="mt-3">
      <a href={facebookAuthUrl} data-testid="button-facebook-login">
        <Button type="button" className="w-full h-11 font-medium gap-2 transition-all duration-300"
          style={{ border: fbHint ? `1.5px solid ${GOLD}` : "1px solid #d6dde8", background: fbHint ? "rgba(46,120,239,0.12)" : "#ffffff", color: fbHint ? GOLD : "#344054", boxShadow: fbHint ? "0 0 18px rgba(46,120,239,0.25)" : "none" }}>
          <SiFacebook className="w-4 h-4" />
          Continue with Facebook
        </Button>
      </a>
      {fbHint && <p style={{ fontSize: 12, color: GOLD, textAlign: "center", marginTop: 8, fontWeight: 500 }}>↑ Your account was created with Facebook</p>}
    </div>
  );

  const divider = (
    <div className="flex items-center gap-3 my-4">
      <div className="flex-1 h-px" style={{ background: "#e3e9f3" }} />
      <span className="text-xs" style={{ color: "#98a2b3" }}>or</span>
      <div className="flex-1 h-px" style={{ background: "#e3e9f3" }} />
    </div>
  );

  const leftPanel = (
    <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden flex-col items-center justify-center" style={{ background: "linear-gradient(145deg,#2e78ef 0%,#1d4ba8 100%)" }}>
      <AnimatedBackground />
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at center, rgba(255,255,255,0.16) 0%, transparent 65%)", pointerEvents: "none" }} />
      <button onClick={() => navigate("/")} className="absolute top-6 left-6 z-10 flex items-center gap-1.5 group" style={{ background: "none", border: "none", cursor: "pointer", color: "rgba(255,255,255,0.7)", fontSize: 13 }}>
        <ArrowLeft className="w-3.5 h-3.5 group-hover:text-white transition-colors" />
        <span style={{ letterSpacing: "0.04em" }} className="group-hover:text-white transition-colors">Back to Oravini</span>
      </button>
      <div className="relative z-10 flex flex-col items-center gap-6 text-center px-12">
        <OraviniMark size={84} />
        <div>
          <div style={{ fontSize: "clamp(36px, 4vw, 52px)", fontWeight: 900, letterSpacing: "0.1em", color: "#fff", textTransform: "uppercase", lineHeight: 1 }}>
            ORAVINI
          </div>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)", letterSpacing: "0.25em", textTransform: "uppercase", marginTop: 8 }}>
            Powered by Oravini
          </div>
        </div>
        <div style={{ width: 60, height: 1, background: `linear-gradient(to right, transparent, rgba(255,255,255,0.5), transparent)` }} />
        <p style={{ fontSize: 14, color: "rgba(255,255,255,0.7)", lineHeight: 1.7, maxWidth: 320 }}>
          Your AI-powered content growth platform. 9 tools. One dashboard. Infinite leverage.
        </p>
      </div>
      <div className="absolute bottom-10 left-0 right-0 text-center">
        <p style={{ fontSize: 11, letterSpacing: "0.25em", textTransform: "uppercase", color: "rgba(255,255,255,0.55)" }}>Your growth, tracked & amplified</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex" style={{ background: "#f4f7fc" }}>
      {leftPanel}

      <div className="flex-1 flex items-center justify-center p-6 lg:p-12 relative" style={{ background: "#ffffff" }}>
        <div className="w-full max-w-md">

          {/* Mobile top */}
          <div className="lg:hidden flex flex-col items-center gap-3 mb-8">
            <OraviniMark size={52} />
            <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: "0.1em", color: "#2e78ef", textTransform: "uppercase" }}>ORAVINI</div>
            <div style={{ fontSize: 11, color: "#98a2b3", letterSpacing: "0.2em", textTransform: "uppercase" }}>Powered by Oravini</div>
          </div>
          <button onClick={() => navigate("/")} className="flex items-center gap-1.5 mb-6 group lg:hidden" style={{ background: "none", border: "none", cursor: "pointer", color: "#98a2b3", fontSize: 13 }}>
            <ArrowLeft className="w-3.5 h-3.5 group-hover:text-blue-600 transition-colors" />
            <span className="group-hover:text-blue-600 transition-colors" style={{ letterSpacing: "0.04em" }}>Back to Oravini</span>
          </button>

          {/* Tabs */}
          {tab !== "forgot" && (
          <div className="flex rounded-xl p-1 mb-8" style={{ background: "#f2f5fa", border: "1px solid #e3e9f3" }}>
            {(["login", "register"] as Tab[]).map(t => (
              <button key={t} data-testid={`tab-${t}`} onClick={() => { setTab(t); setGoogleHint(false); }}
                className="flex-1 py-2.5 text-sm font-medium rounded-lg transition-all duration-200"
                style={{ background: tab === t ? "rgba(46,120,239,0.12)" : "transparent", color: tab === t ? GOLD : "#667085", border: tab === t ? "1px solid rgba(46,120,239,0.25)" : "1px solid transparent" }}>
                {t === "login" ? "Sign In" : "Create Account"}
              </button>
            ))}
          </div>
          )}

          {/* LOGIN */}
          {tab === "login" && (
            <>
              <div className="mb-6">
                <h2 className="text-2xl font-semibold mb-1" style={{ color: "#101828" }}>Welcome back</h2>
                <p className="text-sm" style={{ color: "#667085" }}>Sign in to access your Oravini portal</p>
              </div>
              {googleBtn}
              {facebookBtn}
              {whopBtn}
              {divider}
              <form onSubmit={e => { e.preventDefault(); if (!email || !password) { toast({ title: "Missing fields", description: "Please enter your email and password", variant: "destructive" }); return; } login.mutate(); }} className="space-y-4">
                <div className="space-y-2">
                  <Label style={{ color: "#475467" }}>Email address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#98a2b3" }} />
                    <Input data-testid="input-email" type="email" placeholder="you@example.com" value={email} onChange={e => { setEmail(e.target.value); setGoogleHint(false); setFbHint(false); }} className="pl-10 h-11 border-slate-200 bg-white text-slate-900 placeholder:text-slate-400" autoComplete="email" />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label style={{ color: "#475467" }}>Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#98a2b3" }} />
                    <Input data-testid="input-password" type={showPassword ? "text" : "password"} placeholder="Enter your password" value={password} onChange={e => setPassword(e.target.value)} className="pl-10 pr-10 h-11 border-slate-200 bg-white text-slate-900 placeholder:text-slate-400" autoComplete="current-password" />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2" style={{ color: "#98a2b3" }}>
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <Turnstile onToken={setLoginCaptcha} resetKey={loginCaptchaReset} />
                <Button type="submit" data-testid="button-login" className="w-full h-11 font-semibold border-0" style={{ background: "linear-gradient(135deg, #2e78ef, #1d5fd6)", color: "#ffffff" }} disabled={login.isPending}>
                  {login.isPending ? <span className="flex items-center gap-2"><span className="w-4 h-4 border-2 border-black/20 border-t-black/60 rounded-full animate-spin" />Signing in...</span> : "Sign In →"}
                </Button>
              </form>
              <div className="text-center mt-4">
                <button
                  type="button"
                  onClick={() => { setTab("forgot"); setForgotEmail(email); setForgotStep("email"); }}
                  className="text-sm hover:underline transition-colors"
                  style={{ color: "rgba(46,120,239,0.7)", background: "none", border: "none", cursor: "pointer" }}
                >
                  Forgot your password?
                </button>
              </div>
            </>
          )}

          {/* REGISTER */}
          {tab === "register" && (
            <>
              <div className="mb-6">
                <h2 className="text-2xl font-semibold mb-1" style={{ color: "#101828" }}>Create your account</h2>
                <p className="text-sm" style={{ color: "#667085" }}>Join Oravini and start growing today</p>
              </div>
              {googleBtn}
              {facebookBtn}
              {whopBtn}
              {divider}
              <form onSubmit={e => { e.preventDefault(); register.mutate(); }} className="space-y-4">
                <div className="space-y-2">
                  <Label style={{ color: "#475467" }}>Full Name</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#98a2b3" }} />
                    <Input data-testid="input-reg-name" type="text" placeholder="Jane Smith" value={regName} onChange={e => setRegName(e.target.value)} className="pl-10 h-11 border-slate-200 bg-white text-slate-900 placeholder:text-slate-400" autoComplete="name" />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label style={{ color: "#475467" }}>Email Address</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#98a2b3" }} />
                    <Input data-testid="input-reg-email" type="email" placeholder="you@example.com" value={regEmail} onChange={e => setRegEmail(e.target.value)} className="pl-10 h-11 border-slate-200 bg-white text-slate-900 placeholder:text-slate-400" autoComplete="email" />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label style={{ color: "#475467" }}>Phone Number</Label>
                  <PhoneInput testid="input-reg-phone" value={regPhone} onChange={setRegPhone} />
                </div>
                <div className="space-y-2">
                  <Label style={{ color: "#475467" }}>Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#98a2b3" }} />
                    <Input data-testid="input-reg-password" type={showRegPw ? "text" : "password"} placeholder="Min 8 characters" value={regPassword} onChange={e => setRegPassword(e.target.value)} className="pl-10 pr-10 h-11 border-slate-200 bg-white text-slate-900 placeholder:text-slate-400" autoComplete="new-password" />
                    <button type="button" onClick={() => setShowRegPw(!showRegPw)} className="absolute right-3 top-1/2 -translate-y-1/2" style={{ color: "#98a2b3" }}>
                      {showRegPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label style={{ color: "#475467" }}>Confirm Password</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#98a2b3" }} />
                    <Input data-testid="input-reg-confirm" type="password" placeholder="Repeat your password" value={regConfirm} onChange={e => setRegConfirm(e.target.value)} className="pl-10 h-11 border-slate-200 bg-white text-slate-900 placeholder:text-slate-400" autoComplete="new-password"
                      style={{ borderColor: regConfirm && regConfirm !== regPassword ? "rgba(239,68,68,0.5)" : undefined }} />
                  </div>
                  {regConfirm && regConfirm !== regPassword && <p style={{ fontSize: 11, color: "rgba(239,68,68,0.8)" }}>Passwords do not match</p>}
                </div>
                <Turnstile onToken={setRegCaptcha} resetKey={regCaptchaReset} />
                <Button type="submit" data-testid="button-register" className="w-full h-11 font-semibold border-0 mt-2" style={{ background: "linear-gradient(135deg, #2e78ef, #1d5fd6)", color: "#ffffff" }} disabled={register.isPending}>
                  {register.isPending ? <span className="flex items-center gap-2"><span className="w-4 h-4 border-2 border-black/20 border-t-black/60 rounded-full animate-spin" />Creating account...</span> : "Create Account & Start Audit →"}
                </Button>
              </form>
              <p style={{ fontSize: 11, color: "#98a2b3", textAlign: "center", marginTop: 14, lineHeight: 1.6 }}>
                After signing up, you'll be taken directly to your free audit.
              </p>
            </>
          )}

          {/* FORGOT PASSWORD */}
          {tab === "forgot" && (
            <>
              <div className="mb-6">
                <h2 className="text-2xl font-semibold mb-1" style={{ color: "#101828" }}>Reset your password</h2>
                <p className="text-sm" style={{ color: "#667085" }}>
                  {forgotStep === "email" && "Enter your email and we'll send you a reset code."}
                  {forgotStep === "code" && "Enter the 6-digit code from your email and set a new password."}
                  {forgotStep === "done" && "Your password has been reset successfully."}
                </p>
              </div>

              {forgotStep === "email" && (
                <form onSubmit={e => { e.preventDefault(); if (!forgotEmail.trim()) { toast({ title: "Enter your email", variant: "destructive" }); return; } sendResetCode.mutate(); }} className="space-y-4">
                  <div className="space-y-2">
                    <Label style={{ color: "#475467" }}>Email address</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#98a2b3" }} />
                      <Input type="email" placeholder="you@example.com" value={forgotEmail} onChange={e => setForgotEmail(e.target.value)} className="pl-10 h-11 border-slate-200 bg-white text-slate-900 placeholder:text-slate-400" autoComplete="email" />
                    </div>
                  </div>
                  <Button type="submit" className="w-full h-11 font-semibold border-0" style={{ background: "linear-gradient(135deg, #2e78ef, #1d5fd6)", color: "#ffffff" }} disabled={sendResetCode.isPending}>
                    {sendResetCode.isPending ? <span className="flex items-center gap-2"><span className="w-4 h-4 border-2 border-black/20 border-t-black/60 rounded-full animate-spin" />Sending...</span> : "Send Reset Code →"}
                  </Button>
                </form>
              )}

              {forgotStep === "code" && (
                <form onSubmit={e => { e.preventDefault(); resetPassword.mutate(); }} className="space-y-4">
                  <div className="space-y-2">
                    <Label style={{ color: "#475467" }}>6-digit code</Label>
                    <Input type="text" placeholder="123456" value={forgotCode} onChange={e => setForgotCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className="h-11 border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 text-center text-lg tracking-[0.3em] font-mono" maxLength={6} autoComplete="one-time-code" />
                  </div>
                  <div className="space-y-2">
                    <Label style={{ color: "#475467" }}>New Password</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#98a2b3" }} />
                      <Input type={showForgotPw ? "text" : "password"} placeholder="Min 8 chars, uppercase, number, symbol" value={forgotNewPw} onChange={e => setForgotNewPw(e.target.value)} className="pl-10 pr-10 h-11 border-slate-200 bg-white text-slate-900 placeholder:text-slate-400" autoComplete="new-password" />
                      <button type="button" onClick={() => setShowForgotPw(!showForgotPw)} className="absolute right-3 top-1/2 -translate-y-1/2" style={{ color: "#98a2b3" }}>
                        {showForgotPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label style={{ color: "#475467" }}>Confirm New Password</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#98a2b3" }} />
                      <Input type="password" placeholder="Repeat new password" value={forgotConfirmPw} onChange={e => setForgotConfirmPw(e.target.value)} className="pl-10 h-11 border-slate-200 bg-white text-slate-900 placeholder:text-slate-400" autoComplete="new-password"
                        style={{ borderColor: forgotConfirmPw && forgotConfirmPw !== forgotNewPw ? "rgba(239,68,68,0.5)" : undefined }} />
                    </div>
                    {forgotConfirmPw && forgotConfirmPw !== forgotNewPw && <p style={{ fontSize: 11, color: "rgba(239,68,68,0.8)" }}>Passwords do not match</p>}
                  </div>
                  <Button type="submit" className="w-full h-11 font-semibold border-0" style={{ background: "linear-gradient(135deg, #2e78ef, #1d5fd6)", color: "#ffffff" }} disabled={resetPassword.isPending}>
                    {resetPassword.isPending ? <span className="flex items-center gap-2"><span className="w-4 h-4 border-2 border-black/20 border-t-black/60 rounded-full animate-spin" />Resetting...</span> : "Reset Password →"}
                  </Button>
                  <button type="button" onClick={() => sendResetCode.mutate()} className="w-full text-center text-xs mt-2" style={{ color: "rgba(46,120,239,0.6)", background: "none", border: "none", cursor: "pointer" }}>
                    Didn't get the code? Resend
                  </button>
                </form>
              )}

              {forgotStep === "done" && (
                <div className="text-center space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full flex items-center justify-center" style={{ background: "rgba(46,120,239,0.1)", border: "1px solid rgba(46,120,239,0.2)" }}>
                    <Lock className="w-7 h-7" style={{ color: GOLD }} />
                  </div>
                  <p style={{ color: "#475467", fontSize: 14 }}>Your password has been updated. You can now sign in.</p>
                  <Button onClick={() => { setTab("login"); setPassword(""); }} className="w-full h-11 font-semibold border-0" style={{ background: "linear-gradient(135deg, #2e78ef, #1d5fd6)", color: "#ffffff" }}>
                    Back to Sign In →
                  </Button>
                </div>
              )}

              {forgotStep !== "done" && (
                <div className="text-center mt-4">
                  <button type="button" onClick={() => setTab("login")} className="text-sm hover:underline" style={{ color: "#667085", background: "none", border: "none", cursor: "pointer" }}>
                    ← Back to Sign In
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
                    }

