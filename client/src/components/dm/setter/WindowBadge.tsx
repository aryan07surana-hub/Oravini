import { Badge } from "@/components/ui/badge";
import type { WindowInfo } from "./api";
import { timeAgo } from "./api";

/** Green inside 24h, red outside. Unknown last-inbound counts as outside. */
export function WindowBadge({ window: w }: { window: WindowInfo }) {
  return w.inside
    ? <Badge className="bg-green-500/10 text-green-400 border-green-500/30 text-[10px]" data-testid="badge-window-inside">Inside 24h · {timeAgo(w.lastInboundAt)}</Badge>
    : <Badge className="bg-red-500/10 text-red-400 border-red-500/30 text-[10px]" data-testid="badge-window-outside">{w.lastInboundAt ? `Outside 24h · ${timeAgo(w.lastInboundAt)}` : "Outside 24h · unknown"}</Badge>;
}
