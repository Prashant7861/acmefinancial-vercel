import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

export async function requireMfaSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const user = session.user as typeof session.user & { twoFactorEnabled?: boolean };
  if (!user.twoFactorEnabled) redirect("/dashboard/security");
  return session;
}

