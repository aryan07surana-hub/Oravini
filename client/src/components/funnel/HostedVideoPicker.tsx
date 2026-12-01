import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Film, Check, X, Loader2 } from "lucide-react";
import {
  hostedEmbedUrl, parseHostedVideoId, filterHostedVideos, formatVideoDuration, type HostedVideoOption,
} from "@shared/funnelVideo";

// Lets a funnel owner choose one of their hosted videos (Video Marketing > Hosting)
// instead of pasting an /embed/:id URL by hand. Stores the embed URL in the same
// videoUrl field, so the public funnel page needs no change.
export default function HostedVideoPicker({ value, accent, onChange }: {
  value: string;
  accent: string;
  onChange: (url: string) => void;
}) {
  const [query, setQuery] = useState("");
  const { data, isLoading, isError } = useQuery<HostedVideoOption[]>({ queryKey: ["/api/video-events"] });
  const videos = Array.isArray(data) ? data : [];
  const selectedId = parseHostedVideoId(value);
  const shown = filterHostedVideos(videos, query);
  const box: React.CSSProperties = { background: "rgba(255,255,255,0.05)", border: `1px solid ${accent}20` };

  return (
    <div className="mt-3 space-y-2" onClick={e => e.stopPropagation()} data-testid="hosted-video-picker">
      <p className="text-[11px] font-bold text-zinc-400">Pick one of your hosted videos</p>
      {isLoading && <div className="flex items-center gap-2 text-xs text-zinc-500"><Loader2 className="w-3 h-3 animate-spin" />Loading your videos…</div>}
      {isError && <p className="text-xs text-red-400">Could not load your hosted videos. You can still paste a URL below.</p>}
      {!isLoading && !isError && videos.length === 0 && (
        <p className="text-xs text-zinc-500">No hosted videos yet. Upload one in Video Marketing, or paste a URL below.</p>
      )}
      {videos.length > 6 && (
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search your videos…"
          className="w-full px-3 py-2 rounded-lg text-xs text-white outline-none" style={box} />
      )}
      {videos.length > 0 && (
        <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
          {shown.map(v => {
            const active = v.id === selectedId;
            return (
              <button key={v.id} type="button" onClick={() => onChange(hostedEmbedUrl(window.location.origin, v.id))}
                className="w-full flex items-center gap-3 p-2 rounded-lg text-left"
                style={{ ...box, border: `1px solid ${active ? accent : accent + "20"}` }}>
                <div className="w-16 h-9 rounded bg-zinc-800 overflow-hidden flex items-center justify-center flex-shrink-0">
                  {v.thumbnailUrl ? <img src={v.thumbnailUrl} alt="" className="w-full h-full object-cover" /> : <Film className="w-4 h-4 text-zinc-600" />}
                </div>
                <span className="flex-1 min-w-0 text-xs text-white truncate">{v.title}</span>
                {formatVideoDuration(v.duration) && <span className="text-[10px] text-zinc-500">{formatVideoDuration(v.duration)}</span>}
                {active && <Check className="w-3.5 h-3.5 flex-shrink-0" style={{ color: accent }} />}
              </button>
            );
          })}
          {shown.length === 0 && <p className="text-xs text-zinc-500">No videos match "{query}".</p>}
        </div>
      )}
      {selectedId && (
        <button type="button" onClick={() => onChange("")} className="flex items-center gap-1 text-[11px] text-zinc-500 hover:text-red-400">
          <X className="w-3 h-3" />Remove hosted video
        </button>
      )}
      <input value={value || ""} onChange={e => onChange(e.target.value)} placeholder="…or paste a YouTube, Vimeo or embed URL"
        className="w-full px-3 py-2 rounded-lg text-xs text-white outline-none" style={box} />
    </div>
  );
}
