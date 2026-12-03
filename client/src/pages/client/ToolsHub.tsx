import { useLocation } from "wouter";
import ClientLayout from "@/components/layout/ClientLayout";
import { ClipboardList, ArrowUpRight, Radio } from "lucide-react";

const BLUE = "#2e78ef";

const TOOLS = [
  {
    id: "quiz-survey",
    label: "Quiz & Survey",
    description: "Build multi-step forms, quizzes and lead-capture surveys with a visual builder.",
    icon: ClipboardList,
    route: "/tools/forms",
  },
  {
    id: "webinar-funnels",
    label: "Webinar Funnels",
    description: "Run YouTube Live webinars with a registration page, live countdown and CTA — and capture every lead.",
    icon: Radio,
    route: "/tools/webinars",
  },
];

const COMING_SOON: { id: string; label: string; description: string; icon: any }[] = [];

function SquareTile({
  icon: Icon,
  label,
  description,
  comingSoon = false,
  onClick,
  testId,
}: {
  icon: any;
  label: string;
  description: string;
  comingSoon?: boolean;
  onClick?: () => void;
  testId?: string;
}) {
  if (comingSoon) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-[#e3ebf7] bg-white/60 opacity-50 cursor-not-allowed p-8 aspect-square text-center">
        <span className="text-[9px] font-bold uppercase tracking-wider text-[#8a94a3] bg-[#eef2f9] px-2 py-0.5 rounded">Coming Soon</span>
        <div className="w-12 h-12 rounded-xl flex items-center justify-center bg-[#eef2f9]">
          <Icon className="w-6 h-6 text-[#8a94a3]" />
        </div>
        <p className="text-xs font-bold text-[#8a94a3] leading-snug">{label}</p>
      </div>
    );
  }

  return (
    <button
      onClick={onClick}
      data-testid={testId}
      className="group relative flex flex-col items-center justify-center gap-5 rounded-2xl border border-[#e3ebf7] bg-white cursor-pointer active:scale-[0.98] transition-all duration-200 outline-none p-8 aspect-square text-center shadow-[0_1px_2px_rgba(11,30,75,0.05),0_10px_28px_-14px_rgba(46,120,239,0.18)] hover:border-[#bcd6f7] hover:shadow-[0_1px_2px_rgba(11,30,75,0.05),0_18px_40px_-16px_rgba(46,120,239,0.35)]"
    >
      <div
        className="w-16 h-16 rounded-2xl flex items-center justify-center transition-colors"
        style={{ background: "linear-gradient(135deg,#eaf2fe 0%,#dbe9fd 100%)", border: "1px solid #d6e4f5" }}
      >
        <Icon className="w-8 h-8" style={{ color: BLUE }} />
      </div>
      <div>
        <p className="text-base font-bold text-[#0b1e4b] leading-snug mb-1.5 tracking-[-0.01em]">{label}</p>
        <p className="text-xs text-[#5b6675] leading-snug px-2">{description}</p>
      </div>
      <span className="absolute bottom-4 right-4 w-7 h-7 rounded-full flex items-center justify-center bg-[#eff5fb] text-[#8a94a3] opacity-0 group-hover:opacity-100 transition-opacity">
        <ArrowUpRight className="w-3.5 h-3.5" />
      </span>
    </button>
  );
}

export default function ToolsHub() {
  const [, navigate] = useLocation();

  return (
    <ClientLayout>
      <div className="min-h-screen" style={{ background: "#f7f9fd" }}>
        <div className="max-w-4xl mx-auto px-6 py-12">

          {/* Header */}
          <div className="mb-12 text-center">
            <div
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-semibold mb-4"
              style={{ background: "#eaf2fe", border: "1px solid #d6e4f5", color: "#1d5fd1" }}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              Tools Platform
            </div>
            <h1 className="text-4xl font-black text-[#0b1e4b] tracking-tight mb-3">
              Your <span style={{ background: "linear-gradient(120deg,#2566d6 0%,#2e78ef 45%,#6fa8f7 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>toolkit</span>
            </h1>
            <p className="text-[#5b6675] text-sm max-w-md mx-auto leading-relaxed">
              Everything you need to capture leads, run surveys, and engage your audience — all in one place.
            </p>
          </div>

          {/* Active tools grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {TOOLS.map(tool => (
              <SquareTile
                key={tool.id}
                icon={tool.icon}
                label={tool.label}
                description={tool.description}
                testId={`tool-tile-${tool.id}`}
                onClick={() => navigate(tool.route)}
              />
            ))}
            {COMING_SOON.map(tool => (
              <SquareTile
                key={tool.id}
                icon={tool.icon}
                label={tool.label}
                description={tool.description}
                comingSoon
              />
            ))}
          </div>

        </div>
      </div>
    </ClientLayout>
  );
}
