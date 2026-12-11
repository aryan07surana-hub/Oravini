import type { ReactNode } from "react";

/** The blue lead panel shared by the Competitor Study and Post Next surfaces (existing primary color). */
export default function LeadPanel({ icon, title, subtitle, children }: { icon: ReactNode; title: string; subtitle: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-primary text-primary-foreground p-5 lg:p-6 flex flex-wrap items-center gap-4" style={{ color: "#fff" }} data-testid="lead-panel">
      <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: "rgba(255,255,255,0.2)", color: "#fff" }}>{icon}</div>
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="text-lg font-bold leading-tight">{title}</h2>
        <p className="text-xs mt-0.5" style={{ color: "rgba(255,255,255,0.85)" }}>{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

export function OnBlueTabs<T extends string>({ value, onChange, options, testPrefix }: { value: T; onChange: (v: T) => void; options: Array<{ id: T; label: string }>; testPrefix: string }) {
  // Inline colors: the app's light theme rewrites translucent bg-white utilities.
  return (
    <div className="inline-flex rounded-lg p-0.5" role="tablist" style={{ background: "rgba(255,255,255,0.2)" }}>
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={value === o.id} data-testid={`${testPrefix}-${o.id}`} onClick={() => onChange(o.id)}
          className="px-3 py-1 text-xs font-semibold rounded-md transition-colors"
          style={value === o.id ? { background: "#fff", color: "hsl(var(--primary))" } : { color: "#fff" }}>{o.label}</button>
      ))}
    </div>
  );
}
