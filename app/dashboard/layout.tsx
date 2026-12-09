import DashboardShell from "@/components/dashboard-shell";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

export default async function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const user = session.user as typeof session.user & { twoFactorEnabled?: boolean };
  return <DashboardShell user={{ name: user.name, email: user.email, twoFactorEnabled: Boolean(user.twoFactorEnabled) }}>{children}</DashboardShell>;
}

