// Pure Project Tracker logic (risk rules and project roll-up). Kept separate so it can be unit tested.
export type StageId = "plan" | "doing" | "review" | "done";
export type Task = { id: string; title: string; project: string; assignee: string; due: string; stage: StageId; created: number; progress?: number; atRisk?: boolean };

// Progress: explicit 0-100 value when set, otherwise a default from the stage.
export const STAGE_PROGRESS: Record<StageId, number> = { plan: 0, doing: 40, review: 75, done: 100 };
export const taskProgress = (t: Task) => (t.stage === "done" ? 100 : Math.max(0, Math.min(100, t.progress ?? STAGE_PROGRESS[t.stage])));
const dayDiff = (due: string) => Math.round((new Date(due + "T00:00:00").getTime() - new Date(new Date().toDateString()).getTime()) / 86400000);
// Why a task is at risk (empty = not at risk). Manual flag, overdue, or due within 2 days with under 50% progress.
export function riskReasons(t: Task): string[] {
  if (t.stage === "done") return [];
  const r: string[] = [];
  if (t.atRisk) r.push("Flagged at risk");
  if (t.due) {
    const d = dayDiff(t.due);
    if (d < 0) r.push("Overdue");
    else if (d <= 2 && taskProgress(t) < 50) r.push("Due soon, low progress");
  }
  return r;
}
export type ProjectHealth = "complete" | "off" | "risk" | "ok";
export type ProjectSummary = { name: string; total: number; done: number; progress: number; atRisk: number; overdue: number; nextDue: string; health: ProjectHealth; reason: string };
// Roll tasks up into one summary per project. Off track = something is overdue, or progress lags the
// schedule (time elapsed from first task created to last due date) by more than 25 points.
export function summarizeProjects(tasks: Task[]): ProjectSummary[] {
  const by = new Map<string, Task[]>();
  tasks.forEach(t => by.set(t.project, [...(by.get(t.project) || []), t]));
  const now = Date.now();
  return [...by.entries()].map(([name, ts]) => {
    const done = ts.filter(t => t.stage === "done").length;
    const progress = Math.round(ts.reduce((a, t) => a + taskProgress(t), 0) / ts.length);
    const open = ts.filter(t => t.stage !== "done");
    const overdue = open.filter(t => t.due && dayDiff(t.due) < 0).length;
    const atRisk = open.filter(t => riskReasons(t).length > 0).length;
    const dues = open.filter(t => t.due).map(t => t.due).sort();
    const allDues = ts.filter(t => t.due).map(t => new Date(t.due + "T00:00:00").getTime());
    let lag = false;
    if (allDues.length) {
      const start = Math.min(...ts.map(t => (t.created > 1e12 ? t.created : now)));
      const end = Math.max(...allDues);
      if (end > start && now > start) {
        const expected = Math.min(100, Math.round(((now - start) / (end - start)) * 100));
        lag = progress < expected - 25;
      }
    }
    let health: ProjectHealth = "ok"; let reason = "On track";
    if (done === ts.length) { health = "complete"; reason = "All tasks done"; }
    else if (overdue > 0) { health = "off"; reason = `${overdue} overdue task${overdue > 1 ? "s" : ""}`; }
    else if (lag) { health = "off"; reason = "Behind schedule"; }
    else if (atRisk > 0) { health = "risk"; reason = `${atRisk} task${atRisk > 1 ? "s" : ""} at risk`; }
    return { name, total: ts.length, done, progress, atRisk, overdue, nextDue: dues[0] || "", health, reason };
  }).sort((a, b) => ({ off: 0, risk: 1, ok: 2, complete: 3 }[a.health] - { off: 0, risk: 1, ok: 2, complete: 3 }[b.health]) || a.name.localeCompare(b.name));
}
