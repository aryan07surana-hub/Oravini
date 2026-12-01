// Instagram analysis mind map: validate what the AI returned, and build one from the rest of the
// analysis when it is missing or malformed, so the Mind Map tab always has a map to show.
export type MindMapBranch = { label: string; emoji?: string; nodes: string[] };
export type IgMindMap = { center: string; branches: MindMapBranch[] };

const clip = (s: unknown, n = 70) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
};

/** Returns a clean map, or null when the input has no usable branches. */
export function normalizeMindmap(raw: any): IgMindMap | null {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.branches)) return null;
  const branches = raw.branches
    .map((b: any): MindMapBranch | null => {
      const nodes = (Array.isArray(b?.nodes) ? b.nodes : []).map((n: any) => clip(n, 90)).filter(Boolean).slice(0, 8);
      const label = clip(b?.label, 40);
      return label && nodes.length ? { label, emoji: typeof b.emoji === "string" ? b.emoji.slice(0, 4) : undefined, nodes } : null;
    })
    .filter(Boolean)
    .slice(0, 6) as MindMapBranch[];
  if (!branches.length) return null;
  return { center: clip(raw.center, 60) || "Content strategy", branches };
}

/** Build a map from post-by-post findings, takeaways and engagement numbers. */
export function fallbackIgMindmap(analysis: any, posts: any[] = []): IgMindMap | null {
  const branches: MindMapBranch[] = [];
  const pbp: any[] = Array.isArray(analysis?.postByPost) ? analysis.postByPost : [];
  const types = new Map<string, number>();
  for (const p of pbp) { const t = clip(p?.contentType, 40); if (t) types.set(t, (types.get(t) || 0) + 1); }
  if (types.size) branches.push({ label: "Content Types", emoji: "📌", nodes: [...types.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, n]) => `${t} (${n})`) });
  const titles = pbp.map(p => clip(p?.title, 60)).filter(Boolean).slice(0, 6);
  if (titles.length) branches.push({ label: "Post Themes", emoji: "🧩", nodes: titles });
  const hooks = pbp.map(p => (Array.isArray(p?.keyPoints) ? clip(p.keyPoints[0], 80) : "")).filter(Boolean).slice(0, 6);
  if (hooks.length) branches.push({ label: "What Works", emoji: "⚡", nodes: hooks });
  const tk: any[] = Array.isArray(analysis?.keyTakeaways) ? analysis.keyTakeaways : [];
  if (tk.length) branches.push({ label: "Key Takeaways", emoji: "🎯", nodes: tk.slice(0, 6).map(t => clip(t, 90)).filter(Boolean) });
  const eng = [...posts].filter(p => p && (p.likes || p.comments)).sort((a, b) => (b.likes || 0) + 3 * (b.comments || 0) - ((a.likes || 0) + 3 * (a.comments || 0)));
  if (eng.length) branches.push({ label: "Engagement", emoji: "📈", nodes: eng.slice(0, 5).map((p, i) => `#${i + 1}: ${(p.likes || 0).toLocaleString("en-US")} likes, ${(p.comments || 0).toLocaleString("en-US")} comments${p.type ? ` (${p.type})` : ""}`) });
  const strat = String(analysis?.contentStrategy || "").split("\n").map((l: string) => clip(l, 90)).filter(Boolean).slice(0, 5);
  if (strat.length) branches.push({ label: "Strategy", emoji: "🧭", nodes: strat });
  return branches.length ? { center: "Content strategy", branches: branches.slice(0, 6) } : null;
}

/** AI map if valid, otherwise the built one, otherwise null. */
export function resolveIgMindmap(analysis: any, posts: any[] = []): IgMindMap | null {
  return normalizeMindmap(analysis?.mindmap) ?? fallbackIgMindmap(analysis, posts);
}
