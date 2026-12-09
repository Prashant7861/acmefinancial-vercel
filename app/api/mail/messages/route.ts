import { NextResponse } from "next/server";
import { listMailMessages } from "@/lib/db";
import { getSecureSession } from "@/lib/auth-guard";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await getSecureSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in and set up an authenticator app to continue." },
      { status: 401 }
    );
  }
  const { searchParams } = new URL(request.url);
  const rawAccountId = searchParams.get("accountId");
  const accountId = rawAccountId ? Number(rawAccountId) : undefined;
  const folder = searchParams.get("folder") || "INBOX";
  const starredOnly = searchParams.get("starred") === "true";
  const q = searchParams.get("q") || "";

  const messages = await listMailMessages(session.user.id, {
    accountId: accountId && Number.isInteger(accountId) ? accountId : undefined,
    folder,
    starredOnly,
    q,
  });
  return NextResponse.json(messages);
}

