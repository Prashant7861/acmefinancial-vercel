import { NextResponse } from "next/server";
import { getMailAccountWithSecret } from "@/lib/db";
import { getSecureSession } from "@/lib/auth-guard";
import { syncMailAccountInbox } from "@/lib/mail";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSecureSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in and set up an authenticator app to continue." },
      { status: 401 }
    );
  }
  const { id } = await params;
  const accountId = Number(id);
  if (!Number.isInteger(accountId) || accountId <= 0) {
    return NextResponse.json({ error: "Invalid mail account ID." }, { status: 400 });
  }
  const account = await getMailAccountWithSecret(session.user.id, accountId);
  if (!account) {
    return NextResponse.json({ error: "Mail account not found." }, { status: 404 });
  }
  try {
    const result = await syncMailAccountInbox(session.user.id, account, 25);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "IMAP sync failed." },
      { status: 400 }
    );
  }
}

