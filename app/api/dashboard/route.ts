import { NextResponse } from "next/server";
import { getDashboardSummary } from "@/lib/db";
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
  const monthsParam = Number(new URL(request.url).searchParams.get("months") || 6);
  const months = monthsParam === 12 ? 12 : 6;
  return NextResponse.json(await getDashboardSummary(session.user.id, months));
}

