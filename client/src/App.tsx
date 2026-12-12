import { useCalmLight } from "@/hooks/use-calm-light";
import WebinarAssistantPage from "@/pages/client/WebinarAssistant";
import { Component, useEffect, useState, type ReactNode, type ErrorInfo } from "react";
import { Switch, Route, Redirect, useLocation, useSearch } from "wouter";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/use-auth";
import { CustomCursor, GlobalBackground } from "@/components/GlobalUI";
import { TourProvider } from "@/components/ui/TourGuide";
import CookieBanner from "@/components/CookieBanner";
import NotFound from "@/pages/not-found";

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("[ErrorBoundary]", error, info); }
  render() {
    if (this.state.error) {
      const err = this.state.error as Error;
      return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "100vh", background: "#f6f8fc", color: "#101828", padding: 24, fontFamily: "system-ui, sans-serif" }}>
          <div style={{ maxWidth: 480, textAlign: "center" }}>
            <div style={{ width: 48, height: 48, borderRadius: 12, background: "rgba(46,120,239,0.12)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", fontSize: 24 }}>⚠️</div>
            <h1 style={{ color: "#101828", fontSize: 20, fontWeight: 700, margin: "0 0 8px" }}>Something went wrong</h1>
            <p style={{ color: "#5b6675", fontSize: 13, margin: "0 0 8px", lineHeight: 1.6 }}>{err.message}</p>
            <button onClick={() => window.location.reload()} style={{ marginTop: 16, padding: "10px 20px", background: "#2e78ef", color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontWeight: 600, fontSize: 13 }}>Reload page</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

import VideoMarketingDiagnostic from "@/pages/VideoMarketingDiagnostic";
import LusionInspired from "@/pages/LusionInspired";
import Landing from "@/pages/Landing";
import { withToolVideo } from "@/components/ToolVideoFab";
import Boards from "@/pages/client/Boards";
import BoardCanvas from "@/pages/client/BoardCanvas";
import OraviniLanding from "@/pages/PricingV2Landing";
import {
  ManyChatAlternativePage, VsManychatPage, IgDmAutomationPage, WebinarPlatformPage,
  DmCoachesPage, DmRealEstatePage, DmFitnessPage, DmSalonsPage,
  WebinarCoachesPage, WebinarCourseCreatorsPage, AutomatedWebinarPage, CommentToDmPage,
  VsChatfuelPage, VsKajabiPage, VsWebinarjamPage,
  WhatIsOraviniPage, CompetitorAnalysisPage, AiContentIdeasPage, CarouselGeneratorPage,
  WebinarVslHostingPage, CompareStackPage, FaqPage,
} from "@/pages/seoPages";
import { BlogIndexPage, BlogPostPage } from "@/pages/blogPages";
import CompareIndex from "@/pages/CompareIndex";
import VideoMarketingLanding from "@/pages/VideoMarketingLanding";
import Brandverse from "@/pages/Brandverse";
import Login from "@/pages/Login";
import DashboardPreview from "@/pages/DashboardPreview";
import SelectPlan from "@/pages/SelectPlanV2";
import Apply from "@/pages/Apply";
import Audit from "@/pages/Audit";
import Privacy from "@/pages/Privacy";
import DataDeletion from "@/pages/DataDeletion";
import InstagramScheduler from "@/pages/client/InstagramScheduler";
import InstagramUnified from "@/pages/client/InstagramUnified";
import Terms from "@/pages/Terms";
import Onboarding from "@/pages/Onboarding";
import VerifyPhone from "@/pages/VerifyPhone";
import AddPhone from "@/pages/AddPhone";
import BookCall from "@/pages/BookCall";
import PublicForm from "@/pages/PublicForm";
import PublicBooking from "@/pages/PublicBooking";
import CancelBooking from "@/pages/CancelBooking";
import RescheduleBooking from "@/pages/RescheduleBooking";
import EmbedBooking from "@/pages/EmbedBooking";
import WebinarFunnelLanding from "@/pages/public/WebinarFunnelLanding";
import WebinarFunnelLive from "@/pages/public/WebinarFunnelLive";
import WebinarFunnels from "@/pages/client/WebinarFunnels";
import WebinarFunnelEditor from "@/pages/client/WebinarFunnelEditor";
import WebinarSetupWizard from "@/pages/client/WebinarSetupWizard";

// New webinars start in the guided wizard; "?mode=advanced" opens the plain form.
const V_ClientDocuments = withToolVideo(ClientDocuments, "documents");
const V_CompetitorStudy = withToolVideo(CompetitorStudy, "competitor");
const V_AIDesign = withToolVideo(AIDesign, "design");
const V_ContentAnalyser = withToolVideo(ContentAnalyser, "analyser");
const V_AIVideoEditor = withToolVideo(AIVideoEditor, "aivideo");
const V_VideoClipEditor = withToolVideo(VideoClipEditor, "editor");
const V_VideoEditorStudio = withToolVideo(VideoEditorStudio, "editor");
const V_ScreenRecorder = withToolVideo(ScreenRecorder, "recorder");
const V_Recordings = withToolVideo(Recordings, "recorder");
const V_ClientProjectTracker = withToolVideo(ClientProjectTracker, "projecttracker");
const V_ToolsHub = withToolVideo(ToolsHub, "tools");
const V_ContentAnalyserYouTube = withToolVideo(ContentAnalyserYouTube, "analyser");
const V_ContentAnalyserInstagram = withToolVideo(ContentAnalyserInstagram, "analyser");
const V_ClientDashboard = withToolVideo(ClientDashboard, ["dashboard", "hero"]);
const V_AIIdeas = withToolVideo(AIIdeas, "ideas");
const V_InstagramScheduler = withToolVideo(InstagramScheduler, "sched");
const V_DMAutomation = withToolVideo(DMAutomation, ["aisetter", "dm"]);
const V_WebinarFunnels = withToolVideo(WebinarFunnels, ["webinar", "ytlive"]);
const V_WebinarStudio = withToolVideo(WebinarStudio, "live");
const V_ClientCRM = withToolVideo(ClientCRM, "aicrm");
const V_Community = withToolVideo(Community, "community");
const V_ClientProgress = withToolVideo(ClientProgress, "streaks");
const V_PagesHub = withToolVideo(PagesHub, ["funnels", "aicrm"]);
const V_AIContentPlanner = withToolVideo(AIContentPlanner, "ideas");
const V_ContentCalendar = withToolVideo(ContentCalendar, "sched");
const V_TwitterScheduler = withToolVideo(TwitterScheduler, "sched");
const V_LinkedInScheduler = withToolVideo(LinkedInScheduler, "sched");
const V_YouTubeScheduler = withToolVideo(YouTubeScheduler, "sched");
const V_DMTracker = withToolVideo(DMTracker, ["aisetter", "dm"]);
const V_DMHub = withToolVideo(DMHub, ["aisetter", "dm"]);
const V_SendDM = withToolVideo(SendDM, ["aisetter", "dm"]);
const V_FormsHub = withToolVideo(FormsHub, "funnels");
const V_FormsCRM = withToolVideo(FormsCRM, "aicrm");
const V_WebinarFunnelNew = withToolVideo(WebinarFunnelNew, ["webinar", "ytlive"]);
const V_WebinarAssistantPage = withToolVideo(WebinarAssistantPage, ["webinar", "ytlive"]);
const V_WebinarFunnelRegistrations = withToolVideo(WebinarFunnelRegistrations, ["webinar", "ytlive"]);
const V_WebinarCloserReview = withToolVideo(WebinarCloserReview, ["webinar", "ytlive"]);
const V_WebinarAnalytics = withToolVideo(WebinarAnalytics, "live");
const V_ClientVideoMarketing = withToolVideo(ClientVideoMarketing, "video");
const V_TrackingHome = withToolVideo(TrackingHome, "tracking");
const V_ContentTrackingIndex = withToolVideo(ContentTrackingIndex, "tracking");
const V_InstagramTracking = withToolVideo(InstagramTracking, "tracking");
const V_YouTubeTracking = withToolVideo(YouTubeTracking, "tracking");

function WebinarFunnelNew() {
  const advanced = new URLSearchParams(useSearch()).get("mode") === "advanced";
  return advanced ? <WebinarFunnelEditor id="new" /> : <WebinarSetupWizard />;
}
import WebinarFunnelRegistrations from "@/pages/client/WebinarFunnelRegistrations";
import WebinarCloserReview from "@/pages/client/WebinarCloserReview";

import ClientDashboard from "@/pages/client/Dashboard";
import ClientDocuments from "@/pages/client/Documents";
import ClientChat from "@/pages/client/Chat";
import ClientProgress from "@/pages/client/Progress";
import ClientCalls from "@/pages/client/Calls";
import { TrackingHome, ContentTrackingIndex, InstagramTracking, YouTubeTracking } from "@/pages/client/TrackingPages";
import MetaAdsTracking from "@/pages/client/MetaAdsTracking";
import ContentCalendar from "@/pages/client/ContentCalendar";
import AIIdeas from "@/pages/client/AIIdeas";
import CarouselStudio from "@/pages/client/CarouselStudio";
import AIDesign from "@/pages/client/AIDesign";
import CompetitorStudy from "@/pages/client/CompetitorStudy";
import CoachChat from "@/pages/client/CoachChat";
import DMTracker from "@/pages/client/DMTracker";
import DMHub from "@/pages/client/DMHub";
import DMAutomation from "@/pages/client/DMAutomation";
import AIVideoEditor from "@/pages/client/AIVideoEditor";
import TwitterScheduler from "@/pages/client/TwitterScheduler";
import LinkedInScheduler from "@/pages/client/LinkedInScheduler";
import YouTubeScheduler from "@/pages/client/YouTubeScheduler";
import Sessions from "@/pages/client/Sessions";
import Credits from "@/pages/client/Credits";
import PlanSettings from "@/pages/client/PlanSettings";
import Payments from "@/pages/client/Payments";
import GetPaid from "@/pages/client/GetPaid";
import LeadMagnetGenerator from "@/pages/client/LeadMagnetGenerator";
import InstagramStoryGenerator from "@/pages/client/InstagramStoryGenerator";
import BrandKitBuilder from "@/pages/client/BrandKitBuilder";
import ICPBuilder from "@/pages/client/ICPBuilder";
import SOPGenerator from "@/pages/client/SOPGenerator";
import AudiencePsychologyMap from "@/pages/client/AudiencePsychologyMap";
import AIContentPlanner from "@/pages/client/AIContentPlanner";
import ContentAnalyser from "@/pages/client/ContentAnalyser";
import ContentAnalyserYouTube from "@/pages/client/ContentAnalyserYouTube";
import ContentAnalyserInstagram from "@/pages/client/ContentAnalyserInstagram";
import SendDM from "@/pages/client/SendDM";
import ToolsHub from "@/pages/client/ToolsHub";
import FormsHub from "@/pages/client/FormsHub";
import FormBuilder from "@/pages/client/FormBuilder";
import FormResponses from "@/pages/client/FormResponses";
import FormsCRM from "@/pages/client/FormsCRM";
import VideoEditorStudio from "@/pages/client/VideoEditorStudio";
import VideoClipEditor from "@/pages/client/VideoClipEditor";
import ScreenRecorder from "@/pages/client/ScreenRecorder";
import RepurposePage from "@/pages/client/Repurpose";
import HookLibraryPage from "@/pages/client/HookLibrary";
import WinnersBoardPage from "@/pages/client/Winners";
import CaptionWriterPage from "@/pages/client/CaptionWriter";
import WebinarStudio from "@/pages/client/WebinarStudio";
import WebinarAnalytics from "@/pages/client/WebinarAnalytics";
import WatchWebinar from "@/pages/public/WatchWebinar";
import WatchRecording from "@/pages/public/WatchRecording";
import Recordings from "@/pages/client/Recordings";
import PanelistInvite from "@/pages/public/PanelistInvite";
import PanelistStudio from "@/pages/public/PanelistStudio";
import WatchVideo from "@/pages/public/WatchVideo";
import EmbedPlayer from "@/pages/public/EmbedPlayer";
import PublicLandingPage from "@/pages/public/PublicLandingPage";
import ChannelView from "@/pages/public/ChannelView";
import ClipFinder from "@/pages/client/ClipFinder";
import Community from "@/pages/client/Community";
import ClientVideoMarketing from "@/pages/client/VideoMarketing";
import VideoMarketingAddon from "@/pages/client/VideoMarketingAddon";
import IgGrowthTracker from "@/pages/client/IgGrowthTracker";
import ClientProjectTracker from "@/pages/client/ProjectTracker";
import ClientCRM from "@/pages/client/CRM";
import LandingPages from "@/pages/client/LandingPages";
import PagesHub from "@/pages/client/PagesHub";
import LandingPageBuilder from "@/pages/client/LandingPageBuilder";
import Funnels from "@/pages/client/Funnels";
import FunnelBuilder from "@/pages/client/FunnelBuilder";
import FunnelStepBuilder from "@/pages/client/FunnelStepBuilder";
import Pages from "@/pages/client/Pages";
import Domains from "@/pages/client/Domains";
import FunnelAnalytics from "@/pages/client/FunnelAnalytics";
import FunnelAutomations from "@/pages/client/FunnelAutomations";
import FunnelDomain from "@/pages/client/FunnelDomain";
// PublicFunnelDomain (legacy custom-domain redirector) is superseded by HostGate; file kept for reference.
import PublicFunnelStep from "@/pages/public/PublicFunnelStep";
import PageStudio, { PageStudioNew } from "@/pages/client/PageStudio";

import AdminDashboard from "@/pages/admin/Dashboard";
import AdminClients from "@/pages/admin/Clients";
import AdminClientDetail from "@/pages/admin/ClientDetail";
import AdminChat from "@/pages/admin/Chat";
import AdminSettings from "@/pages/admin/Settings";
import AdminTracking from "@/pages/admin/Tracking";
import AdminAIIdeas from "@/pages/admin/AdminAIIdeas";
import AdminCredits from "@/pages/admin/AdminCredits";
import AdminCRM from "@/pages/admin/AdminCRM";
import AdminCRMSuite from "@/pages/admin/AdminCRMSuite";
import AdminChurnAnalysis from "@/pages/admin/AdminChurnAnalysis";
import AdminReferrals from "@/pages/admin/AdminReferrals";
import AdminUsers from "@/pages/admin/AdminUsers";
import AdminSignups from "@/pages/admin/AdminSignups";
import AdminLeadHeatmap from "@/pages/admin/AdminLeadHeatmap";
import AdminResponses from "@/pages/admin/AdminResponses";
import AdminDeletionReview from "@/pages/admin/AdminDeletionReview";
import AdminCommunity from "@/pages/admin/AdminCommunity";
import AdminScheduling from "@/pages/admin/AdminScheduling";
import AdminVideoMarketing from "@/pages/admin/AdminVideoMarketing";
import AdminDailyTracker from "@/pages/admin/AdminDailyTracker";
import AdminToolHeatmap from "@/pages/admin/AdminToolHeatmap";
import AuditReport from "@/pages/client/AuditReport";
import AdminWorkWithUs from "@/pages/admin/AdminWorkWithUs";
import WorkWithUs from "@/pages/WorkWithUs";
import ThankYou from "@/pages/ThankYou";
import ProjectTracker from "@/pages/admin/ProjectTracker";
import AdminFeedback from "@/pages/admin/AdminFeedback";
import AdminAnalytics from "@/pages/admin/AdminAnalytics";

import PortalEliteMembers from "@/pages/portal/EliteMembers";
import PortalSessionsHub from "@/pages/portal/SessionsHub";
import PortalSchedulingHub from "@/pages/portal/SchedulingHub";
import PortalCalendar from "@/pages/portal/Calendar";
import PortalCourseModules from "@/pages/portal/CourseModules";
import PortalDailyRead from "@/pages/portal/DailyRead";
import PortalProjectTracker from "@/pages/portal/ProjectTracker";
import PortalSettings from "@/pages/portal/Settings";

import SuperAdminOverview from "@/pages/super-admin/Overview";
import SuperAdminClientList from "@/pages/super-admin/ClientList";
import SuperAdminDocuments from "@/pages/super-admin/DocumentsList";
import SuperAdminTodos from "@/pages/super-admin/TodoList";
import SuperAdminDailyRead from "@/pages/super-admin/DailyRead";
import SuperAdminInspiration from "@/pages/super-admin/Inspiration";
import SuperAdminContentTracker from "@/pages/super-admin/ContentTracker";

function PortalGuard({ component: Component, ...props }: any) {
  const { user, isLoading } = useAuth();
  if (isLoading) return (
    <div className="flex items-center justify-center min-h-screen bg-white">
      <div className="w-6 h-6 rounded-full border-2 animate-spin" style={{ borderColor: "#2e78ef", borderTopColor: "transparent" }} />
    </div>
  );
  if (!user) return <Redirect to="/login" />;
  if (user.email !== "oravini@gmail.com") return <Redirect to="/login" />;
  return <ErrorBoundary><Component {...props} /></ErrorBoundary>;

}

function SuperAdminGuard({ component: Component, ...props }: any) {
  const { user, isLoading } = useAuth();
  useCalmLight();
  if (isLoading) return (
    <div className="flex items-center justify-center min-h-screen bg-white">
      <div className="w-6 h-6 rounded-full border-2 animate-spin" style={{ borderColor: "#2e78ef", borderTopColor: "transparent" }} />
    </div>
  );
  if (!user) return <Redirect to="/login" />;
  if (user.email !== "oravini@gmail.com") return <Redirect to="/login" />;
  return <ErrorBoundary><Component {...props} /></ErrorBoundary>;
}

function Guard({ component: Component, adminOnly = false, ...props }: any) {
  const { user, isLoading } = useAuth();
  useCalmLight();
  if (isLoading) return (
    <div className="flex items-center justify-center min-h-screen bg-white">
      <div className="w-6 h-6 rounded-full border-2 animate-spin" style={{ borderColor: "#2e78ef", borderTopColor: "transparent" }} />
    </div>
  );
  if (!user) return <Redirect to="/login" />;
  if (user.email === "oravini@gmail.com") return <Redirect to="/super-admin/overview" />;
  if (adminOnly && (user as any).role !== "admin") return <Redirect to="/dashboard" />;
  if ((user as any).role !== "admin" && !(user as any).surveyCompleted) return <Redirect to="/onboarding" />;
  if ((user as any).role !== "admin" && !(user as any).phone) return <Redirect to="/add-phone" />;
  if ((user as any).role !== "admin" && !user.planConfirmed) return <Redirect to="/select-plan" />;
  return <Component {...props} />;
}

/** Login only (no onboarding/plan gate): the audit report is promised right after signup. */
function AuthOnly({ component: Component }: any) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <div className="flex items-center justify-center min-h-screen bg-white"><div className="w-6 h-6 rounded-full border-2 animate-spin" style={{ borderColor: "#2e78ef", borderTopColor: "transparent" }} /></div>;
  if (!user) return <Redirect to="/login?redirect=/audit/report" />;
  // New signups answer the 15 onboarding questions first, then land on their report.
  if ((user as any).role !== "admin" && !(user as any).surveyCompleted) return <Redirect to="/onboarding?next=/audit/report" />;
  return <Component />;
}

function HomeRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) return (
    <div className="flex items-center justify-center min-h-screen bg-white">
      <div className="w-6 h-6 rounded-full border-2 animate-spin" style={{ borderColor: "#2e78ef", borderTopColor: "transparent" }} />
    </div>
  );
  if (!user) return <Landing />;
  if (user.email === "oravini@gmail.com") return <Redirect to="/super-admin/overview" />;
  if ((user as any).role === "admin") return <Redirect to="/admin" />;
  if (!(user as any).surveyCompleted) return <Redirect to="/onboarding" />;
  if (!(user as any).phone) return <Redirect to="/add-phone" />;
  if (!user.planConfirmed) return <Redirect to="/select-plan" />;
  return <Redirect to="/dashboard" />;
}

// Known app hostnames — custom domain detection skips these
const APP_HOSTNAMES = ["localhost", "oravini.com", "www.oravini.com", "app.oravini.com", "onrender.com"]; // onrender.com: Render service + PR preview hosts (*.onrender.com)
// Hosts that might serve a single published page: custom domains and <sub>.<base domain>.
// Exact app hosts, localhost and *.onrender.com never trigger a lookup.
const _host = window.location.hostname;
const EXACT_APP_HOSTS = ["localhost", "127.0.0.1", "oravini.com", "www.oravini.com", "app.oravini.com"];
const mayBePageHost = !EXACT_APP_HOSTS.includes(_host) && !_host.endsWith(".onrender.com");
void APP_HOSTNAMES;

type HostResolution = { kind: "app" } | { kind: "landing"; slug: string } | { kind: "funnel"; slug: string } | { kind: "pending"; domain: string };

/** Host-header routing: serves a page/funnel on its own (sub)domain; anything unknown falls back to the app. */
function HostGate({ children }: { children: React.ReactNode }) {
  const [res, setRes] = useState<HostResolution | null>(mayBePageHost ? null : { kind: "app" });
  const [location] = useLocation();
  useEffect(() => {
    if (!mayBePageHost) return;
    fetch("/api/public/resolve-host").then(r => (r.ok ? r.json() : { kind: "app" })).catch(() => ({ kind: "app" })).then(setRes);
  }, []);
  if (!res) return (
    <div className="flex items-center justify-center min-h-screen bg-white">
      <div className="w-6 h-6 rounded-full border-2 animate-spin" style={{ borderColor: "#2e78ef", borderTopColor: "transparent" }} />
    </div>
  );
  if (res.kind === "landing") return <PublicLandingPage slugOverride={res.slug} />;
  if (res.kind === "funnel") {
    const seg = location.split("/").filter(Boolean);
    const step = seg[0] === "f" ? seg[2] : seg[0];
    return <PublicFunnelStep key={step || "root"} funnelSlugOverride={res.slug} stepSlugOverride={step} />;
  }
  if (res.kind === "pending") return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#040406] px-6 text-center">
      <p className="text-white font-bold text-lg">This domain is being connected</p>
      <p className="text-zinc-500 text-sm">{res.domain} isn't verified yet. If you own it, finish DNS verification in Oravini.</p>
    </div>
  );
  return <>{children}</>;
}

/** Shown at /f/:slug when the slug is neither a published form nor an active funnel. */
function PublicSlugNotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-white">
      <div className="text-center">
        <p className="text-gray-900 font-bold text-xl mb-2">Page not found</p>
        <p className="text-gray-500 text-sm">This link is not available.</p>
      </div>
    </div>
  );
}

function Router() {
  return <HostGate><AppRoutes /></HostGate>;
}

function AppRoutes() {
  return (
    <Switch>
      {/* Public */}
      <Route path="/" component={HomeRedirect} />
      <Route path="/oravini" component={Landing} />
      <Route path="/new-home" component={Landing} />
      <Route path="/lusion" component={Landing} />
      <Route path="/video-marketing-diagnostic" component={VideoMarketingDiagnostic} />
      <Route path="/video-marketing-landing" component={Landing} />
      <Route path="/login" component={Login} />
      <Route path="/pricing">{() => { window.location.replace("/#pricing"); return null; }}</Route>
      <Route path="/register">{() => { window.location.replace("/login?tab=register"); return null; }}</Route>
      <Route path="/preview" component={DashboardPreview} />
      <Route path="/privacy" component={Privacy} />
      <Route path="/data-deletion" component={DataDeletion} />
      <Route path="/terms" component={Terms} />
      <Route path="/manychat-alternative" component={ManyChatAlternativePage} />
      <Route path="/vs/manychat" component={VsManychatPage} />
      <Route path="/instagram-dm-automation" component={IgDmAutomationPage} />
      <Route path="/webinar-platform" component={WebinarPlatformPage} />
      <Route path="/dm-automation-for-coaches" component={DmCoachesPage} />
      <Route path="/dm-automation-for-real-estate-agents" component={DmRealEstatePage} />
      <Route path="/dm-automation-for-fitness-coaches" component={DmFitnessPage} />
      <Route path="/dm-automation-for-salons" component={DmSalonsPage} />
      <Route path="/automated-webinar-platform" component={AutomatedWebinarPage} />
      <Route path="/comment-to-dm-automation" component={CommentToDmPage} />
      <Route path="/what-is-oravini" component={WhatIsOraviniPage} />
      <Route path="/competitor-analysis-for-creators" component={CompetitorAnalysisPage} />
      <Route path="/ai-content-ideas-for-creators" component={AiContentIdeasPage} />
      <Route path="/instagram-carousel-generator" component={CarouselGeneratorPage} />
      <Route path="/webinar-and-vsl-hosting" component={WebinarVslHostingPage} />
      <Route path="/compare/oravini-vs-multiple-creator-tools" component={CompareStackPage} />
      <Route path="/compare" component={CompareIndex} />
      <Route path="/faq" component={FaqPage} />
      <Route path="/webinar-platform-for-coaches" component={WebinarCoachesPage} />
      <Route path="/webinar-platform-for-course-creators" component={WebinarCourseCreatorsPage} />
      <Route path="/vs/chatfuel" component={VsChatfuelPage} />
      <Route path="/vs/kajabi" component={VsKajabiPage} />
      <Route path="/vs/webinarjam" component={VsWebinarjamPage} />
      <Route path="/blog" component={BlogIndexPage} />
      <Route path="/blog/:slug">{(params) => <BlogPostPage slug={params.slug} />}</Route>
      <Route path="/apply" component={Apply} />
      <Route path="/work-with-us" component={Brandverse} />
      <Route path="/work-with-us/apply" component={WorkWithUs} />
      <Route path="/audit" component={Audit} />
      <Route path="/select-plan" component={SelectPlan} />
      <Route path="/thank-you" component={ThankYou} />
      <Route path="/verify-phone" component={VerifyPhone} />
      <Route path="/onboarding" component={Onboarding} />
      <Route path="/add-phone" component={AddPhone} />
      <Route path="/book-a-call" component={BookCall} />
      {/* /f/:slug is shared by forms (forms.slug) and funnel roots (funnels.slug) — two
          separate tables. Forms keep priority so every existing form link renders exactly
          as before; only when the forms API 404s do we fall through to the funnel's first
          step. Funnel steps (/f/:slug/:stepSlug) are routed further down. */}
      <Route path="/f/:slug">{() => <PublicForm fallback={<PublicFunnelStep notFound={<PublicSlugNotFound />} />} />}</Route>
      <Route path="/book/:slug">{() => <PublicBooking />}</Route>
      <Route path="/cancel/:bookingId">{() => <CancelBooking />}</Route>
      <Route path="/reschedule/:bookingId">{() => <RescheduleBooking />}</Route>
      <Route path="/book/embed/:slug">{() => <EmbedBooking />}</Route>
      <Route path="/watch/:code">{() => <WatchWebinar />}</Route>
      <Route path="/r/:token">{() => <WatchRecording />}</Route>
      <Route path="/webinar-invite/:token">{() => <PanelistInvite />}</Route>
      <Route path="/webinar-panelist/:id">{() => <PanelistStudio />}</Route>
      <Route path="/join/:code">{() => <WatchWebinar />}</Route>
      <Route path="/watch-video/:id">{() => <WatchVideo />}</Route>
      <Route path="/embed/:id">{() => <EmbedPlayer />}</Route>
      <Route path="/lp/:slug">{() => <PublicLandingPage />}</Route>
      <Route path="/c/:slug">{() => <ChannelView />}</Route>
      <Route path="/w/:slug/live">{() => <WebinarFunnelLive />}</Route>
      <Route path="/w/:slug">{() => <WebinarFunnelLanding />}</Route>


      {/* Client — protected */}
      <Route path="/dashboard">{() => <Guard component={V_ClientDashboard} />}</Route>
      <Route path="/documents">{() => <Guard component={V_ClientDocuments} />}</Route>
      <Route path="/chat">{() => <Guard component={ClientChat} />}</Route>
      <Route path="/community">{() => <Guard component={V_Community} />}</Route>
      <Route path="/progress">{() => <Guard component={V_ClientProgress} />}</Route>
      <Route path="/calls">{() => <Guard component={ClientCalls} />}</Route>
      <Route path="/ai-ideas">{() => <Guard component={V_AIIdeas} />}</Route>
      <Route path="/boards/:id">{() => <Guard component={BoardCanvas} />}</Route>
      <Route path="/boards">{() => <Guard component={Boards} />}</Route>
      <Route path="/carousel-studio">{() => <Guard component={CarouselStudio} />}</Route>
      <Route path="/ai-design">{() => <Guard component={V_AIDesign} />}</Route>
      <Route path="/lead-magnet">{() => <Guard component={LeadMagnetGenerator} />}</Route>
      <Route path="/story-generator">{() => <Guard component={InstagramStoryGenerator} />}</Route>
      <Route path="/brand-kit-builder">{() => <Guard component={BrandKitBuilder} />}</Route>
      <Route path="/icp-builder">{() => <Guard component={ICPBuilder} />}</Route>
      <Route path="/audience-psychology-map">{() => <Guard component={AudiencePsychologyMap} />}</Route>
      <Route path="/sop-generator">{() => <Guard component={SOPGenerator} />}</Route>
      <Route path="/ai-content-planner">{() => <Guard component={V_AIContentPlanner} />}</Route>
      <Route path="/ai-coach">{() => <Guard component={CoachChat} />}</Route>
      <Route path="/content-analyser/youtube">{() => <Guard component={V_ContentAnalyserYouTube} />}</Route>
      <Route path="/content-analyser/instagram">{() => <Guard component={V_ContentAnalyserInstagram} />}</Route>
      <Route path="/content-analyser">{() => <Guard component={V_ContentAnalyser} />}</Route>
      <Route path="/tracking/content/instagram/scheduler">{() => <Guard component={V_InstagramScheduler} />}</Route>
      <Route path="/tracking/content/instagram/insights">{() => <Guard component={InstagramUnified} />}</Route>
      <Route path="/tracking/content/instagram">{() => <Guard component={V_InstagramTracking} />}</Route>
      <Route path="/tracking/content/youtube">{() => <Guard component={V_YouTubeTracking} />}</Route>
      <Route path="/tracking/content/calendar">{() => <Guard component={V_ContentCalendar} />}</Route>
      <Route path="/tracking/content">{() => <Guard component={V_ContentTrackingIndex} />}</Route>
      <Route path="/tracking/competitor">{() => <Guard component={V_CompetitorStudy} />}</Route>
      <Route path="/tracking/ads">{() => <Guard component={MetaAdsTracking} />}</Route>
      <Route path="/tracking">{() => <Guard component={V_TrackingHome} />}</Route>
      <Route path="/content-tracking">{() => <Guard component={V_TrackingHome} />}</Route>
      <Route path="/dm-automation">{() => <Guard component={V_DMAutomation} />}</Route>
      <Route path="/pages-hub">{() => <Guard component={V_PagesHub} />}</Route>
      <Route path="/landing-pages">{() => <Redirect to="/pages-hub" />}</Route>
      <Route path="/landing-pages/:id/edit">{() => <Guard component={LandingPageBuilder} />}</Route>
      <Route path="/funnels">{() => <Redirect to="/pages-hub" />}</Route>
      <Route path="/funnels/:id/edit">{() => <Guard component={FunnelBuilder} />}</Route>
      <Route path="/funnels/:id/analytics">{() => <Guard component={FunnelAnalytics} />}</Route>
      <Route path="/funnels/:id/automations">{() => <Guard component={FunnelAutomations} />}</Route>
      <Route path="/funnels/:id/domain">{() => <Guard component={FunnelDomain} />}</Route>
      <Route path="/funnels/:funnelId/steps/:stepId/edit">{() => <Guard component={FunnelStepBuilder} />}</Route>
      <Route path="/pages">{() => <Redirect to="/pages-hub" />}</Route>
      <Route path="/pages/new">{() => <Guard component={PageStudioNew} />}</Route>
      <Route path="/pages/studio/:id">{() => <Guard component={PageStudio} />}</Route>
      <Route path="/pages/:funnelId/step/:stepId">{() => <Guard component={FunnelStepBuilder} />}</Route>
      <Route path="/domains">{() => <Redirect to="/pages-hub" />}</Route>
      <Route path="/f/:slug/:stepSlug">{() => <PublicFunnelStep />}</Route>
      <Route path="/dm-tracker">{() => <Guard component={V_DMTracker} />}</Route>
      <Route path="/dm-hub">{() => <Guard component={V_DMHub} />}</Route>
      <Route path="/send-dm">{() => <Guard component={V_SendDM} />}</Route>
      <Route path="/video-editor">{() => <Guard component={V_VideoClipEditor} />}</Route>
      <Route path="/ai-video-planner">{() => <Guard component={V_AIVideoEditor} />}</Route>
      <Route path="/video-studio">{() => <Guard component={V_VideoEditorStudio} />}</Route>
      <Route path="/video-clip-editor">{() => <Guard component={V_VideoClipEditor} />}</Route>
      <Route path="/screen-recorder">{() => <Guard component={V_ScreenRecorder} />}</Route>
      <Route path="/oravini-recorder">{() => <Guard component={V_ScreenRecorder} />}</Route>
      <Route path="/recordings">{() => <Guard component={V_Recordings} />}</Route>
      <Route path="/webinar-studio/:id/analytics">{(p) => <Guard component={V_WebinarAnalytics} id={p.id} />}</Route>
      <Route path="/webinar-studio/:id">{(p) => <Guard component={V_WebinarStudio} id={p.id} />}</Route>
      <Route path="/clip-finder">{() => <Guard component={ClipFinder} />}</Route>
      <Route path="/ig-tracker">{() => { window.location.replace("/tracking/content/instagram"); return null; }}</Route>
      <Route path="/ig-growth-tracker">{() => <Guard component={IgGrowthTracker} />}</Route>
      <Route path="/sessions">{() => <Guard component={Sessions} />}</Route>
      <Route path="/twitter-scheduler">{() => <Guard component={V_TwitterScheduler} />}</Route>
      <Route path="/linkedin-scheduler">{() => <Guard component={V_LinkedInScheduler} />}</Route>
      <Route path="/youtube-scheduler">{() => <Guard component={V_YouTubeScheduler} />}</Route>
      <Route path="/credits">{() => <Guard component={Credits} />}</Route>
      <Route path="/settings">{() => <Redirect to="/settings/plan" />}</Route>
      <Route path="/settings/plan">{() => <Guard component={PlanSettings} />}</Route>
      <Route path="/settings/connections">{() => <Guard component={PlanSettings} />}</Route>
      <Route path="/payments">{() => <Guard component={Payments} />}</Route>
      <Route path="/get-paid">{() => <Guard component={GetPaid} />}</Route>
      <Route path="/video-marketing">{() => <Guard component={V_ClientVideoMarketing} />}</Route>
      {/* Top-level "Video Hosting" sidebar entry: same studio, opened on its hosting section. */}
      <Route path="/video-hosting">{() => <Guard component={V_ClientVideoMarketing} section="video-hosting" />}</Route>
      <Route path="/video-marketing-addon">{() => <Guard component={VideoMarketingAddon} />}</Route>
      <Route path="/tools/forms/crm">{() => <Guard component={V_FormsCRM} />}</Route>
      <Route path="/tools/forms/:id/responses">{(p) => <Guard component={FormResponses} id={p.id} />}</Route>
      <Route path="/tools/forms/:id">{(p) => <Guard component={FormBuilder} id={p.id} />}</Route>
      <Route path="/tools/forms">{() => <Guard component={V_FormsHub} />}</Route>
      <Route path="/tools/webinars/assistant">{() => <Guard component={V_WebinarAssistantPage}/>}</Route>
      <Route path="/tools/webinars/:id/registrations">{(p) => <Guard component={V_WebinarFunnelRegistrations} id={p.id} />}</Route>
      <Route path="/tools/webinars/:id/follow-ups">{(p) => <Guard component={V_WebinarCloserReview} id={p.id} />}</Route>
      <Route path="/tools/webinars/new">{() => <Guard component={V_WebinarFunnelNew} />}</Route>
      <Route path="/tools/webinars/:id/setup">{(p) => <Guard component={WebinarSetupWizard} id={p.id} />}</Route>
      <Route path="/tools/webinars/:id">{(p) => <Guard component={WebinarFunnelEditor} id={p.id} />}</Route>
      <Route path="/tools/webinars">{() => <Guard component={V_WebinarFunnels} />}</Route>
      <Route path="/tools">{() => <Guard component={V_ToolsHub} />}</Route>
      <Route path="/project-tracker">{() => <Guard component={V_ClientProjectTracker} />}</Route>
      <Route path="/crm">{() => <Guard component={V_ClientCRM} />}</Route>
      <Route path="/repurpose">{() => <Guard component={RepurposePage} />}</Route>
      <Route path="/hook-library">{() => <Guard component={HookLibraryPage} />}</Route>
      <Route path="/post-next">{() => <Redirect to="/ai-ideas?tab=post-next" />}</Route>
      <Route path="/winners">{() => <Guard component={WinnersBoardPage} />}</Route>
      <Route path="/caption-writer">{() => <Guard component={CaptionWriterPage} />}</Route>


      {/* Oravini Portal — protected, oravini@gmail.com only */}
      <Route path="/portal/elite-members">{() => <PortalGuard component={PortalEliteMembers} />}</Route>
      <Route path="/portal/sessions">{() => <PortalGuard component={PortalSessionsHub} />}</Route>
      <Route path="/portal/scheduling">{() => <PortalGuard component={PortalSchedulingHub} />}</Route>
      <Route path="/portal/calendar">{() => <PortalGuard component={PortalCalendar} />}</Route>
      <Route path="/portal/courses">{() => <PortalGuard component={PortalCourseModules} />}</Route>
      <Route path="/portal/daily-read">{() => <PortalGuard component={PortalDailyRead} />}</Route>
      <Route path="/portal/projects">{() => <PortalGuard component={PortalProjectTracker} />}</Route>
      <Route path="/portal/settings">{() => <PortalGuard component={PortalSettings} />}</Route>
      <Route path="/portal">{() => <Redirect to="/super-admin/clients" />}</Route>

      {/* Super Admin — oravini@gmail.com personal workspace */}
      <Route path="/super-admin/clients">{() => <SuperAdminGuard component={SuperAdminClientList} />}</Route>
      <Route path="/super-admin/documents">{() => <SuperAdminGuard component={SuperAdminDocuments} />}</Route>
      <Route path="/super-admin/todos">{() => <SuperAdminGuard component={SuperAdminTodos} />}</Route>
      <Route path="/super-admin/content-tracker">{() => <SuperAdminGuard component={SuperAdminContentTracker} />}</Route>
      <Route path="/super-admin/daily-read">{() => <SuperAdminGuard component={SuperAdminDailyRead} />}</Route>
      <Route path="/super-admin/inspiration">{() => <SuperAdminGuard component={SuperAdminInspiration} />}</Route>
      <Route path="/super-admin/overview">{() => <SuperAdminGuard component={SuperAdminOverview} />}</Route>
      <Route path="/super-admin">{() => <Redirect to="/super-admin/overview" />}</Route>

      {/* Admin — protected */}
      <Route path="/admin/clients/:id">{(p) => <Guard component={AdminClientDetail} adminOnly id={p.id} />}</Route>
      <Route path="/admin/clients">{() => <Guard component={AdminClients} adminOnly />}</Route>
      <Route path="/admin/chat">{() => <Guard component={AdminChat} adminOnly />}</Route>
      <Route path="/admin/settings">{() => <Guard component={AdminSettings} adminOnly />}</Route>
      <Route path="/admin/tracking">{() => <Guard component={AdminTracking} adminOnly />}</Route>
      <Route path="/admin/meta-ads">{() => <Redirect to="/admin" />}</Route>
      <Route path="/admin/competitor-study">{() => <Guard component={CompetitorStudy} adminOnly useAdmin={true} />}</Route>
      <Route path="/admin/ai-ideas">{() => <Guard component={AdminAIIdeas} adminOnly />}</Route>
      <Route path="/admin/video-editor">{() => <Guard component={VideoClipEditor} adminOnly useAdmin={true} />}</Route>
      <Route path="/admin/ai-video-planner">{() => <Guard component={AIVideoEditor} adminOnly useAdmin={true} />}</Route>
      <Route path="/admin/scheduling">{() => <Guard component={AdminScheduling} adminOnly />}</Route>
      <Route path="/admin/credits">{() => <Guard component={AdminCredits} adminOnly />}</Route>
      <Route path="/admin/crm">{() => <Redirect to="/admin/crm-suite" />}</Route>
      <Route path="/admin/crm-legacy">{() => <Guard component={AdminCRM} adminOnly />}</Route>
      <Route path="/admin/crm-suite">{() => <Guard component={AdminCRMSuite} adminOnly />}</Route>
      <Route path="/admin/email-marketing">{() => <Redirect to="/admin" />}</Route>
      <Route path="/admin/churn">{() => <Guard component={AdminChurnAnalysis} adminOnly />}</Route>
      <Route path="/admin/referrals">{() => <Guard component={AdminReferrals} adminOnly />}</Route>
      <Route path="/admin/users">{() => <Guard component={AdminUsers} adminOnly />}</Route>
      <Route path="/admin/signups">{() => <Guard component={AdminSignups} adminOnly />}</Route>
      {/* Old bookmark: same durable destination. The target route enforces admin access. */}
      <Route path="/admin/all-clients">{() => <Redirect to="/admin/users" />}</Route>
      <Route path="/admin/lead-heatmap">{() => <Guard component={AdminLeadHeatmap} adminOnly />}</Route>
      <Route path="/admin/responses">{() => <Guard component={AdminResponses} adminOnly />}</Route>
      <Route path="/admin/deletion-review">{() => <Guard component={AdminDeletionReview} adminOnly />}</Route>
      <Route path="/admin/community">{() => <Guard component={AdminCommunity} adminOnly />}</Route>
      <Route path="/admin/daily-tracker">{() => <Guard component={AdminDailyTracker} adminOnly />}</Route>
      <Route path="/admin/content-tracker">{() => <Redirect to="/admin" />}</Route>
      <Route path="/admin/audit-leads">{() => <Redirect to="/admin" />}</Route>
      <Route path="/admin/work-with-us">{() => <Guard component={AdminWorkWithUs} adminOnly />}</Route>
      <Route path="/audit/report">{() => <AuthOnly component={AuditReport} />}</Route>
      <Route path="/admin/tool-heatmap">{() => <Guard component={AdminToolHeatmap} adminOnly />}</Route>
      <Route path="/admin/project-tracker">{() => <Guard component={ProjectTracker} adminOnly />}</Route>
      <Route path="/admin/feedback">{() => <Guard component={AdminFeedback} adminOnly />}</Route>
      <Route path="/admin/analytics">{() => <Guard component={AdminAnalytics} adminOnly />}</Route>
      <Route path="/admin">{() => <Guard component={AdminDashboard} adminOnly />}</Route>

      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TooltipProvider>
        <TourProvider>
          <Toaster />
          <GlobalBackground />
          <CustomCursor />
          <CookieBanner />
          <Router />
        </TourProvider>
      </TooltipProvider>
    </ErrorBoundary>
  );
}

