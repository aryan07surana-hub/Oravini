import { useCalmLight } from "@/hooks/use-calm-light";
import { OraviniMark } from "@/components/OraviniLogo";
import { Link, useLocation } from "wouter";
import { trackPageView } from "@/hooks/use-track-activity";
import { useAuth, useLogout } from "@/hooks/use-auth";
import { useQuery } from "@tanstack/react-query";
import NotificationCenter from "@/components/NotificationCenter";
import PlatformChatbot from "@/components/PlatformChatbot";
import CompetitorActivityBell from "@/components/CompetitorActivityBell";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  LayoutDashboard, FileText,
  LogOut, ChevronRight, Menu, X, BarChart2, Sparkles, Users, Bot, Clapperboard, Zap, Layers, Settings, ArrowUpRight, TrendingUp, ScanSearch, Wrench, Mic, Film, Scissors, Instagram, Users2, Gift, Copy, Check, MonitorPlay, Workflow, Database, Globe, Radio, Video, CreditCard, Trophy, LayoutGrid
} from "lucide-react";
import { useState, useEffect, useCallback } from "react";
const oraviniLogoPath = "/oravini-logo.png";
import LowCreditsBanner from "@/components/LowCreditsBanner";
import UpgradeModal from "@/components/UpgradeModal";
import { GlobalRecorderProvider, useGlobalRecorder, type RecMode } from "@/lib/globalRecorder";
import { Circle, Monitor, Camera, Mic as MicIcon, MicOff, Eye } from "lucide-react";
import GetRecorderDialog from "@/components/recorder/GetRecorderDialog";

const GOLD = "#2e78ef";

function WatermarkOverlay({ email, name }: { email: string; name?: string }) {
  const label = name ? `${name} · ${email}` : email;
  const shared: React.CSSProperties = {
    position: "fixed",
    zIndex: 9990,
    pointerEvents: "none",
    userSelect: "none",
    color: "rgba(46,120,239,0.18)",
    fontSize: 10,
    fontWeight: 600,
    fontFamily: "'Inter', system-ui, sans-serif",
    letterSpacing: "0.06em",
    lineHeight: 1.6,
    textAlign: "right",
  };
  return (
    <>
      <div aria-hidden="true" style={{ ...shared, top: 14, right: 18 }}>
        <div>{label}</div>
        <div style={{ fontSize: 9, opacity: 0.75 }}>ORAVINI · CONFIDENTIAL</div>
      </div>
      <div aria-hidden="true" style={{ ...shared, bottom: 14, right: 18 }}>
        <div>{label}</div>
        <div style={{ fontSize: 9, opacity: 0.75 }}>ORAVINI · CONFIDENTIAL</div>
      </div>
    </>
  );
}

function CreditWidget() {
  const { data } = useQuery<any>({ queryKey: ["/api/credits"], staleTime: 60000 });
  const { user } = useAuth();
  // Elite is authoritatively unlimited (server skips deduction); 99999 is a sentinel.
  const isUnlimited = (user as any)?.plan === "elite";
  const total = data ? data.balance.monthlyCredits + data.balance.bonusCredits : null;
  return (
    <div className="px-4 pb-2">
      <Link href="/credits">
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#eff5fd] hover:bg-[#e3eefc] border border-[#d6e4f5] transition-colors cursor-pointer" data-testid="sidebar-credit-widget">
          <Zap className="w-3.5 h-3.5 text-[#2e78ef] flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[10px] text-[#5b6575] leading-none">Credits</p>
            <p className="text-xs font-semibold text-foreground leading-none mt-0.5">
              {total === null ? "—" : isUnlimited ? "Unlimited" : `${total} remaining`}
            </p>
          </div>
          <ChevronRight className="w-3 h-3 text-[#8a94a3]" />
        </div>
      </Link>
    </div>
  );
}

function SidebarReferralWidget() {
  const { data: stats } = useQuery<any>({
    queryKey: ["/api/referral/my-stats"],
    staleTime: 60000,
  });
  const [copied, setCopied] = useState(false);
  const [hovered, setHovered] = useState(false);

  const link = stats?.link || "";
  const code = stats?.code || "";
  const signups = stats?.signups ?? 0;

  const copy = useCallback(() => {
    if (!link) return;
    navigator.clipboard.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [link]);

  return (
    <div className="px-4 pb-3">
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          borderRadius: 12,
          border: `1.5px solid ${hovered ? GOLD + "50" : GOLD + "28"}`,
          background: hovered
            ? `linear-gradient(135deg, ${GOLD}10 0%, rgba(255,255,255,0.02) 100%)`
            : `linear-gradient(135deg, ${GOLD}07 0%, transparent 100%)`,
          padding: "10px 12px",
          transition: "border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease",
          boxShadow: hovered ? `0 4px 20px ${GOLD}18` : "none",
        }}
      >
        {/* Header row */}
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8 }}>
          <div style={{
            width: 22, height: 22, borderRadius: 6,
            background: `${GOLD}20`, display: "flex", alignItems: "center", justifyContent: "center",
            transition: "transform 0.2s ease",
            transform: hovered ? "scale(1.1)" : "scale(1)",
          }}>
            <Gift style={{ width: 11, height: 11, color: GOLD }} />
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: "0.02em" }}>Refer &amp; Earn</span>
          {signups > 0 && (
            <span style={{
              marginLeft: "auto", fontSize: 9, fontWeight: 700,
              background: `${GOLD}20`, color: GOLD, borderRadius: 99,
              padding: "2px 6px", border: `1px solid ${GOLD}30`,
            }}>
              {signups} signup{signups !== 1 ? "s" : ""}
            </span>
          )}
        </div>

        {/* Code + copy row */}
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{
            flex: 1, display: "flex", alignItems: "center",
            padding: "5px 8px", borderRadius: 7,
            background: "rgba(46,120,239,0.06)", border: "1px solid #e3e9f3",
            minWidth: 0,
          }}>
            <span style={{
              fontFamily: "monospace", fontSize: 10, color: code ? "#2566d6" : "#52525b",
              letterSpacing: "0.08em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>
              {code || "loading…"}
            </span>
          </div>
          <button
            data-testid="sidebar-copy-referral"
            onClick={copy}
            disabled={!link}
            style={{
              display: "flex", alignItems: "center", justifyContent: "center",
              width: 26, height: 26, borderRadius: 7,
              background: copied ? "rgba(34,197,94,0.25)" : `${GOLD}20`,
              border: `1px solid ${copied ? "rgba(34,197,94,0.4)" : GOLD + "35"}`,
              cursor: link ? "pointer" : "not-allowed",
              transition: "background 0.25s ease, border-color 0.25s ease, transform 0.15s ease",
              transform: copied ? "scale(0.95)" : "scale(1)",
            }}
            onMouseEnter={e => { if (link) (e.currentTarget as HTMLButtonElement).style.transform = "scale(1.08)"; }}
            onMouseLeave={e => { if (!copied) (e.currentTarget as HTMLButtonElement).style.transform = "scale(1)"; }}
          >
            {copied
              ? <Check style={{ width: 11, height: 11, color: "#22c55e" }} />
              : <Copy style={{ width: 11, height: 11, color: GOLD }} />
            }
          </button>
        </div>

        {/* Subtext */}
        <p style={{ fontSize: 9, color: "#52525b", marginTop: 6, lineHeight: 1.5 }}>
          +50 credits per friend who joins
        </p>
      </div>
    </div>
  );
}

const topNavItems: { href: string; label: string; icon: any; group?: string }[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/documents", label: "Documents", icon: FileText },
  { href: "/community", label: "Community", icon: Users2 },
  { href: "/ai-ideas", label: "Content Ideas", icon: Sparkles, group: "Create" },
  { href: "/boards", label: "Boards", icon: LayoutGrid },
  { href: "/ai-design", label: "Design Studio", icon: Layers },
  { href: "/ai-coach", label: "Content Coach", icon: Bot },
  { href: "/content-analyser", label: "Content Analyser", icon: ScanSearch },
  { href: "/video-studio", label: "AI Video Studio", icon: Sparkles },
  { href: "/video-editor", label: "Video Editor", icon: Clapperboard },
  { href: "/oravini-recorder", label: "Oravini Recorder", icon: MonitorPlay },
  { href: "/clip-finder", label: "Clip Finder", icon: Scissors },
  { href: "/recordings", label: "Recordings", icon: Film },
  // Webinars + Video Hosting are top-level (also still reachable via Tools / Video Marketing).
  { href: "/tools/webinars", label: "Webinars", icon: Radio, group: "Sell" },
  { href: "/video-hosting", label: "Video Hosting", icon: Video },
  { href: "/pages-hub", label: "Pages & Funnels", icon: Layers },
  { href: "/dm-automation", label: "DM Automation", icon: Workflow },
  { href: "/tracking", label: "Tracking", icon: BarChart2, group: "Grow" },
  { href: "/tracking/competitor", label: "Competitor Study", icon: Users },
  { href: "/winners", label: "Winners Board", icon: Trophy },
];

const bottomNavItems = [
  { href: "/credits", label: "Credits", icon: Zap },
  { href: "/settings/plan", label: "Your Settings", icon: Settings },
];


// ── One-tap Record widget: compact popover with record options + Start,
// plus the 3 most recent recordings. No page navigation needed.
function RecordNavWidget() {
  const rec = useGlobalRecorder();
  const [open, setOpen] = useState(false);
  const [getOpen, setGetOpen] = useState(false);
  const [mode, setMode] = useState<RecMode>("screen_cam");
  const [mic, setMic] = useState(true);
  const { data: recordings } = useQuery<any[]>({ queryKey: ["/api/screen-recordings"], staleTime: 30000 });
  const recent = (recordings || [])
    .slice()
    .sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, 3);
  const active = rec.phase === "recording" || rec.phase === "paused";

  const modes: { id: RecMode; icon: any; label: string }[] = [
    { id: "screen", icon: Monitor, label: "Screen" },
    { id: "screen_cam", icon: Film, label: "Screen + Camera" },
    { id: "cam_only", icon: Camera, label: "Camera" },
  ];

  if (active) {
    return (
      <div className="mx-1 mb-3 px-3 py-2.5 rounded-lg flex items-center gap-2" style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)" }}>
        <span className={`w-2 h-2 rounded-full ${rec.phase === "paused" ? "bg-yellow-400" : "bg-red-500 animate-pulse"}`} />
        <span className="text-xs font-semibold text-red-500">Recording {Math.floor(rec.time / 60)}:{String(rec.time % 60).padStart(2, "0")}</span>
      </div>
    );
  }

  return (
    <div className="relative mx-1 mb-3">
      <button
        onClick={() => setOpen(!open)}
        data-testid="nav-record-button"
        className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-bold text-white transition-all hover:opacity-90"
        style={{ background: "linear-gradient(135deg, #ef4444, #dc2626)", boxShadow: "0 4px 14px rgba(239,68,68,0.3)" }}>
        <Circle className="w-3 h-3 fill-current" /> Record
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} />
          <div className="absolute left-0 right-0 top-full mt-2 z-[61] rounded-xl p-3 space-y-3 shadow-2xl"
            style={{ background: "#ffffff", border: "1px solid rgba(11,30,75,0.1)" }}>
            <div className="grid grid-cols-3 gap-1.5">
              {modes.map(({ id, icon: Icon, label }) => (
                <button key={id} onClick={() => setMode(id)}
                  className={`flex flex-col items-center gap-1 px-1 py-2 rounded-lg text-[10px] font-semibold transition-all ${mode === id ? "text-white" : "text-zinc-600 hover:bg-zinc-100"}`}
                  style={mode === id ? { background: GOLD } : { border: "1px solid rgba(11,30,75,0.1)" }}>
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </div>
            <button onClick={() => setMic(!mic)} className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-100">
              {mic ? <MicIcon className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5 text-red-400" />}
              Microphone {mic ? "on" : "off"}
            </button>
            <button
              onClick={() => { setOpen(false); rec.start(mode, mic); }}
              data-testid="nav-record-start"
              className="w-full py-2 rounded-lg text-sm font-bold text-white transition-all hover:opacity-90"
              style={{ background: "linear-gradient(135deg, #ef4444, #dc2626)" }}>
              Start recording
            </button>
            <button onClick={() => { setOpen(false); setGetOpen(true); }} data-testid="nav-get-recorder"
              className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-semibold text-blue-700 hover:bg-blue-50">
              <Globe className="w-3 h-3" /> Get the Oravini recorder
            </button>
            {recent.length > 0 && (
              <div className="pt-2" style={{ borderTop: "1px solid rgba(11,30,75,0.08)" }}>
                <p className="px-1 pb-1 text-[9px] font-bold uppercase tracking-widest text-zinc-400">Recent</p>
                {recent.map((r: any) => (
                  <Link key={r.id} href="/oravini-recorder" onClick={() => setOpen(false)}
                    className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-zinc-700 hover:bg-zinc-100 truncate">
                    <Film className="w-3 h-3 flex-shrink-0 text-zinc-400" />
                    <span className="flex-1 truncate">{r.title || "Untitled recording"}</span>
                    {r.views != null && <span className="flex items-center gap-0.5 text-[9px] text-zinc-400"><Eye className="w-2.5 h-2.5" />{r.views}</span>}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </>
      )}
      <GetRecorderDialog open={getOpen} onOpenChange={setGetOpen} />
    </div>
  );
}

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  useCalmLight();
  const { user } = useAuth();
  const logout = useLogout();
  const [location] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const { data: notifications } = useQuery<any[]>({
    queryKey: ["/api/notifications"],
    refetchInterval: 30000,
  });

  const { data: unreadMsg } = useQuery<{ count: number }>({
    queryKey: ["/api/messages/unread/count"],
    refetchInterval: 30000,
  });

  const unreadNotifs = (notifications || []).filter((n: any) => !n.read).length;

  // Track page views in Cortex
  useEffect(() => {
    if (user) trackPageView(location);
  }, [location, user]);
  const unreadMessages = unreadMsg?.count || 0;

  const initials = user?.name?.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase() || "U";
  const isAdmin = user?.role === "admin";
  // /tools/webinars has its own top-level entry, so it doesn't also light up Tools.
  const toolsActive = location.startsWith("/tools") && !location.startsWith("/tools/webinars");
  const paymentsActive = location === "/payments" || location.startsWith("/payments/");

  return (
    <GlobalRecorderProvider>
      {!isAdmin && user?.email && (
        <WatermarkOverlay email={user.email} name={user.name} />
      )}
      <div
        className="min-h-screen bg-background flex"
        onContextMenu={!isAdmin ? (e) => e.preventDefault() : undefined}
      >
        {mobileOpen && (
          <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setMobileOpen(false)} />
        )}

        <aside className={`fixed inset-y-0 left-0 z-50 w-64 bg-sidebar border-r border-sidebar-border flex flex-col transition-transform duration-300 lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"} lg:static lg:z-auto`}>
          <div className="px-5 py-4 border-b border-sidebar-border flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <OraviniMark size={30} />
              <div>
                <p className="text-xs font-black tracking-[0.2em] uppercase leading-none" style={{ color: "#0b1e4b", letterSpacing: "0.15em" }}>ORAVINI</p>
                <p className="text-[9px] text-muted-foreground mt-0.5 tracking-wider uppercase leading-none">Creator Growth Platform</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {!isAdmin && <CompetitorActivityBell />}
              {!isAdmin && <NotificationCenter />}
              <button onClick={() => setMobileOpen(false)} className="lg:hidden text-muted-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <nav className="flex-1 p-4 overflow-y-auto">

            {/* ── One-tap Record (Loom-style) ── */}
            {!isAdmin && <RecordNavWidget />}

            {/* ── Main nav ── */}
            <div className="space-y-1">
              {[
                ...topNavItems.filter(item => {
                  if (item.href === "/documents") return (user as any)?.plan === "elite";
                  return true;
                }),
                ...((user as any)?.plan === "elite" ? [{ href: "/progress", label: "Project Tracker", icon: TrendingUp }] : []),
                ...((user as any)?.plan === "elite" ? [{ href: "/crm", label: "CRM", icon: Database }] : []),
              ].map(({ href, label, icon: Icon, group }: any) => {
                const active = href === "/tracking"
                  ? (location === "/tracking" || location.startsWith("/tracking/content"))
                  : href === "/tracking/competitor"
                    ? location.startsWith("/tracking/competitor")
                    : href === "/content-analyser"
                      ? location.startsWith("/content-analyser")
                      : href === "/tools/webinars"
                        ? location.startsWith("/tools/webinars")
                        : location === href;
                const badge = href === "/community" ? unreadMessages : href === "/dashboard" ? unreadNotifs : 0;
                return (
                  <div key={href}>
                  {group && <p className="px-3 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500" data-testid={`nav-group-${group.toLowerCase()}`}>{group}</p>}
                  <Link
                    href={href}
                    data-testid={`nav-${label.toLowerCase().replace(/\s+/g, "-")}`}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 group ${active
                        ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                        : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                      }`}
                  >
                    <Icon className="w-4 h-4 flex-shrink-0" />
                    <span className="flex-1">{label}</span>
                    {badge > 0 && (
                      <Badge className="text-[10px] h-5 min-w-5 px-1.5 border-0"
                        style={active ? { background: "rgba(255,255,255,0.9)", color: "#1d5fd1" } : { background: "rgba(46,120,239,0.2)", color: GOLD }}>
                        {badge}
                      </Badge>
                    )}
                    {!active && <ChevronRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />}
                  </Link>
                  </div>
                );
              })}

              {/* Tools — directly below Video Editor, navigates to /tools hub page */}
              <p className="px-3 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">More</p>
              <Link
                href="/tools"
                data-testid="nav-tools"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 group ${toolsActive
                    ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  }`}
              >
                <Wrench className="w-4 h-4 flex-shrink-0" />
                <span className="flex-1">Tools</span>
                {!toolsActive && <ChevronRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />}
              </Link>

              {/* Payments — global entry directly below Tools */}
              <Link
                href="/payments"
                data-testid="nav-payments"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 group ${paymentsActive
                    ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  }`}
              >
                <CreditCard className="w-4 h-4 flex-shrink-0" />
                <span className="flex-1">Oravini Payments</span>
                {!paymentsActive && <ChevronRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />}
              </Link>

            </div>



            {/* ── Settings ── */}
            <div className="mt-4 pt-4 space-y-1" style={{ borderTop: "1px solid #e3e9f3" }}>
              {bottomNavItems.map(({ href, label, icon: Icon }) => {
                const active = location === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    data-testid={`nav-${label.toLowerCase().replace(/\s+/g, "-")}`}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 group ${active
                        ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                        : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                      }`}
                  >
                    <Icon className="w-4 h-4 flex-shrink-0" />
                    <span className="flex-1">{label}</span>
                    {!active && <ChevronRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />}
                  </Link>
                );
              })}
            </div>

          </nav>

          <SidebarReferralWidget />
          <CreditWidget />


          <div className="p-4 border-t border-sidebar-border space-y-2">
            <div className="flex items-center gap-3 px-2 py-1">
              <Avatar className="w-8 h-8 flex-shrink-0">
                <AvatarFallback className="bg-primary text-primary-foreground text-xs font-bold">{initials}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-foreground truncate" data-testid="sidebar-user-name">{user?.name}</p>
                <p className="text-[10px] text-muted-foreground truncate">{user?.email}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link href="/settings/plan" className="flex-1" data-testid="sidebar-upgrade-btn">
                <div className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-200 hover:scale-[1.02]"
                  style={{ background: "rgba(46,120,239,0.12)", border: "1px solid rgba(46,120,239,0.25)", color: GOLD }}>
                  <ArrowUpRight className="w-3 h-3" />
                  Upgrade Plan
                </div>
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    data-testid="user-menu"
                    className="flex items-center justify-center w-9 h-9 rounded-lg hover:bg-sidebar-accent transition-colors flex-shrink-0"
                    style={{ border: "1px solid #e3e9f3" }}
                  >
                    <LogOut className="w-3.5 h-3.5 text-muted-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem
                    data-testid="logout-button"
                    onClick={() => logout.mutate()}
                    className="text-destructive focus:text-destructive"
                  >
                    <LogOut className="w-4 h-4 mr-2" />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <header className="lg:hidden sticky top-0 z-30 bg-background border-b border-border px-4 py-3 flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} data-testid="mobile-menu">
              <Menu className="w-5 h-5" />
            </button>
            <OraviniMark size={26} />
            <span className="text-xs font-black tracking-[0.18em] uppercase" style={{ color: "#0b1e4b" }}>ORAVINI</span>
          </header>

          {!isAdmin && <LowCreditsBanner />}
          <main
            className="flex-1 overflow-auto overflow-x-hidden"
            style={!isAdmin ? { userSelect: "none", background: "#f7f9fd" } : { background: "#f7f9fd" }}
          >
            {children}
          </main>
        </div>

        {!isAdmin && <UpgradeModal />}
        {!isAdmin && <PlatformChatbot />}
      </div>
    </GlobalRecorderProvider>
  );
}
