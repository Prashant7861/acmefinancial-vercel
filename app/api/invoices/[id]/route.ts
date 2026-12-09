import { NextResponse } from "next/server";
import {
  deleteInvoice,
  getInvoice,
  saveInvoice,
  type InvoiceStatus,
} from "@/lib/db";
import { getSecureSession } from "@/lib/auth-guard";

export const runtime = "nodejs";

const VALID_STATUSES: InvoiceStatus[] = ["Paid", "Pending", "Overdue"];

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
  const invoice = await getInvoice(session.user.id, id);
  if (!invoice) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }
  return NextResponse.json(invoice);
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
  const body = await request.json().catch(() => null);
  const existing = await getInvoice(session.user.id, id);
  if (!existing) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid invoice payload." }, { status: 400 });
  }

  const client = String(body.client ?? existing.client);
  const email = String(body.email ?? existing.email);
  const company = String(body.company ?? existing.company ?? "");
  const service = String(body.service ?? existing.service);
  const date = String(body.date ?? existing.date);
  const due = String(body.due ?? existing.due);
  const amount = Number(body.amount ?? existing.amount);
  const status = (body.status ?? existing.status) as InvoiceStatus;

  if (
    !client.trim() ||
    !email.includes("@") ||
    !service.trim() ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !VALID_STATUSES.includes(status)
  ) {
    return NextResponse.json({ error: "Invoice details are invalid." }, { status: 400 });
  }

  const saved = await saveInvoice({
    ownerId: session.user.id,
    id,
    client,
    email,
    company,
    service,
    date,
    due,
    amount,
    status,
  });
  return NextResponse.json(saved);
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
  const deleted = await deleteInvoice(session.user.id, id);
  if (!deleted) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}

