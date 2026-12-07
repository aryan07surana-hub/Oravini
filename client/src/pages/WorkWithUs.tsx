import { useCalmLight } from "@/hooks/use-calm-light";
import { Link } from "wouter";
import { OraviniMark } from "@/components/OraviniLogo";
import WorkWithUsForm from "@/components/workWithUs/WorkWithUsForm";

export default function WorkWithUs() {
  useCalmLight();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="max-w-3xl mx-auto px-5 py-5 flex items-center justify-between">
        <Link href="/"><span className="flex items-center gap-2 cursor-pointer font-bold"><OraviniMark size={26} />Oravini</span></Link>
        <Link href="/login"><span className="text-sm text-muted-foreground cursor-pointer">Log in</span></Link>
      </header>
      <main className="max-w-3xl mx-auto px-5 pb-16"><WorkWithUsForm /></main>
    </div>
  );
}
