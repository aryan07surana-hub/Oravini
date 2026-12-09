import { normalizeWhyItWorked } from "../../../shared/whyItWorked";

const ROWS: Array<[keyof ReturnType<typeof rows>, string]> = [["hook", "Hook"], ["angle", "Angle"], ["proof", "Proof"], ["cta", "CTA"]];
function rows(d: any) { return d as { hook: string; angle: string; proof: string; cta: string; whyItWorked: string }; }

/** Hook / Angle / Proof / CTA + why-it-worked. Renders nothing for old reports without the data. */
export default function WhyItWorkedCard({ data, color }: { data: any; color: string }) {
  const d = normalizeWhyItWorked(data);
  if (!d) return null;
  return (
    <div data-testid="why-it-worked-card" style={{ marginBottom: 10, padding: "10px 12px", background: `${color}08`, border: `1px solid ${color}18`, borderRadius: 8 }}>
      <p style={{ fontSize: 10.5, fontWeight: 800, color, textTransform: "uppercase", letterSpacing: "0.07em", margin: "0 0 8px" }}>Why it worked</p>
      {ROWS.map(([k, label]) => d[k] ? (
        <div key={k} style={{ display: "flex", gap: 10, marginBottom: 6 }}>
          <span style={{ width: 44, flexShrink: 0, fontSize: 10.5, fontWeight: 700, color: "rgba(255,255,255,0.4)", textTransform: "uppercase", letterSpacing: "0.06em", paddingTop: 2 }}>{label}</span>
          <span style={{ fontSize: 12.5, color: "rgba(255,255,255,0.65)", lineHeight: 1.6 }}>{d[k]}</span>
        </div>
      ) : null)}
      {d.whyItWorked && (
        <p style={{ fontSize: 12.5, color: "rgba(255,255,255,0.65)", lineHeight: 1.65, margin: "8px 0 0", paddingTop: 8, borderTop: `1px solid ${color}18` }}>{d.whyItWorked}</p>
      )}
    </div>
  );
}
