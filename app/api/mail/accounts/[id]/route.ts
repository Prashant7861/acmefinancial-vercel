import { NextResponse } from "next/server";
import { encryptSecret } from "@/lib/crypto";
import {
  deleteMailAccount,
  getMailAccountWithSecret,
  updateMailAccount,
  type MailProvider,
} from "@/lib/db";
import { getSecureSession } from "@/lib/auth-guard";

export const runtime = "nodejs";

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET(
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
  const accountId = parseId(id);
  if (!accountId) {
    return NextResponse.json({ error: "Invalid mail account ID." }, { status: 400 });
  }
  const account = await getMailAccountWithSecret(session.user.id, accountId);
  if (!account) {
    return NextResponse.json({ error: "Mail account not found." }, { status: 404 });
  }
  const { encryptedPassword: _secret, ...safe } = account;
  return NextResponse.json(safe);
}

export async function PATCH(
  request: Request,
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
  const accountId = parseId(id);
  if (!accountId) {
    return NextResponse.json({ error: "Invalid mail account ID." }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  if (body.email !== undefined && (typeof body.email !== "string" || !body.email.includes("@"))) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const provider: MailProvider | undefined =
    body.provider === "sandbox" || body.provider === "custom" ? body.provider : undefined;

  try {
    const updated = await updateMailAccount(session.user.id, accountId, {
      label: typeof body.label === "string" ? body.label : undefined,
      email: typeof body.email === "string" ? body.email : undefined,
      provider,
      imapHost: typeof body.imapHost === "string" ? body.imapHost : undefined,
      imapPort: body.imapPort !== undefined ? Number(body.imapPort) : undefined,
      imapSecure: body.imapSecure !== undefined ? Boolean(body.imapSecure) : undefined,
      smtpHost: typeof body.smtpHost === "string" ? body.smtpHost : undefined,
      smtpPort: body.smtpPort !== undefined ? Number(body.smtpPort) : undefined,
      smtpSecure: body.smtpSecure !== undefined ? Boolean(body.smtpSecure) : undefined,
      username: typeof body.username === "string" ? body.username : undefined,
      encryptedPassword:
        typeof body.password === "string" && body.password.length > 0
          ? encryptSecret(body.password)
          : undefined,
      isDefault: body.isDefault !== undefined ? Boolean(body.isDefault) : undefined,
    });
    if (!updated) {
      return NextResponse.json({ error: "Mail account not found." }, { status: 404 });
    }
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json(
      { error: "Another mailbox already uses that email address." },
      { status: 409 }
    );
  }
}

export async function DELETE(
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
  const accountId = parseId(id);
  if (!accountId) {
    return NextResponse.json({ error: "Invalid mail account ID." }, { status: 400 });
  }
  const deleted = await deleteMailAccount(session.user.id, accountId);
  if (!deleted) {
    return NextResponse.json({ error: "Mail account not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

