import { NextResponse } from "next/server";
import {
  getDefaultMailAccountWithSecret,
  getInvoice,
  getMailAccountWithSecret,
} from "@/lib/db";
import { getSecureSession } from "@/lib/auth-guard";
import { sendMailViaAccount } from "@/lib/mail";

export const runtime = "nodejs";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function POST(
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
  const invoice = await getInvoice(session.user.id, id);
  if (!invoice) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  const body = await request.json().catch(() => ({}));
  const accountId = Number(body?.accountId);
  const account =
    Number.isInteger(accountId) && accountId > 0
      ? await getMailAccountWithSecret(session.user.id, accountId)
      : await getDefaultMailAccountWithSecret(session.user.id);

  const formattedAmount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(invoice.amount);

  const subject = `Invoice ${invoice.id} (${formattedAmount}) â€” ${invoice.service}`;
  const text = [
    `Hello ${invoice.client},`,
    "",
    `Please find your invoice details from ACME Finance:`,
    `Invoice ID: ${invoice.id}`,
    `Service: ${invoice.service}`,
    `Issue Date: ${invoice.date}`,
    `Due Date: ${invoice.due}`,
    `Amount: ${formattedAmount}`,
    `Status: ${invoice.status}`,
    "",
    typeof body?.note === "string" && body.note.trim() ? `Note: ${body.note.trim()}\n` : "",
    `Thank you for your business!`,
    session.user.name,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `<div style="font-family:sans-serif;max-width:540px;margin:0 auto;padding:24px;border:1px solid #e9ebe5;border-radius:10px;background:#fbfcf8;color:#1d211c;">
    <p style="font-size:11px;letter-spacing:1.4px;font-weight:700;color:#718d12;margin:0 0 8px;">ACME FINANCE Â· INVOICE</p>
    <h2 style="margin:0 0 14px;font-size:20px;">Invoice ${escapeHtml(invoice.id)}</h2>
    <p style="font-size:14px;color:#555c4c;line-height:1.6;">Hello ${escapeHtml(invoice.client)}, here are your invoice details:</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;background:#fff;border:1px solid #e9ebe5;border-radius:8px;">
      <tr><td style="padding:10px 12px;color:#777d73;font-size:12px;">Service</td><td style="padding:10px 12px;font-weight:600;text-align:right;">${escapeHtml(invoice.service)}</td></tr>
      <tr><td style="padding:10px 12px;color:#777d73;font-size:12px;border-top:1px solid #f0f1ec;">Issued</td><td style="padding:10px 12px;text-align:right;border-top:1px solid #f0f1ec;">${escapeHtml(invoice.date)}</td></tr>
      <tr><td style="padding:10px 12px;color:#777d73;font-size:12px;border-top:1px solid #f0f1ec;">Due date</td><td style="padding:10px 12px;text-align:right;border-top:1px solid #f0f1ec;">${escapeHtml(invoice.due)}</td></tr>
      <tr><td style="padding:10px 12px;color:#777d73;font-size:12px;border-top:1px solid #f0f1ec;">Status</td><td style="padding:10px 12px;text-align:right;border-top:1px solid #f0f1ec;">${escapeHtml(invoice.status)}</td></tr>
      <tr><td style="padding:12px;font-weight:700;border-top:1px solid #e9ebe5;">Total due</td><td style="padding:12px;font-weight:700;font-size:16px;text-align:right;border-top:1px solid #e9ebe5;color:#718d12;">${escapeHtml(formattedAmount)}</td></tr>
    </table>
    ${typeof body?.note === "string" && body.note.trim() ? `<p style="font-size:13px;color:#555c4c;">${escapeHtml(body.note.trim())}</p>` : ""}
    <p style="font-size:12px;color:#858a80;margin-top:18px;">Sent by ${escapeHtml(session.user.name)}</p>
  </div>`;

  try {
    const result = await sendMailViaAccount({
      ownerId: session.user.id,
      senderName: session.user.name,
      account,
      to: invoice.email,
      subject,
      text,
      html,
      linkedInvoiceId: invoice.id,
    });
    return NextResponse.json({
      ok: true,
      mode: result.mode,
      recipient: invoice.email,
      messageId: result.messageId,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not send invoice email.",
      },
      { status: 400 }
    );
  }
}

