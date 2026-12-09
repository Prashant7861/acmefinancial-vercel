import { Pool, type PoolClient, type QueryResultRow } from "pg";

const connectionString =
  process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL;
const globalForDb = globalThis as typeof globalThis & { acmePool?: Pool };

export const db =
  globalForDb.acmePool ??
  new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
globalForDb.acmePool = db;

const APP_SCHEMA_SQL = [
  "CREATE TABLE IF NOT EXISTS initialized_workspaces (owner_id TEXT PRIMARY KEY, initialized_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
  "CREATE TABLE IF NOT EXISTS customers (id BIGSERIAL PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, company TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(owner_id, email))",
  "CREATE TABLE IF NOT EXISTS invoices (owner_id TEXT NOT NULL, id TEXT NOT NULL, customer_id BIGINT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT, service TEXT NOT NULL, issue_date TEXT NOT NULL, due_date TEXT NOT NULL, amount DOUBLE PRECISION NOT NULL CHECK(amount > 0), status TEXT NOT NULL CHECK(status IN ('Paid', 'Pending', 'Overdue')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(owner_id, id))",
  "CREATE TABLE IF NOT EXISTS mail_accounts (id BIGSERIAL PRIMARY KEY, owner_id TEXT NOT NULL, label TEXT NOT NULL, email TEXT NOT NULL, provider TEXT NOT NULL DEFAULT 'custom' CHECK(provider IN ('custom', 'sandbox')), imap_host TEXT NOT NULL DEFAULT '', imap_port INTEGER NOT NULL DEFAULT 993, imap_secure BOOLEAN NOT NULL DEFAULT TRUE, smtp_host TEXT NOT NULL DEFAULT '', smtp_port INTEGER NOT NULL DEFAULT 587, smtp_secure BOOLEAN NOT NULL DEFAULT FALSE, username TEXT NOT NULL DEFAULT '', encrypted_password TEXT NOT NULL DEFAULT '', is_default BOOLEAN NOT NULL DEFAULT FALSE, last_synced_at TEXT, last_error TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(owner_id, email))",
  "CREATE TABLE IF NOT EXISTS mail_messages (id BIGSERIAL PRIMARY KEY, owner_id TEXT NOT NULL, account_id BIGINT NOT NULL REFERENCES mail_accounts(id) ON DELETE CASCADE, folder TEXT NOT NULL DEFAULT 'INBOX', uid BIGINT NOT NULL DEFAULT 0, message_id TEXT NOT NULL DEFAULT '', from_name TEXT NOT NULL DEFAULT '', from_email TEXT NOT NULL DEFAULT '', to_email TEXT NOT NULL DEFAULT '', subject TEXT NOT NULL DEFAULT '(No subject)', snippet TEXT NOT NULL DEFAULT '', body_text TEXT NOT NULL DEFAULT '', body_html TEXT NOT NULL DEFAULT '', received_at TEXT NOT NULL, is_read BOOLEAN NOT NULL DEFAULT FALSE, is_starred BOOLEAN NOT NULL DEFAULT FALSE, direction TEXT NOT NULL DEFAULT 'inbound' CHECK(direction IN ('inbound', 'outbound')), linked_invoice_id TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_mail_messages_uid ON mail_messages(owner_id, account_id, folder, uid) WHERE uid > 0",
  "CREATE INDEX IF NOT EXISTS idx_mail_messages_owner_account ON mail_messages(owner_id, account_id, folder, received_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_customers_owner_name ON customers(owner_id, lower(name))",
  "CREATE INDEX IF NOT EXISTS idx_invoices_owner_created ON invoices(owner_id, created_at DESC)",
].join(";\n");

let schemaReady: Promise<void> | undefined;

export async function initializeAppDatabase(): Promise<void> {
  if (!connectionString) {
    throw new Error("Set DATABASE_URL to your Neon Postgres connection string.");
  }
  if (!schemaReady) {
    schemaReady = db.query(APP_SCHEMA_SQL).then(() => undefined).catch((error) => {
      schemaReady = undefined;
      throw error;
    });
  }
  await schemaReady;
}

async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: unknown[] = []
) {
  await initializeAppDatabase();
  return db.query<T>(text, values);
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  await initializeAppDatabase();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export type InvoiceStatus = "Paid" | "Pending" | "Overdue";
export type CustomerRecord = {
  id: number; name: string; email: string; company: string; phone: string; notes: string;
  invoices: number; total: number; latest: string | null;
};
export type InvoiceRecord = {
  id: string; customerId: number; client: string; email: string; company: string;
  service: string; date: string; due: string; amount: number; status: InvoiceStatus;
};
export type MailProvider = "custom" | "sandbox";
export type MailAccountPublic = {
  id: number; label: string; email: string; provider: MailProvider; imapHost: string;
  imapPort: number; imapSecure: boolean; smtpHost: string; smtpPort: number;
  smtpSecure: boolean; username: string; hasPassword: boolean; isDefault: boolean;
  lastSyncedAt: string | null; lastError: string | null; createdAt: string;
};
export type MailAccountWithSecret = MailAccountPublic & { encryptedPassword: string };
export type MailMessageRecord = {
  id: number; accountId: number; folder: string; uid: number; messageId: string;
  fromName: string; fromEmail: string; toEmail: string; subject: string; snippet: string;
  bodyText: string; bodyHtml: string; receivedAt: string; isRead: boolean; isStarred: boolean;
  direction: "inbound" | "outbound"; linkedInvoiceId: string | null;
};

const customerSelect =
  "SELECT c.id, c.name, c.email, c.company, c.phone, c.notes, COUNT(i.id)::int AS invoices, COALESCE(SUM(i.amount), 0)::float8 AS total, MAX(i.issue_date) AS latest FROM customers c LEFT JOIN invoices i ON i.customer_id = c.id AND i.owner_id = c.owner_id ";
const invoiceSelect =
  "SELECT i.id, i.customer_id AS \"customerId\", c.name AS client, c.email, c.company, i.service, i.issue_date AS date, i.due_date AS due, i.amount, i.status FROM invoices i JOIN customers c ON c.id = i.customer_id ";

export function formatShortDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
}

export async function ensureDemoDataForUser(ownerId: string): Promise<void> {
  await inTransaction(async (client) => {
    const initialized = await client.query(
      "INSERT INTO initialized_workspaces(owner_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING owner_id",
      [ownerId]
    );
    if (initialized.rowCount === 0) return;
    const records = [
      ["INV-0038", "Olivia Rhye", "olivia@rhye.co", "Olivia Rhye Co.", "+1 (415) 555-0138", "Retainer brand partner", "Brand identity", "Nov 18, 2026", "Nov 25, 2026", 2400, "Paid"],
      ["INV-0037", "Phoenix Baker", "phoenix@studio.co", "Phoenix Studio", "+1 (415) 555-0137", "Web design & CMS build", "Website design", "Nov 22, 2026", "Dec 24, 2026", 1800, "Pending"],
      ["INV-0036", "Lana Steiner", "lana@steiner.co", "Lana Steiner LLC", "+1 (212) 555-0136", "Monthly advisory", "Consulting \u00b7 Nov", "Nov 14, 2026", "Nov 21, 2026", 960, "Paid"],
      ["INV-0035", "Demi Wilkinson", "demi@demi.design", "Demi Design", "+1 (310) 555-0135", "Illustration sprint", "Product illustrations", "Oct 12, 2026", "Oct 19, 2026", 3200, "Overdue"],
      ["INV-0034", "Candice Wu", "candice@wu.co", "Candice Wu Studio", "+1 (650) 555-0134", "Q4 campaign", "Social media package", "Dec 01, 2026", "Dec 22, 2026", 1280, "Pending"],
      ["INV-0033", "Natali Craig", "natali@craig.com", "Craig Content", "+1 (646) 555-0133", "Editorial calendar", "Content strategy", "Sep 08, 2026", "Sep 15, 2026", 760, "Paid"],
    ] as const;
    for (const [id, name, email, company, phone, notes, service, issue, due, amount, status] of records) {
      const customer = await client.query<{ id: string }>(
        "INSERT INTO customers(owner_id,name,email,company,phone,notes) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(owner_id,email) DO UPDATE SET name=EXCLUDED.name RETURNING id",
        [ownerId, name, email.toLowerCase(), company, phone, notes]
      );
      await client.query(
        "INSERT INTO invoices(owner_id,id,customer_id,service,issue_date,due_date,amount,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(owner_id,id) DO NOTHING",
        [ownerId, id, customer.rows[0].id, service, issue, due, amount, status]
      );
    }
  });
}

export async function listCustomers(ownerId: string): Promise<CustomerRecord[]> {
  const result = await query(customerSelect + "WHERE c.owner_id=$1 GROUP BY c.id ORDER BY lower(c.name)", [ownerId]);
  return result.rows.map((row) => ({ ...row, id: Number(row.id), invoices: Number(row.invoices), total: Number(row.total) })) as CustomerRecord[];
}

export async function getCustomer(ownerId: string, id: number): Promise<CustomerRecord | null> {
  const result = await query(customerSelect + "WHERE c.owner_id=$1 AND c.id=$2 GROUP BY c.id", [ownerId, id]);
  const row = result.rows[0];
  return row ? ({ ...row, id: Number(row.id), invoices: Number(row.invoices), total: Number(row.total) } as CustomerRecord) : null;
}

export async function createCustomer(ownerId: string, input: { name: string; email: string; company?: string; phone?: string; notes?: string }): Promise<CustomerRecord> {
  const result = await query<{ id: string }>(
    "INSERT INTO customers(owner_id,name,email,company,phone,notes) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
    [ownerId, input.name.trim(), input.email.trim().toLowerCase(), (input.company ?? "").trim() || input.name.trim(), (input.phone ?? "").trim(), (input.notes ?? "").trim()]
  );
  return (await getCustomer(ownerId, Number(result.rows[0].id)))!;
}

export async function updateCustomer(ownerId: string, id: number, input: { name?: string; email?: string; company?: string; phone?: string; notes?: string }): Promise<CustomerRecord | null> {
  const existing = await getCustomer(ownerId, id);
  if (!existing) return null;
  await query("UPDATE customers SET name=$1,email=$2,company=$3,phone=$4,notes=$5 WHERE owner_id=$6 AND id=$7", [
    (input.name ?? existing.name).trim(), (input.email ?? existing.email).trim().toLowerCase(),
    (input.company ?? existing.company).trim(), (input.phone ?? existing.phone).trim(),
    (input.notes ?? existing.notes).trim(), ownerId, id,
  ]);
  return await getCustomer(ownerId, id);
}

export async function deleteCustomer(ownerId: string, id: number, cascade = false): Promise<{ deleted: true } | { deleted: false; reason: "not_found" | "has_invoices"; invoiceCount?: number }> {
  const existing = await getCustomer(ownerId, id);
  if (!existing) return { deleted: false, reason: "not_found" };
  if (existing.invoices > 0 && !cascade) return { deleted: false, reason: "has_invoices", invoiceCount: existing.invoices };
  await inTransaction(async (client) => {
    if (cascade) await client.query("DELETE FROM invoices WHERE owner_id=$1 AND customer_id=$2", [ownerId, id]);
    await client.query("DELETE FROM customers WHERE owner_id=$1 AND id=$2", [ownerId, id]);
  });
  return { deleted: true };
}

export async function listInvoices(ownerId: string): Promise<InvoiceRecord[]> {
  const result = await query(invoiceSelect + "WHERE i.owner_id=$1 AND c.owner_id=$1 ORDER BY i.created_at DESC,i.id DESC", [ownerId]);
  return result.rows.map((row) => ({ ...row, customerId: Number(row.customerId), amount: Number(row.amount) })) as InvoiceRecord[];
}

export async function getInvoice(ownerId: string, id: string): Promise<InvoiceRecord | null> {
  const result = await query(invoiceSelect + "WHERE i.owner_id=$1 AND i.id=$2 AND c.owner_id=$1", [ownerId, id]);
  const row = result.rows[0];
  return row ? ({ ...row, customerId: Number(row.customerId), amount: Number(row.amount) } as InvoiceRecord) : null;
}

export async function saveInvoice(input: { ownerId: string; id: string; client: string; email: string; company?: string; service: string; date: string; due: string; amount: number; status: InvoiceStatus }): Promise<InvoiceRecord> {
  await inTransaction(async (client) => {
    const cleanEmail = input.email.trim().toLowerCase();
    const cleanClient = input.client.trim();
    const customer = await client.query<{ id: string }>(
      "INSERT INTO customers(owner_id,name,email,company) VALUES($1,$2,$3,$4) ON CONFLICT(owner_id,email) DO UPDATE SET name=EXCLUDED.name,company=CASE WHEN EXCLUDED.company<>'' THEN EXCLUDED.company ELSE customers.company END RETURNING id",
      [input.ownerId, cleanClient, cleanEmail, input.company?.trim() || cleanClient]
    );
    await client.query(
      "INSERT INTO invoices(owner_id,id,customer_id,service,issue_date,due_date,amount,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(owner_id,id) DO UPDATE SET customer_id=EXCLUDED.customer_id,service=EXCLUDED.service,issue_date=EXCLUDED.issue_date,due_date=EXCLUDED.due_date,amount=EXCLUDED.amount,status=EXCLUDED.status",
      [input.ownerId, input.id, customer.rows[0].id, input.service.trim(), input.date.trim(), input.due.trim(), input.amount, input.status]
    );
  });
  return (await getInvoice(input.ownerId, input.id))!;
}

export async function deleteInvoice(ownerId: string, id: string): Promise<boolean> {
  const result = await query("DELETE FROM invoices WHERE owner_id=$1 AND id=$2", [ownerId, id]);
  return (result.rowCount ?? 0) > 0;
}

export async function bulkUpdateInvoiceStatus(ownerId: string, ids: string[], status: InvoiceStatus): Promise<number> {
  if (!ids.length) return 0;
  const result = await query("UPDATE invoices SET status=$1 WHERE owner_id=$2 AND id=ANY($3::text[])", [status, ownerId, ids]);
  return result.rowCount ?? 0;
}

export async function bulkDeleteInvoices(ownerId: string, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const result = await query("DELETE FROM invoices WHERE owner_id=$1 AND id=ANY($2::text[])", [ownerId, ids]);
  return result.rowCount ?? 0;
}

export async function nextInvoiceId(ownerId: string): Promise<string> {
  const result = await query<{ current: number | null }>("SELECT MAX(SUBSTRING(id FROM 5)::integer) AS current FROM invoices WHERE owner_id=$1", [ownerId]);
  return "INV-" + String(Number(result.rows[0].current ?? 0) + 1).padStart(4, "0");
}

export type DashboardSummary = {
  totalCollected: number; outstandingAmount: number; outstandingCount: number; paidCount: number;
  overdueCount: number; totalInvoices: number; activeCustomers: number; collectionRate: number;
  unreadMailCount: number; configuredMailAccounts: number; recentInvoices: InvoiceRecord[];
  upcomingInvoices: InvoiceRecord[]; monthlySeries: { label: string; collected: number; outstanding: number }[];
};

export async function getDashboardSummary(ownerId: string, months = 6): Promise<DashboardSummary> {
  await ensureDemoDataForUser(ownerId);
  const [invoices, customers, mailStats] = await Promise.all([
    await listInvoices(ownerId), await listCustomers(ownerId),
    query("SELECT (SELECT COUNT(*) FROM mail_accounts WHERE owner_id=$1)::int AS accounts,(SELECT COUNT(*) FROM mail_messages WHERE owner_id=$1 AND folder='INBOX' AND is_read=FALSE)::int AS unread", [ownerId]),
  ]);
  const paid = invoices.filter((i) => i.status === "Paid");
  const outstanding = invoices.filter((i) => i.status !== "Paid");
  const overdue = invoices.filter((i) => i.status === "Overdue");
  const totalCollected = paid.reduce((sum, i) => sum + i.amount, 0);
  const outstandingAmount = outstanding.reduce((sum, i) => sum + i.amount, 0);
  const totalVolume = totalCollected + outstandingAmount;
  const buckets: { key: string; label: string; collected: number; outstanding: number }[] = [];
  for (let offset = months - 1; offset >= 0; offset--) {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - offset);
    buckets.push({ key: date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0"), label: date.toLocaleDateString("en-US", { month: "short" }), collected: 0, outstanding: 0 });
  }
  const bucketMap = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  for (const invoice of invoices) {
    const timestamp = Date.parse(invoice.date);
    if (Number.isNaN(timestamp)) continue;
    const date = new Date(timestamp);
    const bucket = bucketMap.get(date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0"));
    if (bucket) {
      if (invoice.status === "Paid") bucket.collected += invoice.amount;
      else bucket.outstanding += invoice.amount;
    }
  }
  return {
    totalCollected, outstandingAmount, outstandingCount: outstanding.length, paidCount: paid.length,
    overdueCount: overdue.length, totalInvoices: invoices.length, activeCustomers: customers.length,
    collectionRate: totalVolume ? Math.round((totalCollected / totalVolume) * 100) : 0,
    unreadMailCount: Number(mailStats.rows[0].unread), configuredMailAccounts: Number(mailStats.rows[0].accounts),
    recentInvoices: invoices.slice(0, 6), upcomingInvoices: outstanding.slice(0, 4),
    monthlySeries: buckets.map(({ label, collected, outstanding: amount }) => ({ label, collected, outstanding: amount })),
  };
}

type RawMailAccountRow = {
  id: string | number; owner_id: string; label: string; email: string; provider: MailProvider;
  imap_host: string; imap_port: number; imap_secure: boolean; smtp_host: string; smtp_port: number;
  smtp_secure: boolean; username: string; encrypted_password: string; is_default: boolean;
  last_synced_at: string | null; last_error: string | null; created_at: Date | string;
};

function mapMailAccountPublic(row: RawMailAccountRow): MailAccountPublic {
  return {
    id: Number(row.id), label: row.label, email: row.email, provider: row.provider,
    imapHost: row.imap_host, imapPort: row.imap_port, imapSecure: Boolean(row.imap_secure),
    smtpHost: row.smtp_host, smtpPort: row.smtp_port, smtpSecure: Boolean(row.smtp_secure),
    username: row.username, hasPassword: row.encrypted_password.length > 0,
    isDefault: Boolean(row.is_default), lastSyncedAt: row.last_synced_at, lastError: row.last_error,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

export async function listMailAccounts(ownerId: string): Promise<MailAccountPublic[]> {
  const result = await query<RawMailAccountRow>("SELECT * FROM mail_accounts WHERE owner_id=$1 ORDER BY is_default DESC,id ASC", [ownerId]);
  return result.rows.map(mapMailAccountPublic);
}

export async function getMailAccountWithSecret(ownerId: string, id: number): Promise<MailAccountWithSecret | null> {
  const result = await query<RawMailAccountRow>("SELECT * FROM mail_accounts WHERE owner_id=$1 AND id=$2", [ownerId, id]);
  const row = result.rows[0];
  return row ? { ...mapMailAccountPublic(row), encryptedPassword: row.encrypted_password } : null;
}

export async function getDefaultMailAccountWithSecret(ownerId: string): Promise<MailAccountWithSecret | null> {
  const result = await query<RawMailAccountRow>("SELECT * FROM mail_accounts WHERE owner_id=$1 ORDER BY is_default DESC,id ASC LIMIT 1", [ownerId]);
  const row = result.rows[0];
  return row ? { ...mapMailAccountPublic(row), encryptedPassword: row.encrypted_password } : null;
}

type MailAccountInput = {
  label: string; email: string; provider: MailProvider; imapHost: string; imapPort: number;
  imapSecure: boolean; smtpHost: string; smtpPort: number; smtpSecure: boolean; username: string;
  encryptedPassword: string; isDefault?: boolean;
};

export async function createMailAccount(ownerId: string, input: MailAccountInput): Promise<MailAccountPublic> {
  const id = await inTransaction(async (client) => {
    const count = await client.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM mail_accounts WHERE owner_id=$1", [ownerId]);
    const makeDefault = input.isDefault || Number(count.rows[0].count) === 0;
    if (makeDefault) await client.query("UPDATE mail_accounts SET is_default=FALSE WHERE owner_id=$1", [ownerId]);
    const result = await client.query<{ id: string }>(
      "INSERT INTO mail_accounts(owner_id,label,email,provider,imap_host,imap_port,imap_secure,smtp_host,smtp_port,smtp_secure,username,encrypted_password,is_default) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id",
      [ownerId, input.label.trim(), input.email.trim().toLowerCase(), input.provider, input.imapHost.trim(), input.imapPort, input.imapSecure, input.smtpHost.trim(), input.smtpPort, input.smtpSecure, input.username.trim(), input.encryptedPassword, makeDefault]
    );
    return result.rows[0].id;
  });
  const result = await query<RawMailAccountRow>("SELECT * FROM mail_accounts WHERE owner_id=$1 AND id=$2", [ownerId, id]);
  return mapMailAccountPublic(result.rows[0]);
}

export async function updateMailAccount(ownerId: string, id: number, input: Partial<MailAccountInput>): Promise<MailAccountPublic | null> {
  const existing = await query<RawMailAccountRow>("SELECT * FROM mail_accounts WHERE owner_id=$1 AND id=$2", [ownerId, id]);
  const row = existing.rows[0];
  if (!row) return null;
  await inTransaction(async (client) => {
    if (input.isDefault) await client.query("UPDATE mail_accounts SET is_default=FALSE WHERE owner_id=$1", [ownerId]);
    await client.query(
      "UPDATE mail_accounts SET label=$1,email=$2,provider=$3,imap_host=$4,imap_port=$5,imap_secure=$6,smtp_host=$7,smtp_port=$8,smtp_secure=$9,username=$10,encrypted_password=$11,is_default=$12 WHERE owner_id=$13 AND id=$14",
      [(input.label ?? row.label).trim(), (input.email ?? row.email).trim().toLowerCase(), input.provider ?? row.provider,
        (input.imapHost ?? row.imap_host).trim(), input.imapPort ?? row.imap_port, input.imapSecure ?? row.imap_secure,
        (input.smtpHost ?? row.smtp_host).trim(), input.smtpPort ?? row.smtp_port, input.smtpSecure ?? row.smtp_secure,
        (input.username ?? row.username).trim(), input.encryptedPassword ?? row.encrypted_password,
        input.isDefault ?? row.is_default, ownerId, id]
    );
  });
  const updated = await query<RawMailAccountRow>("SELECT * FROM mail_accounts WHERE owner_id=$1 AND id=$2", [ownerId, id]);
  return mapMailAccountPublic(updated.rows[0]);
}

export async function updateMailAccountSyncState(ownerId: string, id: number, state: { lastSyncedAt?: string | null; lastError?: string | null }): Promise<void> {
  await query("UPDATE mail_accounts SET last_synced_at=COALESCE($1,last_synced_at),last_error=$2 WHERE owner_id=$3 AND id=$4", [state.lastSyncedAt ?? null, state.lastError ?? null, ownerId, id]);
}

export async function deleteMailAccount(ownerId: string, id: number): Promise<boolean> {
  const result = await query("DELETE FROM mail_accounts WHERE owner_id=$1 AND id=$2", [ownerId, id]);
  return (result.rowCount ?? 0) > 0;
}

type RawMailMessageRow = {
  id: string | number; owner_id: string; account_id: string | number; folder: string; uid: string | number;
  message_id: string; from_name: string; from_email: string; to_email: string; subject: string;
  snippet: string; body_text: string; body_html: string; received_at: string; is_read: boolean;
  is_starred: boolean; direction: "inbound" | "outbound"; linked_invoice_id: string | null;
};

function mapMailMessage(row: RawMailMessageRow): MailMessageRecord {
  return {
    id: Number(row.id), accountId: Number(row.account_id), folder: row.folder, uid: Number(row.uid),
    messageId: row.message_id, fromName: row.from_name, fromEmail: row.from_email, toEmail: row.to_email,
    subject: row.subject, snippet: row.snippet, bodyText: row.body_text, bodyHtml: row.body_html,
    receivedAt: row.received_at, isRead: Boolean(row.is_read), isStarred: Boolean(row.is_starred),
    direction: row.direction, linkedInvoiceId: row.linked_invoice_id,
  };
}

export async function listMailMessages(ownerId: string, filters?: { accountId?: number; folder?: string; starredOnly?: boolean; q?: string }): Promise<MailMessageRecord[]> {
  const clauses = ["owner_id=$1"];
  const values: unknown[] = [ownerId];
  const add = (clause: string, value: unknown) => { values.push(value); clauses.push(clause.replace("?", "$" + values.length)); };
  if (filters?.accountId) add("account_id=?", filters.accountId);
  if (filters?.folder && filters.folder !== "ALL") add("folder=?", filters.folder);
  if (filters?.starredOnly) clauses.push("is_starred=TRUE");
  if (filters?.q?.trim()) {
    const index = values.length + 1;
    const pattern = "%" + filters.q.trim() + "%";
    values.push(pattern, pattern, pattern, pattern, pattern);
    clauses.push("(subject ILIKE $" + index + " OR from_name ILIKE $" + (index + 1) + " OR from_email ILIKE $" + (index + 2) + " OR to_email ILIKE $" + (index + 3) + " OR snippet ILIKE $" + (index + 4) + ")");
  }
  const result = await query<RawMailMessageRow>("SELECT * FROM mail_messages WHERE " + clauses.join(" AND ") + " ORDER BY received_at DESC,id DESC LIMIT 100", values);
  return result.rows.map(mapMailMessage);
}

export async function getMailMessage(ownerId: string, id: number): Promise<MailMessageRecord | null> {
  const result = await query<RawMailMessageRow>("SELECT * FROM mail_messages WHERE owner_id=$1 AND id=$2", [ownerId, id]);
  return result.rows[0] ? mapMailMessage(result.rows[0]) : null;
}

export async function upsertInboundMailMessage(ownerId: string, accountId: number, msg: {
  folder: string; uid: number; messageId: string; fromName: string; fromEmail: string; toEmail: string;
  subject: string; snippet: string; bodyText: string; bodyHtml: string; receivedAt: string; isRead: boolean;
}): Promise<void> {
  await query(
    "INSERT INTO mail_messages(owner_id,account_id,folder,uid,message_id,from_name,from_email,to_email,subject,snippet,body_text,body_html,received_at,is_read,direction) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'inbound') ON CONFLICT(owner_id,account_id,folder,uid) WHERE uid>0 DO UPDATE SET from_name=EXCLUDED.from_name,from_email=EXCLUDED.from_email,to_email=EXCLUDED.to_email,subject=EXCLUDED.subject,snippet=EXCLUDED.snippet,body_text=EXCLUDED.body_text,body_html=EXCLUDED.body_html,received_at=EXCLUDED.received_at,is_read=EXCLUDED.is_read",
    [ownerId, accountId, msg.folder, msg.uid, msg.messageId, msg.fromName, msg.fromEmail, msg.toEmail, msg.subject, msg.snippet, msg.bodyText, msg.bodyHtml, msg.receivedAt, msg.isRead]
  );
}

export async function insertOutboundMailMessage(ownerId: string, accountId: number, msg: {
  messageId: string; fromName: string; fromEmail: string; toEmail: string; subject: string;
  bodyText: string; bodyHtml?: string; linkedInvoiceId?: string | null; folder?: string;
  direction?: "inbound" | "outbound"; isRead?: boolean;
}): Promise<MailMessageRecord> {
  const now = new Date().toISOString();
  const snippet = msg.bodyText.replace(/\s+/g, " ").trim().slice(0, 140);
  const result = await query<{ id: string }>(
    "INSERT INTO mail_messages(owner_id,account_id,folder,uid,message_id,from_name,from_email,to_email,subject,snippet,body_text,body_html,received_at,is_read,direction,linked_invoice_id) VALUES($1,$2,$3,0,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id",
    [ownerId, accountId, msg.folder ?? "SENT", msg.messageId, msg.fromName, msg.fromEmail, msg.toEmail, msg.subject, snippet, msg.bodyText, msg.bodyHtml ?? "", now, msg.isRead ?? true, msg.direction ?? "outbound", msg.linkedInvoiceId ?? null]
  );
  return (await getMailMessage(ownerId, Number(result.rows[0].id)))!;
}

export async function updateMailMessage(ownerId: string, id: number, patch: { isRead?: boolean; isStarred?: boolean; linkedInvoiceId?: string | null }): Promise<MailMessageRecord | null> {
  const existing = await getMailMessage(ownerId, id);
  if (!existing) return null;
  await query("UPDATE mail_messages SET is_read=$1,is_starred=$2,linked_invoice_id=$3 WHERE owner_id=$4 AND id=$5", [
    patch.isRead ?? existing.isRead, patch.isStarred ?? existing.isStarred,
    patch.linkedInvoiceId !== undefined ? patch.linkedInvoiceId : existing.linkedInvoiceId, ownerId, id,
  ]);
  return await getMailMessage(ownerId, id);
}

export async function deleteMailMessage(ownerId: string, id: number): Promise<boolean> {
  const result = await query("DELETE FROM mail_messages WHERE owner_id=$1 AND id=$2", [ownerId, id]);
  return (result.rowCount ?? 0) > 0;
}

export async function seedSandboxInboxForAccount(ownerId: string, accountId: number, accountEmail: string): Promise<void> {
  const existing = await query<{ count: number }>("SELECT COUNT(*)::int AS count FROM mail_messages WHERE owner_id=$1 AND account_id=$2", [ownerId, accountId]);
  if (Number(existing.rows[0].count) > 0) return;
  const samples = [
    { fromName: "Olivia Rhye", fromEmail: "olivia@rhye.co", subject: "Re: Invoice INV-0038 â€” Payment confirmation", bodyText: "Hi there,\n\nWe just processed payment for INV-0038 ($2,400.00 for Brand identity). Thanks for the great work!\n\nBest,\nOlivia", hoursAgo: 2, isRead: false },
    { fromName: "Phoenix Baker", fromEmail: "phoenix@studio.co", subject: "Question about Website design timeline & INV-0037", bodyText: "Hello,\n\nCould you share an updated milestone schedule before we settle INV-0037 ($1,800.00)? Looking forward to launching next week.\n\nPhoenix", hoursAgo: 18, isRead: false },
    { fromName: "Demi Wilkinson", fromEmail: "demi@demi.design", subject: "Requesting updated copy of INV-0035", bodyText: "Hi,\n\nOur accounting team needs a fresh copy of INV-0035 ($3,200.00) sent to this address so we can clear the overdue balance this week.\n\nThanks,\nDemi", hoursAgo: 40, isRead: true },
  ];
  await inTransaction(async (client) => {
    for (const [index, sample] of samples.entries()) {
      const receivedAt = new Date(Date.now() - sample.hoursAgo * 3_600_000).toISOString();
      await client.query(
        "INSERT INTO mail_messages(owner_id,account_id,folder,uid,message_id,from_name,from_email,to_email,subject,snippet,body_text,body_html,received_at,is_read,direction) VALUES($1,$2,'INBOX',$3,$4,$5,$6,$7,$8,$9,$10,'',$11,$12,'inbound') ON CONFLICT DO NOTHING",
        [ownerId, accountId, 1001 + index, "<sandbox-" + accountId + "-" + (index + 1) + "@acme.local>", sample.fromName, sample.fromEmail, accountEmail, sample.subject, sample.bodyText.replace(/\s+/g, " ").trim().slice(0, 140), sample.bodyText, receivedAt, sample.isRead]
      );
    }
  });
}


