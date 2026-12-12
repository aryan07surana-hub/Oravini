import AdminLayout from "@/components/layout/AdminLayout";
import { Link } from "wouter";
import { CalendarDays } from "lucide-react";
import LeadCalendar from "@/components/admin/LeadCalendar";

/** Daily CLIENT signups. The calendar is the shared, timezone-aware one; this page only adds the definitions. */
export default function AdminSignups() {
  return (
    <AdminLayout>
      <div className="p-4 sm:p-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-2"><CalendarDays className="w-7 h-7 text-[#2e78ef]" /> Signups</h1>
          <p className="text-sm text-zinc-400 mt-1">New client accounts by day. Pick a day to see who joined and when.</p>
        </div>
        <ul className="grid gap-2 md:grid-cols-2 text-xs text-zinc-400" data-testid="signup-definitions">
          <li className="rounded-lg border border-zinc-800 p-3"><strong className="text-zinc-200">Client signups only.</strong> Admin and other staff accounts are not counted here. For every account of any role, all-time, open <Link href="/admin/users" className="text-[#2e78ef] underline">Users</Link>.</li>
          <li className="rounded-lg border border-zinc-800 p-3"><strong className="text-zinc-200">Onboarding follows the signup day.</strong> "Completed onboarding" counts people who signed up in the period and have finished the survey, whenever they finished it. It is not a count of surveys finished that day.</li>
        </ul>
        <LeadCalendar />
      </div>
    </AdminLayout>
  );
}
