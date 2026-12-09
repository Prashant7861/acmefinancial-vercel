"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type MailProvider = "custom" | "sandbox";

type MailAccount = {
  id: number;
  label: string;
  email: string;
  provider: MailProvider;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  username: string;
  hasPassword: boolean;
  isDefault: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
};

type MailMessage = {
  id: number;
  accountId: number;
  folder: string;
  uid: number;
  messageId: string;
  fromName: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  snippet: string;
  bodyText: string;
  bodyHtml: string;
  receivedAt: string;
  isRead: boolean;
  isStarred: boolean;
  direction: "inbound" | "outbound";
  linkedInvoiceId: string | null;
};

const PRESETS: Record<
  string,
  { imapHost: string; imapPort: number; imapSecure: boolean; smtpHost: string; smtpPort: number; smtpSecure: boolean }
> = {
  gmail: {
    imapHost: "imap.gmail.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.gmail.com",
    smtpPort: 465,
    smtpSecure: true,
  },
  outlook: {
    imapHost: "outlook.office365.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.office365.com",
    smtpPort: 587,
    smtpSecure: false,
  },
  fastmail: {
    imapHost: "imap.fastmail.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.fastmail.com",
    smtpPort: 465,
    smtpSecure: true,
  },
};

function formatDateTime(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Date(parsed).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MailboxManager({
  userEmail,
  userName,
}: {
  userEmail: string;
  userName: string;
}) {
  const [accounts, setAccounts] = useState<MailAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<number | "all">("all");
  const [messages, setMessages] = useState<MailMessage[]>([]);
  const [activeMessageId, setActiveMessageId] = useState<number | null>(null);
  const [tab, setTab] = useState<"INBOX" | "SENT" | "STARRED" | "ACCOUNTS">("INBOX");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Account modal state
  const [accountModal, setAccountModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState<MailAccount | null>(null);
  const [label, setLabel] = useState("");
  const [email, setEmail] = useState("");
  const [provider, setProvider] = useState<MailProvider>("custom");
  const [imapHost, setImapHost] = useState("");
  const [imapPort, setImapPort] = useState("993");
  const [imapSecure, setImapSecure] = useState(true);
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isDefault, setIsDefault] = useState(true);
  const [savingAccount, setSavingAccount] = useState(false);

  // Compose modal state
  const [composeModal, setComposeModal] = useState(false);
  const [composeAccountId, setComposeAccountId] = useState<string>("");
  const [composeTo, setComposeTo] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeText, setComposeText] = useState("");
  const [sendingMail, setSendingMail] = useState(false);

  const loadAccounts = useCallback(async () => {
    const res = await fetch("/api/mail/accounts");
    if (!res.ok) throw new Error("Could not load mail accounts.");
    const list: MailAccount[] = await res.json();
    setAccounts(list);
    return list;
  }, []);

  const loadMessages = useCallback(async () => {
    const params = new URLSearchParams();
    if (selectedAccountId !== "all") {
      params.set("accountId", String(selectedAccountId));
    }
    if (tab === "STARRED") {
      params.set("folder", "ALL");
      params.set("starred", "true");
    } else if (tab === "SENT") {
      params.set("folder", "SENT");
    } else {
      params.set("folder", "INBOX");
    }
    if (query.trim()) params.set("q", query.trim());

    const res = await fetch(`/api/mail/messages?${params.toString()}`);
    if (!res.ok) throw new Error("Could not load messages.");
    const list: MailMessage[] = await res.json();
    setMessages(list);
    setActiveMessageId((prev) =>
      list.some((m) => m.id === prev) ? prev : list[0]?.id ?? null
    );
  }, [selectedAccountId, tab, query]);

  useEffect(() => {
    setLoading(true);
    Promise.all([loadAccounts(), loadMessages()])
      .catch(() => setError("Could not load mailbox data."))
      .finally(() => setLoading(false));
  }, [loadAccounts, loadMessages]);

  const activeMessage = useMemo(
    () => messages.find((m) => m.id === activeMessageId) ?? null,
    [messages, activeMessageId]
  );

  const unreadCount = useMemo(
    () => messages.filter((m) => m.folder === "INBOX" && !m.isRead).length,
    [messages]
  );

  function openCreateAccount(presetProvider: MailProvider = "custom") {
    setEditingAccount(null);
    setLabel(presetProvider === "sandbox" ? "Local Test Mailbox" : "Primary Mailbox");
    setEmail(userEmail);
    setProvider(presetProvider);
    setImapHost("");
    setImapPort("993");
    setImapSecure(true);
    setSmtpHost("");
    setSmtpPort("587");
    setSmtpSecure(false);
    setUsername(userEmail);
    setPassword("");
    setIsDefault(accounts.length === 0);
    setError("");
    setAccountModal(true);
  }

  function openEditAccount(acc: MailAccount) {
    setEditingAccount(acc);
    setLabel(acc.label);
    setEmail(acc.email);
    setProvider(acc.provider);
    setImapHost(acc.imapHost);
    setImapPort(String(acc.imapPort));
    setImapSecure(acc.imapSecure);
    setSmtpHost(acc.smtpHost);
    setSmtpPort(String(acc.smtpPort));
    setSmtpSecure(acc.smtpSecure);
    setUsername(acc.username);
    setPassword("");
    setIsDefault(acc.isDefault);
    setError("");
    setAccountModal(true);
  }

  function applyPreset(key: string) {
    const preset = PRESETS[key];
    if (!preset) return;
    setProvider("custom");
    setImapHost(preset.imapHost);
    setImapPort(String(preset.imapPort));
    setImapSecure(preset.imapSecure);
    setSmtpHost(preset.smtpHost);
    setSmtpPort(String(preset.smtpPort));
    setSmtpSecure(preset.smtpSecure);
  }

  async function saveAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSavingAccount(true);
    try {
      const url = editingAccount
        ? `/api/mail/accounts/${editingAccount.id}`
        : "/api/mail/accounts";
      const res = await fetch(url, {
        method: editingAccount ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label,
          email,
          provider,
          imapHost,
          imapPort: Number(imapPort),
          imapSecure,
          smtpHost,
          smtpPort: Number(smtpPort),
          smtpSecure,
          username,
          password: password || undefined,
          isDefault,
        }),
      });
      const result = await res.json().catch(() => null);
      if (!res.ok) {
        setError(result?.error || "Could not save mailbox configuration.");
        return;
      }
      await loadAccounts();
      await loadMessages();
      setAccountModal(false);
      setNotice(
        editingAccount
          ? `Updated mailbox "${result.label}".`
          : `Connected mailbox "${result.label}".`
      );
    } catch {
      setError("Could not reach the mail configuration API.");
    } finally {
      setSavingAccount(false);
    }
  }

  async function deleteAccount(acc: MailAccount) {
    if (
      !window.confirm(
        `Remove mailbox "${acc.label}" (${acc.email}) and its cached messages?`
      )
    ) {
      return;
    }
    setError("");
    setNotice("");
    const res = await fetch(`/api/mail/accounts/${acc.id}`, { method: "DELETE" });
    if (!res.ok) {
      setError("Could not delete mailbox account.");
      return;
    }
    if (selectedAccountId === acc.id) setSelectedAccountId("all");
    await loadAccounts();
    await loadMessages();
    setNotice(`Removed mailbox "${acc.label}".`);
  }

  async function testAccount(acc: MailAccount) {
    setError("");
    setNotice("");
    setTestingId(acc.id);
    try {
      const res = await fetch(`/api/mail/accounts/${acc.id}/test`, {
        method: "POST",
      });
      const result = await res.json().catch(() => null);
      if (!res.ok) {
        setError(result?.error || "Connection test failed.");
        return;
      }
      const imapMsg = `IMAP: ${result.imap.ok ? "OK" : "FAIL"} (${result.imap.detail})`;
      const smtpMsg = `SMTP: ${result.smtp.ok ? "OK" : "FAIL"} (${result.smtp.detail})`;
      if (result.imap.ok && result.smtp.ok) {
        setNotice(`${acc.label} verified — ${imapMsg} · ${smtpMsg}`);
      } else {
        setError(`${acc.label} check — ${imapMsg} · ${smtpMsg}`);
      }
    } catch {
      setError("Could not test mailbox connection.");
    } finally {
      setTestingId(null);
    }
  }

  async function syncSelectedAccount() {
    const targetAccount =
      selectedAccountId !== "all"
        ? accounts.find((a) => a.id === selectedAccountId)
        : accounts.find((a) => a.isDefault) || accounts[0];
    if (!targetAccount) {
      openCreateAccount("custom");
      return;
    }
    setError("");
    setNotice("");
    setSyncing(true);
    try {
      const res = await fetch(`/api/mail/accounts/${targetAccount.id}/sync`, {
        method: "POST",
      });
      const result = await res.json().catch(() => null);
      if (!res.ok) {
        setError(result?.error || "IMAP sync failed.");
        await loadAccounts();
        return;
      }
      await Promise.all([loadAccounts(), loadMessages()]);
      setNotice(
        `Synced ${result.syncedCount} message(s) from ${targetAccount.label} (${result.totalInMailbox} total in INBOX).`
      );
    } catch {
      setError("Could not sync IMAP inbox.");
    } finally {
      setSyncing(false);
    }
  }

  async function selectMessage(msg: MailMessage) {
    setActiveMessageId(msg.id);
    if (!msg.isRead) {
      const res = await fetch(`/api/mail/messages/${msg.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isRead: true }),
      });
      if (res.ok) {
        const updated: MailMessage = await res.json();
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? updated : m))
        );
      }
    }
  }

  async function toggleMessageFlag(
    msg: MailMessage,
    field: "isRead" | "isStarred"
  ) {
    const res = await fetch(`/api/mail/messages/${msg.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: !msg[field] }),
    });
    if (!res.ok) {
      setError("Could not update message.");
      return;
    }
    const updated: MailMessage = await res.json();
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? updated : m)));
  }

  async function deleteMessage(msg: MailMessage) {
    if (!window.confirm(`Delete "${msg.subject}"?`)) return;
    const remoteParam = msg.uid > 0 ? "?remote=true" : "";
    const res = await fetch(`/api/mail/messages/${msg.id}${remoteParam}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError("Could not delete message.");
      return;
    }
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    if (activeMessageId === msg.id) setActiveMessageId(null);
    setNotice("Message deleted.");
  }

  function openCompose(replyTo?: MailMessage) {
    const defaultAcc =
      accounts.find((a) => a.id === selectedAccountId) ||
      accounts.find((a) => a.isDefault) ||
      accounts[0];
    setComposeAccountId(defaultAcc ? String(defaultAcc.id) : "");
    if (replyTo) {
      setComposeTo(
        replyTo.direction === "inbound" ? replyTo.fromEmail : replyTo.toEmail
      );
      setComposeSubject(
        replyTo.subject.startsWith("Re:")
          ? replyTo.subject
          : `Re: ${replyTo.subject}`
      );
      setComposeText(
        `\n\n--- On ${formatDateTime(replyTo.receivedAt)}, ${replyTo.fromName} wrote ---\n${replyTo.bodyText}`
      );
    } else {
      setComposeTo("");
      setComposeSubject("");
      setComposeText("");
    }
    setError("");
    setComposeModal(true);
  }

  async function sendEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSendingMail(true);
    try {
      const res = await fetch("/api/mail/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: composeAccountId ? Number(composeAccountId) : undefined,
          to: composeTo,
          subject: composeSubject,
          text: composeText,
        }),
      });
      const result = await res.json().catch(() => null);
      if (!res.ok) {
        setError(result?.error || "Could not send email.");
        return;
      }
      setComposeModal(false);
      await loadMessages();
      setNotice(
        `Email sent to ${composeTo} via ${result.mode === "sandbox" ? "local test mailbox" : "SMTP"}.`
      );
    } catch {
      setError("Could not reach the mail service.");
    } finally {
      setSendingMail(false);
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">IMAP &amp; SMTP MAILBOX</div>
          <h1>
            Mailbox <span className="heading-count">{accounts.length}</span>
          </h1>
          <p>
            Connect an IMAP/SMTP mailbox to sync client messages, reply, and email
            invoices.
          </p>
        </div>
        <div className="mail-head-actions">
          <button
            type="button"
            className="outline-button"
            onClick={() => openCreateAccount("custom")}
          >
            ＋ Add mailbox
          </button>
          <button
            type="button"
            className="outline-button"
            onClick={syncSelectedAccount}
            disabled={syncing}
          >
            {syncing ? "Syncing…" : "↻ Sync IMAP"}
          </button>
          <button
            type="button"
            className="button button-dark"
            onClick={() => openCompose()}
          >
            <span className="button-plus">✉</span> Compose
          </button>
        </div>
      </div>

      {error && (
        <div className="database-notice error-banner" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="database-notice" role="status">
          {notice}
        </div>
      )}

      {!loading && accounts.length === 0 && (
        <section className="panel mail-onboarding">
          <div>
            <div className="eyebrow">GETTING STARTED</div>
            <h2>Connect your IMAP &amp; SMTP mailbox</h2>
            <p>
              Add a real IMAP/SMTP account (Gmail, Outlook, Fastmail, or custom
              server) to sync your inbox and send invoices, or create a Local Test
              Mailbox to try all mail CRUD features offline right away.
            </p>
          </div>
          <div className="mail-onboarding-actions">
            <button
              type="button"
              className="button button-dark"
              onClick={() => openCreateAccount("custom")}
            >
              Connect IMAP / SMTP <span>↗</span>
            </button>
            <button
              type="button"
              className="outline-button"
              onClick={() => openCreateAccount("sandbox")}
            >
              Use Local Test Mailbox
            </button>
          </div>
        </section>
      )}

      <section className="panel mailbox-panel">
        <div className="invoice-toolbar">
          <div className="invoice-tabs">
            {(
              [
                ["INBOX", `Inbox`, unreadCount],
                ["SENT", "Sent", null],
                ["STARRED", "Starred", null],
                ["ACCOUNTS", "Accounts", accounts.length],
              ] as const
            ).map(([key, labelText, badge]) => (
              <button
                key={key}
                type="button"
                className={tab === key ? "selected" : ""}
                onClick={() => setTab(key)}
              >
                {labelText}
                {badge !== null && <span>{badge}</span>}
              </button>
            ))}
          </div>

          <div className="table-tools">
            {accounts.length > 0 && tab !== "ACCOUNTS" && (
              <select
                aria-label="Filter by mailbox account"
                className="mail-account-select"
                value={String(selectedAccountId)}
                onChange={(e) =>
                  setSelectedAccountId(
                    e.target.value === "all" ? "all" : Number(e.target.value)
                  )
                }
              >
                <option value="all">All mailboxes</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.label} ({acc.email})
                  </option>
                ))}
              </select>
            )}
            {tab !== "ACCOUNTS" && (
              <label className="search-box">
                <span>⌕</span>
                <input
                  aria-label="Search emails"
                  placeholder="Search mail..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            )}
          </div>
        </div>

        {tab === "ACCOUNTS" ? (
          <div className="mail-accounts-grid">
            {accounts.map((acc) => (
              <article key={acc.id} className="mail-account-card">
                <div className="mail-account-head">
                  <div>
                    <b>
                      {acc.label}
                      {acc.isDefault && (
                        <span className="status-pill paid">Default</span>
                      )}
                    </b>
                    <small>{acc.email}</small>
                  </div>
                  <span className="status-pill pending">
                    {acc.provider === "sandbox" ? "Local Sandbox" : "IMAP + SMTP"}
                  </span>
                </div>
                <div className="mail-account-meta">
                  <span>
                    IMAP: {acc.imapHost}:{acc.imapPort} ({acc.imapSecure ? "TLS" : "STARTTLS"})
                  </span>
                  <span>
                    SMTP: {acc.smtpHost}:{acc.smtpPort} ({acc.smtpSecure ? "TLS" : "STARTTLS"})
                  </span>
                  <span>
                    Last sync:{" "}
                    {acc.lastSyncedAt ? formatDateTime(acc.lastSyncedAt) : "Not synced yet"}
                  </span>
                  {acc.lastError && (
                    <span className="mail-error-text">Last error: {acc.lastError}</span>
                  )}
                </div>
                <div className="mail-account-actions">
                  <button
                    type="button"
                    className="outline-button"
                    onClick={() => testAccount(acc)}
                    disabled={testingId === acc.id}
                  >
                    {testingId === acc.id ? "Testing…" : "Test connection"}
                  </button>
                  <button
                    type="button"
                    className="outline-button"
                    onClick={() => openEditAccount(acc)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="outline-button danger-outline"
                    onClick={() => deleteAccount(acc)}
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
            {accounts.length === 0 && (
              <div className="empty-state">
                <span>✉</span>
                <b>No mailboxes configured</b>
                <p>Add an IMAP/SMTP account or Local Test Mailbox to get started.</p>
              </div>
            )}
          </div>
        ) : (
          <div className="mail-split">
            <div className="mail-list">
              {loading && (
                <div className="mail-empty-pane">Loading mailbox…</div>
              )}
              {!loading && messages.length === 0 && (
                <div className="empty-state">
                  <span>✉</span>
                  <b>No messages here</b>
                  <p>
                    {accounts.length > 0
                      ? "Click Sync IMAP to fetch incoming messages or Compose a new email."
                      : "Connect a mailbox account above to sync messages."}
                  </p>
                </div>
              )}
              {messages.map((msg) => (
                <button
                  key={msg.id}
                  type="button"
                  className={`mail-row ${activeMessageId === msg.id ? "active" : ""} ${
                    !msg.isRead ? "unread" : ""
                  }`}
                  onClick={() => selectMessage(msg)}
                >
                  <div className="mail-row-top">
                    <span className="mail-sender">
                      {!msg.isRead && <i className="unread-dot" />}
                      {msg.direction === "outbound"
                        ? `To: ${msg.toEmail}`
                        : msg.fromName || msg.fromEmail}
                    </span>
                    <small>{formatDateTime(msg.receivedAt)}</small>
                  </div>
                  <div className="mail-row-subject">
                    <span>{msg.subject}</span>
                    {msg.isStarred && <span className="star-mark">★</span>}
                  </div>
                  <p className="mail-row-snippet">{msg.snippet}</p>
                </button>
              ))}
            </div>

            <div className="mail-reader">
              {!activeMessage ? (
                <div className="mail-empty-pane">
                  Select a message to read its contents.
                </div>
              ) : (
                <>
                  <div className="mail-reader-head">
                    <div>
                      <div className="eyebrow">
                        {activeMessage.folder} · {formatDateTime(activeMessage.receivedAt)}
                      </div>
                      <h2>{activeMessage.subject}</h2>
                      <p className="mail-addresses">
                        From{" "}
                        <b>
                          {activeMessage.fromName} &lt;{activeMessage.fromEmail}&gt;
                        </b>{" "}
                        to <b>{activeMessage.toEmail}</b>
                      </p>
                    </div>
                    <div className="mail-reader-actions">
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => openCompose(activeMessage)}
                      >
                        Reply
                      </button>
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => toggleMessageFlag(activeMessage, "isRead")}
                      >
                        {activeMessage.isRead ? "Mark unread" : "Mark read"}
                      </button>
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => toggleMessageFlag(activeMessage, "isStarred")}
                      >
                        {activeMessage.isStarred ? "★ Starred" : "☆ Star"}
                      </button>
                      <Link
                        className="outline-button"
                        href={`/dashboard/invoices?new=1&client=${encodeURIComponent(
                          activeMessage.fromName || activeMessage.fromEmail
                        )}&email=${encodeURIComponent(
                          activeMessage.fromEmail
                        )}&service=${encodeURIComponent(activeMessage.subject)}`}
                      >
                        ＋ Invoice
                      </Link>
                      <button
                        type="button"
                        className="outline-button danger-outline"
                        onClick={() => deleteMessage(activeMessage)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {activeMessage.linkedInvoiceId && (
                    <div className="database-notice">
                      Linked to invoice <b>{activeMessage.linkedInvoiceId}</b>
                    </div>
                  )}

                  <div className="mail-body">
                    {activeMessage.bodyHtml ? (
                      <iframe
                        title="Email content"
                        sandbox=""
                        srcDoc={activeMessage.bodyHtml}
                        className="mail-html-frame"
                      />
                    ) : (
                      <pre className="mail-text-body">
                        {activeMessage.bodyText || "(Empty message body)"}
                      </pre>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </section>

      <div className="dashboard-footer">
        <span>© 2026 ACME Finance</span>
        <span>IMAP credentials are encrypted at rest with AES-256-GCM. ✳</span>
      </div>

      {accountModal && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setAccountModal(false);
          }}
        >
          <section
            className="invoice-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mail-account-title"
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => setAccountModal(false)}
              aria-label="Close"
            >
              ×
            </button>
            <div className="eyebrow">MAILBOX CONFIGURATION</div>
            <h2 id="mail-account-title">
              {editingAccount ? "Edit mailbox" : "Connect mailbox"}
            </h2>
            <p>Configure IMAP for syncing incoming mail and SMTP for sending.</p>

            <div className="preset-row">
              <button
                type="button"
                className="outline-button"
                onClick={() => applyPreset("gmail")}
              >
                Gmail
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => applyPreset("outlook")}
              >
                Outlook
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => applyPreset("fastmail")}
              >
                Fastmail
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => setProvider("sandbox")}
              >
                Local Sandbox
              </button>
            </div>

            <form onSubmit={saveAccount}>
              <div className="form-two-col">
                <div>
                  <label htmlFor="acc-label">Mailbox label</label>
                  <input
                    id="acc-label"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="e.g. Billing Inbox"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="acc-provider">Mode</label>
                  <select
                    id="acc-provider"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as MailProvider)}
                  >
                    <option value="custom">Real IMAP + SMTP</option>
                    <option value="sandbox">Local Sandbox (Offline Test)</option>
                  </select>
                </div>
              </div>

              <label htmlFor="acc-email">Email address</label>
              <input
                id="acc-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              {provider === "custom" && (
                <>
                  <div className="form-two-col">
                    <div>
                      <label htmlFor="acc-imap-host">IMAP host</label>
                      <input
                        id="acc-imap-host"
                        value={imapHost}
                        onChange={(e) => setImapHost(e.target.value)}
                        placeholder="imap.gmail.com"
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="acc-imap-port">IMAP port</label>
                      <input
                        id="acc-imap-port"
                        type="number"
                        value={imapPort}
                        onChange={(e) => setImapPort(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="form-two-col">
                    <div>
                      <label htmlFor="acc-smtp-host">SMTP host</label>
                      <input
                        id="acc-smtp-host"
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        placeholder="smtp.gmail.com"
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="acc-smtp-port">SMTP port</label>
                      <input
                        id="acc-smtp-port"
                        type="number"
                        value={smtpPort}
                        onChange={(e) => setSmtpPort(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="form-two-col">
                    <label className="checkbox-inline" htmlFor="acc-imap-tls">
                      <input
                        id="acc-imap-tls"
                        type="checkbox"
                        checked={imapSecure}
                        onChange={(e) => setImapSecure(e.target.checked)}
                      />
                      <span>IMAP TLS/SSL</span>
                    </label>
                    <label className="checkbox-inline" htmlFor="acc-smtp-tls">
                      <input
                        id="acc-smtp-tls"
                        type="checkbox"
                        checked={smtpSecure}
                        onChange={(e) => setSmtpSecure(e.target.checked)}
                      />
                      <span>SMTP TLS/SSL</span>
                    </label>
                  </div>
                  <div className="form-two-col">
                    <div>
                      <label htmlFor="acc-user">Username</label>
                      <input
                        id="acc-user"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder={email}
                      />
                    </div>
                    <div>
                      <label htmlFor="acc-pass">
                        App password{editingAccount ? " (leave blank to keep)" : ""}
                      </label>
                      <input
                        id="acc-pass"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required={!editingAccount}
                      />
                    </div>
                  </div>
                </>
              )}

              <label className="checkbox-inline" htmlFor="acc-default">
                <input
                  id="acc-default"
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                />
                <span>Use as default mailbox for sending invoices</span>
              </label>

              <div className="modal-actions">
                <button
                  type="button"
                  className="outline-button"
                  onClick={() => setAccountModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button button-dark"
                  disabled={savingAccount}
                >
                  {savingAccount
                    ? "Saving…"
                    : editingAccount
                      ? "Save mailbox"
                      : "Connect mailbox"}{" "}
                  <span>↗</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {composeModal && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setComposeModal(false);
          }}
        >
          <section
            className="invoice-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="compose-title"
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => setComposeModal(false)}
              aria-label="Close"
            >
              ×
            </button>
            <div className="eyebrow">OUTBOUND EMAIL</div>
            <h2 id="compose-title">Compose message</h2>
            <p>Sending as {userName}.</p>
            <form onSubmit={sendEmail}>
              {accounts.length > 0 && (
                <>
                  <label htmlFor="comp-from">From mailbox</label>
                  <select
                    id="comp-from"
                    value={composeAccountId}
                    onChange={(e) => setComposeAccountId(e.target.value)}
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.label} ({acc.email})
                      </option>
                    ))}
                  </select>
                </>
              )}
              <label htmlFor="comp-to">To</label>
              <input
                id="comp-to"
                type="email"
                value={composeTo}
                onChange={(e) => setComposeTo(e.target.value)}
                placeholder="client@company.com"
                required
              />
              <label htmlFor="comp-sub">Subject</label>
              <input
                id="comp-sub"
                value={composeSubject}
                onChange={(e) => setComposeSubject(e.target.value)}
                placeholder="Invoice update or project note"
                required
              />
              <label htmlFor="comp-body">Message</label>
              <textarea
                id="comp-body"
                rows={6}
                value={composeText}
                onChange={(e) => setComposeText(e.target.value)}
                placeholder="Write your message…"
                required
              />
              <div className="modal-actions">
                <button
                  type="button"
                  className="outline-button"
                  onClick={() => setComposeModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button button-dark"
                  disabled={sendingMail}
                >
                  {sendingMail ? "Sending…" : "Send email"} <span>↗</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
