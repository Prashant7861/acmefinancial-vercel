import { NextResponse } from "next/server";
import {
  deleteMailMessage,
  getMailAccountWithSecret,
  getMailMessage,
  updateMailMessage,
} from "@/lib/db";
import { getSecureSession } from "@/lib/auth-guard";
import { deleteRemoteImapMessage, syncRemoteSeenFlag } from "@/lib/mail";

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
  const msgId = parseId(id);
  if (!msgId) {
    return NextResponse.json({ error: "Invalid message ID." }, { status: 400 });
  }
  const message = await getMailMessage(session.user.id, msgId);
  if (!message) {
    return NextResponse.json({ error: "Message not found." }, { status: 404 });
  }
  return NextResponse.json(message);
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
  const msgId = parseId(id);
  if (!msgId) {
    return NextResponse.json({ error: "Invalid message ID." }, { status: 400 });
  }
  const existing = await getMailMessage(session.user.id, msgId);
  if (!existing) {
    return NextResponse.json({ error: "Message not found." }, { status: 404 });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
  }

  const nextRead =
    body.isRead !== undefined ? Boolean(body.isRead) : undefined;
  const updated = await updateMailMessage(session.user.id, msgId, {
    isRead: nextRead,
    isStarred: body.isStarred !== undefined ? Boolean(body.isStarred) : undefined,
    linkedInvoiceId:
      body.linkedInvoiceId !== undefined
        ? body.linkedInvoiceId
          ? String(body.linkedInvoiceId)
          : null
        : undefined,
  });

  if (nextRead !== undefined && nextRead !== existing.isRead && existing.uid > 0) {
    const account = await getMailAccountWithSecret(session.user.id, existing.accountId);
    if (account) {
      await syncRemoteSeenFlag(account, existing.uid, nextRead);
    }
  }

  return NextResponse.json(updated);
}

export async function DELETE(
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
  const msgId = parseId(id);
  if (!msgId) {
    return NextResponse.json({ error: "Invalid message ID." }, { status: 400 });
  }
  const existing = await getMailMessage(session.user.id, msgId);
  if (!existing) {
    return NextResponse.json({ error: "Message not found." }, { status: 404 });
  }
  const deleteRemote = new URL(request.url).searchParams.get("remote") === "true";
  if (deleteRemote && existing.uid > 0) {
    const account = await getMailAccountWithSecret(session.user.id, existing.accountId);
    if (account) {
      await deleteRemoteImapMessage(account, existing.uid);
    }
  }
  await deleteMailMessage(session.user.id, msgId);
  return NextResponse.json({ ok: true });
}

