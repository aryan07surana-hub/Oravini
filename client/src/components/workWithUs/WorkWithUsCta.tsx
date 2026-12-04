import { Link } from "wouter";

export type WwuSource = "audit_teaser" | "audit_report" | "onboarding" | "select_plan" | "dashboard" | "pricing" | "plan_settings" | "credits" | "low_credits" | "sidebar" | "direct";
export const WWU_TEXT = { title: "Want more help? Work with us", body: "Work directly with the Oravini team. We build and run your growth with you. Apply in two minutes and we will reach out." , button: "Work with us" };

/** One Work with us call to action, used on every level of the product. Leads to the application page with its source tracked. */
export const WWU_POINTS = [
  "Work directly with the Oravini team",
  "A plan built around your goal, then we build it with you",
  "Scope and price are agreed with you before anything starts",
];

export default function WorkWithUsCta({ source, compact = false, full = false }: { source: WwuSource; compact?: boolean; full?: boolean }) {
  const href = `/work-with-us?src=${source}`;
  if (full) {
    return (
      <div className="rounded-2xl border p-6 flex flex-col md:flex-row md:items-center gap-5" style={{ borderColor: "rgba(46,120,239,0.35)", background: "linear-gradient(135deg, rgba(46,120,239,0.10), rgba(46,120,239,0.03))" }} data-testid={`wwu-full-${source}`}>
        <div className="flex-1 space-y-2">
          <div className="text-[11px] font-bold tracking-widest uppercase" style={{ color: "#2e78ef" }}>Work with us</div>
          <div className="font-bold text-lg">{WWU_TEXT.title}</div>
          <p className="text-sm text-muted-foreground">{WWU_TEXT.body}</p>
          <ul className="text-sm space-y-1 pt-1">
            {WWU_POINTS.map(t => <li key={t} className="flex gap-2"><span style={{ color: "#2e78ef" }}>&#10003;</span><span>{t}</span></li>)}
          </ul>
        </div>
        <Link href={href}>
          <span className="inline-block rounded-lg font-semibold text-sm px-6 py-3 cursor-pointer text-center whitespace-nowrap" style={{ background: "#2e78ef", color: "#ffffff" }} data-testid={`wwu-link-${source}`}>{WWU_TEXT.button}</span>
        </Link>
      </div>
    );
  }
  if (compact) {
    return (
      <p className="text-sm" data-testid={`wwu-cta-${source}`}>
        <span className="text-muted-foreground">Want more help? </span>
        <Link href={href}><span className="font-semibold text-primary underline cursor-pointer" data-testid={`wwu-link-${source}`}>Work with us</span></Link>
      </p>
    );
  }
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-5 flex flex-col sm:flex-row sm:items-center gap-4" data-testid={`wwu-cta-${source}`}>
      <div className="flex-1">
        <div className="font-bold text-base">{WWU_TEXT.title}</div>
        <p className="text-sm text-muted-foreground mt-1">{WWU_TEXT.body}</p>
      </div>
      <Link href={href}>
        <span className="inline-block rounded-lg font-semibold text-sm px-5 py-3 cursor-pointer text-center" style={{ background: "#2e78ef", color: "#ffffff" }} data-testid={`wwu-link-${source}`}>{WWU_TEXT.button}</span>
      </Link>
    </div>
  );
}
