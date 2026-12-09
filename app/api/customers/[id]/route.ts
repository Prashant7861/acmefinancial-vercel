import { NextResponse } from "next/server";
import {
  deleteCustomer,
  getCustomer,
  listInvoices,
  updateCustomer,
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
  const customerId = parseId(id);
  if (!customerId) {
    return NextResponse.json({ error: "Invalid customer ID." }, { status: 400 });
  }
  const customer = await getCustomer(session.user.id, customerId);
  if (!customer) {
    return NextResponse.json({ error: "Customer not found." }, { status: 404 });
  }
  const invoices = (await listInvoices(session.user.id)).filter(
    (inv) => inv.customerId === customerId
  );
  return NextResponse.json({ ...customer, recentInvoices: invoices });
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
  const customerId = parseId(id);
  if (!customerId) {
    return NextResponse.json({ error: "Invalid customer ID." }, { status: 400 });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }
  if (
    body.name !== undefined &&
    (typeof body.name !== "string" || !body.name.trim())
  ) {
    return NextResponse.json({ error: "Customer name is required." }, { status: 400 });
  }
  if (
    body.email !== undefined &&
    (typeof body.email !== "string" || !body.email.includes("@"))
  ) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  try {
    const updated = await updateCustomer(session.user.id, customerId, {
      name: typeof body.name === "string" ? body.name : undefined,
      email: typeof body.email === "string" ? body.email : undefined,
      company: typeof body.company === "string" ? body.company : undefined,
      phone: typeof body.phone === "string" ? body.phone : undefined,
      notes: typeof body.notes === "string" ? body.notes : undefined,
    });
    if (!updated) {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json(
      { error: "Another customer already uses that email address." },
      { status: 409 }
    );
  }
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
  const customerId = parseId(id);
  if (!customerId) {
    return NextResponse.json({ error: "Invalid customer ID." }, { status: 400 });
  }
  const cascade = new URL(request.url).searchParams.get("cascade") === "true";
  const result = await deleteCustomer(session.user.id, customerId, cascade);
  if (!result.deleted) {
    if (result.reason === "not_found") {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }
    return NextResponse.json(
      {
        error: `This customer has ${result.invoiceCount} invoice(s). Delete their invoices first or confirm deleting both.`,
        code: "HAS_INVOICES",
        invoiceCount: result.invoiceCount,
      },
      { status: 409 }
    );
  }
  return NextResponse.json({ ok: true });
}

