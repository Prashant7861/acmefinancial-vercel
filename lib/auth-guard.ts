import { headers } from "next/headers";
import { auth } from "@/lib/auth";

export async function getSecureSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const user = session.user as typeof session.user & { twoFactorEnabled?: boolean };
  if (!user.twoFactorEnabled) return null;
  return { ...session, user };
}

