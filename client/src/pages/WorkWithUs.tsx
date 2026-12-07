import { useCalmLight } from "@/hooks/use-calm-light";
import { Link } from "wouter";
import { OraviniMark } from "@/components/OraviniLogo";
import WorkWithUsForm from "@/components/workWithUs/WorkWithUsForm";
import { WwuFaq, WwuProof, WwuRevenue, WwuTemplates } from "@/components/workWithUs/WwuSections";

/** /work-with-us/apply: the short application, with the proof, graph, templates and FAQ around it. */
export default function WorkWithUs() {
  useCalmLight();
  return (
    <div style={{ background: "#fff", color: "#101828", minHeight: "100vh", fontFamily: "Inter, system-ui, sans-serif" }}>
      <header style={{ maxWidth: 1100, margin: "0 auto", padding: "18px 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Link href="/"><span style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", fontWeight: 800 }}><OraviniMark size={26} />Oravini</span></Link>
        <Link href="/login"><span style={{ fontSize: 14, color: "#5b6575", cursor: "pointer" }}>Log in</span></Link>
      </header>
      <section style={{ textAlign: "center", padding: "46px 20px 30px", background: "radial-gradient(70% 90% at 50% 0,rgba(37,99,217,.12),transparent 70%)" }}>
        <span style={{ display: "inline-block", fontSize: 11, letterSpacing: ".12em", textTransform: "uppercase", fontWeight: 800, color: "#2563d9", background: "#eaf1ff", borderRadius: 99, padding: "6px 13px" }}>Tier 5 · Work with us</span>
        <h1 style={{ fontSize: "clamp(32px,6vw,58px)", fontWeight: 900, letterSpacing: "-.035em", lineHeight: 1.05, margin: "16px auto 12px", maxWidth: 780 }}>Get the Oravini team working on <span style={{ background: "linear-gradient(135deg,#0a1646,#17369b 55%,#2563d9)", WebkitBackgroundClip: "text", backgroundClip: "text", WebkitTextFillColor: "transparent" }}>your growth</span></h1>
        <p style={{ fontSize: 17, lineHeight: 1.6, color: "#5b6575", maxWidth: 620, margin: "0 auto 24px" }}>Done with you, not just software. Tell us where you are and where you want to go. We review every application and only take on people we can help.</p>
        <a href="#apply" style={{ display: "inline-block", background: "linear-gradient(135deg,#0a1646,#17369b 55%,#2563d9)", color: "#fff", fontWeight: 800, borderRadius: 14, padding: "15px 28px", textDecoration: "none", boxShadow: "0 16px 34px -14px rgba(23,54,155,.8)" }}>Apply now</a>
      </section>
      <WwuProof /><WwuRevenue /><WwuTemplates /><WwuFaq />
      <section id="apply" style={{ padding: "56px 20px 90px", background: "linear-gradient(180deg,#fff,rgba(37,99,217,.06))" }}>
        <div style={{ maxWidth: 720, margin: "0 auto", background: "#fff", borderRadius: 26, padding: "clamp(20px,4vw,38px)", border: "1px solid rgba(23,54,155,.14)", boxShadow: "0 30px 70px -30px rgba(23,54,155,.4)" }}>
          <WorkWithUsForm />
        </div>
      </section>
    </div>
  );
}
