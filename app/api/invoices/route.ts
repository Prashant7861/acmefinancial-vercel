import { NextResponse } from "next/server";
import {
  ensureDemoDataForUser,
  formatShortDate,
  listInvoices,
  nextInvoiceId,
  saveInvoice,
  type InvoiceStatus,
} from "@/lib/db";
import { getSecureSession } from "@/lib/auth-guard";

export const runtime = "nodejs";

const VALID_STATUSES: InvoiceStatus[] = ["Paid", "Pending", "Overdue"];

export async function GET(request: Request) {
  const session = await getSecureSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in and set up an authenticator app to continue." },
      { status: 401 }
    );
  }
  await ensureDemoDataForUser(session.user.id);
  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get("status") || "";
  const q = searchParams.get("q")?.trim().toLowerCase() ?? "";

  let rows = await listInvoices(session.user.id);
  if (statusFilter && VALID_STATUSES.includes(statusFilter as InvoiceStatus)) {
    rows = rows.filter((r) => r.status === statusFilter);
  }
  if (q) {
    rows = rows.filter((r) =>
      `${r.id} ${r.client} ${r.email} ${r.company} ${r.service}`
        .toLowerCase()
        .includes(q)
    );
  }
  return NextResponse.json(rows);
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
  const amount = Number(body?.amount);
  const valid =
    body &&
    typeof body.client === "string" &&
    body.client.trim() &&
    typeof body.email === "string" &&
    body.email.includes("@") &&
    typeof body.service === "string" &&
    body.service.trim() &&
    Number.isFinite(amount) &&
    amount > 0;

  if (!valid) {
    return NextResponse.json(
      { error: "Enter a client, email, service, and amount above zero." },
      { status: 400 }
    );
  }

  const requestedStatus = body.status as InvoiceStatus | undefined;
  const status: InvoiceStatus =
    requestedStatus && VALID_STATUSES.includes(requestedStatus)
      ? requestedStatus
      : "Pending";

  const today = new Date();
  const inFourteenDays = new Date(today.getTime() + 14 * 86_400_000);

  const saved = await saveInvoice({
    ownerId: session.user.id,
    id: await nextInvoiceId(session.user.id),
    client: body.client,
    email: body.email,
    company: typeof body.company === "string" ? body.company : "",
    service: body.service,
    date:
      typeof body.date === "string" && body.date.trim()
        ? body.date
        : formatShortDate(today),
    due:
      typeof body.due === "string" && body.due.trim()
        ? body.due
        : formatShortDate(inFourteenDays),
    amount,
    status,
  });

  return NextResponse.json(saved, { status: 201 });
}

