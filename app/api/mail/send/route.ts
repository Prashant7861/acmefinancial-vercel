import { NextResponse } from "next/server";
import {
  getDefaultMailAccountWithSecret,
  getMailAccountWithSecret,
} from "@/lib/db";
import { getSecureSession } from "@/lib/auth-guard";
import { sendMailViaAccount } from "@/lib/mail";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const session = await getSecureSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in and set up an authenticator app to continue." },
      { status: 401 }
    );
  }
  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body.to !== "string" ||
    !body.to.includes("@") ||
    typeof body.subject !== "string" ||
    !body.subject.trim() ||
    typeof body.text !== "string" ||
    !body.text.trim()
  ) {
    return NextResponse.json(
      { error: "Enter a recipient email, subject, and message body." },
      { status: 400 }
    );
  }

  const accountId = Number(body.accountId);
  const account =
    Number.isInteger(accountId) && accountId > 0
      ? await getMailAccountWithSecret(session.user.id, accountId)
      : await getDefaultMailAccountWithSecret(session.user.id);

  if (Number.isInteger(accountId) && accountId > 0 && !account) {
    return NextResponse.json({ error: "Selected mailbox account not found." }, { status: 404 });
  }

  try {
    const result = await sendMailViaAccount({
      ownerId: session.user.id,
      senderName: session.user.name,
      account,
      to: body.to.trim(),
      subject: body.subject.trim(),
      text: body.text.trim(),
      linkedInvoiceId:
        typeof body.linkedInvoiceId === "string" && body.linkedInvoiceId.trim()
          ? body.linkedInvoiceId.trim()
          : null,
    });
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Could not send email.",
      },
      { status: 400 }
    );
  }
}

