import { NextResponse } from "next/server";
import {
  bulkDeleteInvoices,
  bulkUpdateInvoiceStatus,
  type InvoiceStatus,
} from "@/lib/db";
import { getSecureSession } from "@/lib/auth-guard";

export const runtime = "nodejs";

const VALID_STATUSES: InvoiceStatus[] = ["Paid", "Pending", "Overdue"];

export async function POST(request: Request) {
  const session = await getSecureSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in and set up an authenticator app to continue." },
      { status: 401 }
    );
  }
  const body = await request.json().catch(() => null);
  const ids = Array.isArray(body?.ids)
    ? body.ids.filter((item: unknown): item is string => typeof item === "string" && item.trim().length > 0)
    : [];

  if (ids.length === 0) {
    return NextResponse.json({ error: "Select at least one invoice." }, { status: 400 });
  }

  if (body?.action === "delete") {
    const deleted = await bulkDeleteInvoices(session.user.id, ids);
    return NextResponse.json({ ok: true, count: deleted });
  }

  if (body?.action === "status" && VALID_STATUSES.includes(body.status)) {
    const updated = await bulkUpdateInvoiceStatus(session.user.id, ids, body.status);
    return NextResponse.json({ ok: true, count: updated });
  }

  return NextResponse.json({ error: "Unsupported bulk action." }, { status: 400 });
}

