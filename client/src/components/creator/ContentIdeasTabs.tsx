import { useLocation } from "wouter";
import { Sparkles, PenLine } from "lucide-react";
import { postNextPath } from "@/lib/creatorApi";

/** Tab strip inside Content Ideas: the one entry point to Post Next (no separate nav item). */
export default function ContentIdeasTabs({ tab }: { tab: "generate" | "post-next" }) {
  const [, setLocation] = useLocation();
  const item = (id: "generate" | "post-next", label: string, Icon: any, to: string) => (
    <button role="tab" aria-selected={tab === id} data-testid={`tab-${id}`} onClick={() => setLocation(to)}
      className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-semibold rounded-lg transition-colors ${tab === id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
      <Icon className="w-3.5 h-3.5" />{label}
    </button>
  );
  return (
    <div className="flex justify-center" data-testid="content-ideas-tabs">
      <div role="tablist" aria-label="Content Ideas" className="inline-flex gap-1 rounded-xl border border-border bg-muted/30 p-1">
        {item("generate", "Generate ideas", Sparkles, "/ai-ideas")}
        {item("post-next", "Post Next", PenLine, postNextPath())}
      </div>
    </div>
  );
}
