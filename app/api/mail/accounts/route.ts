import { NextResponse } from "next/server";
import { encryptSecret } from "@/lib/crypto";
import {
  createMailAccount,
  listMailAccounts,
  seedSandboxInboxForAccount,
  type MailProvider,
} from "@/lib/db";
import { getSecureSession } from "@/lib/auth-guard";
import { ensureEnvMailAccountForUser } from "@/lib/mail";

export const runtime = "nodejs";

export async function GET() {
  const session = await getSecureSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in and set up an authenticator app to continue." },
      { status: 401 }
    );
  }
  await ensureEnvMailAccountForUser(session.user.id);
  return NextResponse.json(await listMailAccounts(session.user.id));
}

export async function POST(request: Request) {
  const session = await getSecureSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in and set up an authenticator app to continue." },
      { status: 401 }
    );
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const label = typeof body.label === "string" ? body.label.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const provider: MailProvider = body.provider === "sandbox" ? "sandbox" : "custom";

  if (!label || !email.includes("@")) {
    return NextResponse.json(
      { error: "Enter a mailbox label and a valid email address." },
      { status: 400 }
    );
  }

  const imapHost = typeof body.imapHost === "string" ? body.imapHost.trim() : "";
  const smtpHost = typeof body.smtpHost === "string" ? body.smtpHost.trim() : "";
  const imapPort = Number(body.imapPort || 993);
  const smtpPort = Number(body.smtpPort || 587);
  const username =
    typeof body.username === "string" && body.username.trim()
      ? body.username.trim()
      : email;
  const password = typeof body.password === "string" ? body.password : "";

  if (provider === "custom") {
    if (!imapHost || !smtpHost || !password) {
      return NextResponse.json(
        {
          error:
            "Custom IMAP/SMTP accounts require IMAP host, SMTP host, and an account or app password.",
        },
        { status: 400 }
      );
    }
    if (
      !Number.isInteger(imapPort) ||
      imapPort < 1 ||
      imapPort > 65535 ||
      !Number.isInteger(smtpPort) ||
      smtpPort < 1 ||
      smtpPort > 65535
    ) {
      return NextResponse.json(
        { error: "Enter valid IMAP and SMTP port numbers (1â€“65535)." },
        { status: 400 }
      );
    }
  }

  try {
    const account = await createMailAccount(session.user.id, {
      label,
      email,
      provider,
      imapHost: provider === "sandbox" ? "sandbox.local" : imapHost,
      imapPort: provider === "sandbox" ? 993 : imapPort,
      imapSecure: provider === "sandbox" ? true : body.imapSecure !== false,
      smtpHost: provider === "sandbox" ? "sandbox.local" : smtpHost,
      smtpPort: provider === "sandbox" ? 587 : smtpPort,
      smtpSecure: provider === "sandbox" ? false : Boolean(body.smtpSecure),
      username,
      encryptedPassword: password ? encryptSecret(password) : "",
      isDefault: Boolean(body.isDefault),
    });

    if (provider === "sandbox") {
      await seedSandboxInboxForAccount(session.user.id, account.id, account.email);
    }

    return NextResponse.json(account, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "A mailbox with that email address already exists." },
      { status: 409 }
    );
  }
}

