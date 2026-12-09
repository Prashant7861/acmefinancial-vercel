import DashboardOverview from "@/components/dashboard-overview";
import { getDashboardSummary } from "@/lib/db";
import { requireMfaSession } from "@/lib/require-mfa";

export default async function DashboardPage() {
  const session = await requireMfaSession();
  const summary = await getDashboardSummary(session.user.id, 6);
  const todayLabel = new Date()
    .toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    })
    .toUpperCase();

  return (
    <DashboardOverview
      userName={session.user.name}
      todayLabel={todayLabel}
      initialSummary={summary}
    />
  );
}

