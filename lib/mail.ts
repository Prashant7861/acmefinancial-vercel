import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import {
  createMailAccount,
  insertOutboundMailMessage,
  listMailAccounts,
  seedSandboxInboxForAccount,
  updateMailAccount,
  updateMailAccountSyncState,
  upsertInboundMailMessage,
  type MailAccountWithSecret,
} from "@/lib/db";

const ENV_MAILBOX_LABEL = "Primary Mailbox (.env)";

function normalizeProviderPassword(host: string, rawPassword: string): string {
  const trimmed = rawPassword.trim();
  if (
    host.toLowerCase().endsWith(".gmail.com") &&
    /^[a-zA-Z0-9]{4}(?:\s+[a-zA-Z0-9]{4}){3}$/.test(trimmed)
  ) {
    return trimmed.replace(/\s+/g, "");
  }
  return rawPassword;
}

function getEnvSmtpTransport() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: normalizeProviderPassword(process.env.SMTP_HOST, process.env.SMTP_PASS),
    },
  });
}

function buildImapClient(account: MailAccountWithSecret) {
  const rawPass = account.encryptedPassword ? decryptSecret(account.encryptedPassword) : "";
  const pass = normalizeProviderPassword(account.imapHost, rawPass);
  return new ImapFlow({
    host: account.imapHost,
    port: account.imapPort,
    secure: account.imapSecure,
    auth: {
      user: account.username || account.email,
      pass,
    },
    logger: false,
    connectionTimeout: 12000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
}

function buildSmtpTransport(account: MailAccountWithSecret) {
  const rawPass = account.encryptedPassword ? decryptSecret(account.encryptedPassword) : "";
  const pass = normalizeProviderPassword(account.smtpHost, rawPass);
  return nodemailer.createTransport({
    host: account.smtpHost,
    port: account.smtpPort,
    secure: account.smtpSecure,
    auth: {
      user: account.username || account.email,
      pass,
    },
    connectionTimeout: 12000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
}

/** Auto-provision or refresh the user's .env IMAP/SMTP mailbox if configured. */
export async function ensureEnvMailAccountForUser(ownerId: string): Promise<void> {
  const imapHost = process.env.IMAP_HOST?.trim() || "";
  const smtpHost = process.env.SMTP_HOST?.trim() || "";
  const user = (process.env.IMAP_USER || process.env.SMTP_USER || "").trim();
  const pass = process.env.IMAP_PASS || process.env.SMTP_PASS || "";
  const email = (process.env.SMTP_FROM || user).trim();

  if ((!imapHost && !smtpHost) || !user || !pass || !email.includes("@")) {
    return;
  }

  const imapPort = Number(process.env.IMAP_PORT || 993);
  const imapSecure = process.env.IMAP_SECURE !== "false";
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpSecure = process.env.SMTP_SECURE === "true";

  const existing = await listMailAccounts(ownerId);
  const byLabel = existing.find((a) => a.label === ENV_MAILBOX_LABEL);
  const byEmail = existing.find((a) => a.email.toLowerCase() === email.toLowerCase());

  if (byLabel) {
    await updateMailAccount(ownerId, byLabel.id, {
      email,
      provider: "custom",
      imapHost,
      imapPort,
      imapSecure,
      smtpHost,
      smtpPort,
      smtpSecure,
      username: user,
      encryptedPassword: encryptSecret(pass),
    });
    return;
  }

  if (!byEmail) {
    await createMailAccount(ownerId, {
      label: ENV_MAILBOX_LABEL,
      email,
      provider: "custom",
      imapHost,
      imapPort,
      imapSecure,
      smtpHost,
      smtpPort,
      smtpSecure,
      username: user,
      encryptedPassword: encryptSecret(pass),
      isDefault: existing.length === 0,
    });
  }
}

export function isEnvSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      (process.env.SMTP_FROM || process.env.SMTP_USER)
  );
}

/** Test both IMAP and SMTP connectivity for a configured mailbox account. */
export async function testMailAccountConnection(account: MailAccountWithSecret): Promise<{
  imap: { ok: boolean; detail: string };
  smtp: { ok: boolean; detail: string };
}> {
  if (account.provider === "sandbox") {
    return {
      imap: { ok: true, detail: "Local sandbox inbox ready." },
      smtp: { ok: true, detail: "Local sandbox outbox ready." },
    };
  }

  let imapResult = { ok: false, detail: "IMAP host not configured." };
  let smtpResult = { ok: false, detail: "SMTP host not configured." };

  if (account.imapHost) {
    const client = buildImapClient(account);
    try {
      await client.connect();
      const lock = await client.getMailboxLock("INBOX");
      try {
        const exists = client.mailbox && typeof client.mailbox === "object" ? client.mailbox.exists : 0;
        imapResult = { ok: true, detail: `Connected to INBOX (${exists} messages).` };
      } finally {
        lock.release();
      }
      await client.logout();
    } catch (error) {
      imapResult = {
        ok: false,
        detail: error instanceof Error ? error.message : "IMAP connection failed.",
      };
      try {
        client.close();
      } catch {
        // Ignore close error after failure.
      }
    }
  }

  if (account.smtpHost) {
    const transporter = buildSmtpTransport(account);
    try {
      await transporter.verify();
      smtpResult = { ok: true, detail: "SMTP authentication verified." };
    } catch (error) {
      smtpResult = {
        ok: false,
        detail: error instanceof Error ? error.message : "SMTP connection failed.",
      };
    } finally {
      transporter.close();
    }
  }

  return { imap: imapResult, smtp: smtpResult };
}

/** Fetch the latest messages from IMAP INBOX into SQLite for fast reading & CRUD. */
export async function syncMailAccountInbox(
  ownerId: string,
  account: MailAccountWithSecret,
  limit = 25
): Promise<{ syncedCount: number; totalInMailbox: number }> {
  const nowIso = new Date().toISOString();

  if (account.provider === "sandbox") {
    await seedSandboxInboxForAccount(ownerId, account.id, account.email);
    await updateMailAccountSyncState(ownerId, account.id, { lastSyncedAt: nowIso, lastError: null });
    return { syncedCount: 3, totalInMailbox: 3 };
  }

  const client = buildImapClient(account);
  let syncedCount = 0;
  let totalInMailbox = 0;

  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      totalInMailbox =
        client.mailbox && typeof client.mailbox === "object" ? client.mailbox.exists ?? 0 : 0;
      if (totalInMailbox > 0) {
        const startSeq = Math.max(1, totalInMailbox - limit + 1);
        const range = `${startSeq}:${totalInMailbox}`;
        for await (const msg of client.fetch(range, {
          uid: true,
          flags: true,
          envelope: true,
          source: true,
        })) {
          if (!msg.source) continue;
          const parsed = await simpleParser(msg.source);
          const fromEntry = parsed.from?.value?.[0];
          const toEntry = Array.isArray(parsed.to)
            ? parsed.to[0]?.value?.[0]
            : parsed.to?.value?.[0];
          const textBody = parsed.text?.trim() || "";
          const htmlBody = typeof parsed.html === "string" ? parsed.html : "";
          const fallbackSnippetSource = textBody || htmlBody.replace(/<[^>]+>/g, " ");
          const snippet = fallbackSnippetSource.replace(/\s+/g, " ").trim().slice(0, 140);
          const rawDate = parsed.date || msg.envelope?.date;
          const parsedDate = rawDate ? new Date(rawDate) : new Date();
          const receivedAt = Number.isNaN(parsedDate.getTime())
            ? new Date().toISOString()
            : parsedDate.toISOString();
          const isRead = msg.flags ? msg.flags.has("\\Seen") : false;

          await upsertInboundMailMessage(ownerId, account.id, {
            folder: "INBOX",
            uid: msg.uid,
            messageId: parsed.messageId || msg.envelope?.messageId || "",
            fromName: fromEntry?.name || fromEntry?.address || "Unknown sender",
            fromEmail: fromEntry?.address || "",
            toEmail: toEntry?.address || account.email,
            subject: parsed.subject || msg.envelope?.subject || "(No subject)",
            snippet,
            bodyText: textBody,
            bodyHtml: htmlBody,
            receivedAt,
            isRead,
          });
          syncedCount += 1;
        }
      }
    } finally {
      lock.release();
    }
    await client.logout();
    await updateMailAccountSyncState(ownerId, account.id, { lastSyncedAt: nowIso, lastError: null });
    return { syncedCount, totalInMailbox };
  } catch (error) {
    const message = error instanceof Error ? error.message : "IMAP sync failed.";
    await updateMailAccountSyncState(ownerId, account.id, { lastError: message });
    try {
      client.close();
    } catch {
      // Ignore close error.
    }
    throw new Error(message);
  }
}

export async function syncRemoteSeenFlag(
  account: MailAccountWithSecret,
  uid: number,
  isRead: boolean
): Promise<void> {
  if (account.provider === "sandbox" || uid <= 0 || !account.imapHost) return;
  const client = buildImapClient(account);
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      if (isRead) {
        await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
      } else {
        await client.messageFlagsRemove(String(uid), ["\\Seen"], { uid: true });
      }
    } finally {
      lock.release();
    }
    await client.logout();
  } catch {
    try {
      client.close();
    } catch {
      // Ignore close error.
    }
  }
}

export async function deleteRemoteImapMessage(
  account: MailAccountWithSecret,
  uid: number
): Promise<void> {
  if (account.provider === "sandbox" || uid <= 0 || !account.imapHost) return;
  const client = buildImapClient(account);
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      await client.messageDelete(String(uid), { uid: true });
    } finally {
      lock.release();
    }
    await client.logout();
  } catch {
    try {
      client.close();
    } catch {
      // Ignore close error.
    }
  }
}

/** Send an email through either a user's mailbox account (SMTP/sandbox) or env SMTP. */
export async function sendMailViaAccount(input: {
  ownerId: string;
  senderName: string;
  account: MailAccountWithSecret | null;
  to: string;
  subject: string;
  text: string;
  html?: string;
  linkedInvoiceId?: string | null;
}): Promise<{ mode: "smtp" | "sandbox" | "env-smtp"; messageId: string }> {
  const { ownerId, senderName, account, to, subject, text, html, linkedInvoiceId } = input;

  if (account && account.provider === "sandbox") {
    const messageId = `<sent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@acme.local>`;
    await insertOutboundMailMessage(ownerId, account.id, {
      messageId,
      fromName: senderName,
      fromEmail: account.email,
      toEmail: to,
      subject,
      bodyText: text,
      bodyHtml: html,
      linkedInvoiceId,
    });
    if (to.trim().toLowerCase() === account.email.trim().toLowerCase()) {
      await insertOutboundMailMessage(ownerId, account.id, {
        messageId,
        fromName: senderName,
        fromEmail: account.email,
        toEmail: to,
        subject,
        bodyText: text,
        bodyHtml: html,
        linkedInvoiceId,
        folder: "INBOX",
        direction: "inbound",
        isRead: false,
      });
    }
    return { mode: "sandbox", messageId };
  }

  if (account && account.smtpHost) {
    const transporter = buildSmtpTransport(account);
    try {
      const info = await transporter.sendMail({
        from: senderName ? `"${senderName.replace(/"/g, "")}" <${account.email}>` : account.email,
        to,
        subject,
        text,
        html,
      });
      await insertOutboundMailMessage(ownerId, account.id, {
        messageId: info.messageId || "",
        fromName: senderName,
        fromEmail: account.email,
        toEmail: to,
        subject,
        bodyText: text,
        bodyHtml: html,
        linkedInvoiceId,
      });
      return { mode: "smtp", messageId: info.messageId || "" };
    } finally {
      transporter.close();
    }
  }

  const envTransport = getEnvSmtpTransport();
  const envFrom = process.env.SMTP_FROM || process.env.SMTP_USER;
  if (envTransport && envFrom) {
    try {
      const info = await envTransport.sendMail({
        from: envFrom,
        to,
        subject,
        text,
        html,
      });
      return { mode: "env-smtp", messageId: info.messageId || "" };
    } finally {
      envTransport.close();
    }
  }

  throw new Error(
    "No SMTP mailbox is configured. Add a mail account in Mailbox -> Mail Settings or configure SMTP_* in .env.local."
  );
}

