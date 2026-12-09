import { NextResponse } from "next/server";
import {
  createCustomer,
  ensureDemoDataForUser,
  listCustomers,
} from "@/lib/db";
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
  await ensureDemoDataForUser(session.user.id);
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim().toLowerCase() ?? "";
  const customers = await listCustomers(session.user.id);
  const filtered = q
    ? customers.filter((c) =>
        `${c.name} ${c.company} ${c.email} ${c.phone}`.toLowerCase().includes(q)
      )
    : customers;
  return NextResponse.json(filtered);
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
  if (
    !body ||
    typeof body.name !== "string" ||
    !body.name.trim() ||
    typeof body.email !== "string" ||
    !body.email.includes("@")
  ) {
    return NextResponse.json(
      { error: "Enter a name and a valid email address." },
      { status: 400 }
    );
  }
  try {
    const created = await createCustomer(session.user.id, {
      name: body.name,
      email: body.email,
      company: typeof body.company === "string" ? body.company : "",
      phone: typeof body.phone === "string" ? body.phone : "",
      notes: typeof body.notes === "string" ? body.notes : "",
    });
    return NextResponse.json(created, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "A customer with that email already exists." },
      { status: 409 }
    );
  }
}

