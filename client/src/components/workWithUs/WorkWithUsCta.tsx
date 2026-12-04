import { Link } from "wouter";

export type WwuSource = "audit_teaser" | "audit_report" | "onboarding" | "select_plan" | "dashboard" | "pricing" | "plan_settings" | "credits" | "low_credits" | "sidebar" | "direct";
export const WWU_TEXT = { title: "Want more help? Work with us", body: "Work directly with the Oravini team. We build and run your growth with you. Apply in two minutes and we will reach out." , button: "Work with us" };

/** One Work with us call to action, used on every level of the product. Leads to the application page with its source tracked. */
export default function WorkWithUsCta({ source, compact = false }: { source: WwuSource; compact?: boolean }) {
  const href = `/work-with-us?src=${source}`;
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
