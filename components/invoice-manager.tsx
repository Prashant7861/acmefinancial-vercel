"use client";

import { useEffect, useMemo, useState } from "react";

type InvoiceStatus = "Paid" | "Pending" | "Overdue";

type Invoice = {
  id: string;
  customerId?: number;
  client: string;
  email: string;
  company: string;
  service: string;
  date: string;
  due: string;
  amount: number;
  status: InvoiceStatus;
};

type CustomerOption = {
  id: number;
  name: string;
  email: string;
  company: string;
};

const PAGE_SIZE = 10;
const money = (amount: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);

function todayShortDate(): string {
  return new Date().toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function twoWeeksShortDate(): string {
  return new Date(Date.now() + 14 * 86_400_000).toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

export default function InvoiceManager() {
  const [rows, setRows] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All invoices");
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [client, setClient] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [service, setService] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [due, setDue] = useState("");
  const [status, setStatus] = useState<InvoiceStatus>("Pending");
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [invRes, custRes] = await Promise.all([
        fetch("/api/invoices"),
        fetch("/api/customers"),
      ]);
      if (!invRes.ok) throw new Error("Could not load invoices.");
      setRows(await invRes.json());
      if (custRes.ok) {
        setCustomers(await custRes.json());
      }
    } catch {
      setApiError(
        "Could not connect to the invoice database. Restart the dev server and refresh this page."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      setEditing(null);
      setClient(params.get("client") || "");
      setEmail(params.get("email") || "");
      setCompany(params.get("company") || "");
      setService(params.get("service") || "");
      setAmount(params.get("amount") || "");
      setDate(todayShortDate());
      setDue(twoWeeksShortDate());
      setStatus("Pending");
      setModal(true);
      window.history.replaceState({}, "", "/dashboard/invoices");
    }
  }, []);

  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          (filter === "All invoices" || row.status === filter) &&
          `${row.client} ${row.company} ${row.email} ${row.id} ${row.service}`
            .toLowerCase()
            .includes(query.toLowerCase())
      ),
    [rows, filter, query]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const allPageSelected =
    paginated.length > 0 && paginated.every((row) => selectedIds.includes(row.id));

  function openCreate() {
    setEditing(null);
    setClient("");
    setEmail("");
    setCompany("");
    setService("");
    setAmount("");
    setDate(todayShortDate());
    setDue(twoWeeksShortDate());
    setStatus("Pending");
    setApiError("");
    setModal(true);
  }

  function openEdit(row: Invoice) {
    setEditing(row);
    setClient(row.client);
    setEmail(row.email);
    setCompany(row.company || "");
    setService(row.service);
    setAmount(String(row.amount));
    setDate(row.date);
    setDue(row.due);
    setStatus(row.status);
    setApiError("");
    setModal(true);
  }

  function pickExistingCustomer(customerIdStr: string) {
    const idNum = Number(customerIdStr);
    const match = customers.find((c) => c.id === idNum);
    if (!match) return;
    setClient(match.name);
    setEmail(match.email);
    setCompany(match.company);
  }

  async function saveInvoice(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setApiError("");
    setNotice("");
    setSaving(true);
    const url = editing ? `/api/invoices/${editing.id}` : "/api/invoices";
    let response: Response;
    try {
      response = await fetch(url, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client,
          email,
          company,
          service,
          amount: Number(amount),
          date,
          due,
          status,
        }),
      });
    } catch {
      setApiError("Could not connect to the invoice database.");
      setSaving(false);
      return;
    }
    setSaving(false);
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      setApiError(result?.error || "Could not save this invoice.");
      return;
    }
    const saved: Invoice = await response.json();
    setRows((current) =>
      editing ? current.map((row) => (row.id === editing.id ? saved : row)) : [saved, ...current]
    );
    setNotice(editing ? `Updated invoice ${saved.id}.` : `Created invoice ${saved.id}.`);
    setModal(false);
  }

  async function remove(row: Invoice) {
    if (!window.confirm(`Delete invoice ${row.id} for ${row.client}?`)) return;
    setApiError("");
    setNotice("");
    let response: Response;
    try {
      response = await fetch(`/api/invoices/${row.id}`, { method: "DELETE" });
    } catch {
      setApiError("Could not connect to the invoice database.");
      return;
    }
    if (!response.ok) {
      setApiError("Could not delete this invoice.");
      return;
    }
    setRows((current) => current.filter((item) => item.id !== row.id));
    setSelectedIds((current) => current.filter((id) => id !== row.id));
    setNotice(`Deleted invoice ${row.id}.`);
  }

  async function sendInvoiceByEmail(row: Invoice) {
    setApiError("");
    setNotice("");
    setSendingId(row.id);
    try {
      const response = await fetch(`/api/invoices/${row.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        setApiError(result?.error || "Could not send invoice email.");
        return;
      }
      setNotice(
        `Sent ${row.id} to ${result.recipient} via ${result.mode === "sandbox" ? "local test mailbox" : "SMTP"}.`
      );
    } catch {
      setApiError("Could not reach the mail service.");
    } finally {
      setSendingId(null);
    }
  }

  async function runBulkAction(action: "delete" | "status", nextStatus?: InvoiceStatus) {
    if (selectedIds.length === 0) return;
    if (
      action === "delete" &&
      !window.confirm(`Delete ${selectedIds.length} selected invoice(s)?`)
    ) {
      return;
    }
    setApiError("");
    setNotice("");
    const response = await fetch("/api/invoices/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ids: selectedIds, status: nextStatus }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      setApiError(result?.error || "Bulk action failed.");
      return;
    }
    if (action === "delete") {
      setRows((current) => current.filter((item) => !selectedIds.includes(item.id)));
      setNotice(`Deleted ${result.count} invoice(s).`);
    } else if (nextStatus) {
      setRows((current) =>
        current.map((item) =>
          selectedIds.includes(item.id) ? { ...item, status: nextStatus } : item
        )
      );
      setNotice(`Marked ${result.count} invoice(s) as ${nextStatus}.`);
    }
    setSelectedIds([]);
  }

  function toggleSelectAll() {
    if (allPageSelected) {
      const pageIds = new Set(paginated.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => !pageIds.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...paginated.map((r) => r.id)]);
      setSelectedIds(Array.from(merged));
    }
  }

  function toggleRow(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  const startIndex = filtered.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0;
  const endIndex = Math.min(currentPage * PAGE_SIZE, filtered.length);

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR BUSINESS, IN ORDER</div>
          <h1>
            Invoices <span className="heading-count">{rows.length}</span>
          </h1>
          <p>Create, track, send, and manage your client invoices.</p>
        </div>
        <button className="button button-dark" onClick={openCreate}>
          <span className="button-plus">＋</span> Create invoice
        </button>
      </div>

      {loading && (
        <div className="database-notice">Loading invoices from SQLite…</div>
      )}
      {apiError && (
        <div className="database-notice error-banner" role="alert">
          {apiError}
        </div>
      )}
      {notice && (
        <div className="database-notice" role="status">
          {notice}
        </div>
      )}

      <section className="stat-grid invoice-summary">
        <article className="stat-card">
          <div className="stat-top">
            <span>Total outstanding</span>
            <span className="stat-icon stat-orange">◷</span>
          </div>
          <div className="stat-number">
            {money(
              rows
                .filter((r) => r.status !== "Paid")
                .reduce((sum, r) => sum + r.amount, 0)
            )}
          </div>
          <div className="stat-foot">
            <span className="trend-neutral">
              {rows.filter((r) => r.status !== "Paid").length} invoices
            </span>
            <span>need attention</span>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Paid total</span>
            <span className="stat-icon stat-lime">✓</span>
          </div>
          <div className="stat-number">
            {money(
              rows
                .filter((r) => r.status === "Paid")
                .reduce((sum, r) => sum + r.amount, 0)
            )}
          </div>
          <div className="stat-foot">
            <span className="trend-up">
              {rows.filter((r) => r.status === "Paid").length} settled
            </span>
            <span>across workspace</span>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Average invoice</span>
            <span className="stat-icon stat-violet">↗</span>
          </div>
          <div className="stat-number">
            {money(
              rows.length
                ? Math.round(rows.reduce((sum, r) => sum + r.amount, 0) / rows.length)
                : 0
            )}
          </div>
          <div className="stat-foot">
            <span className="trend-neutral">Across all invoices</span>
          </div>
        </article>
      </section>

      <section className="panel invoice-panel">
        <div className="invoice-toolbar">
          <div className="invoice-tabs">
            {["All invoices", "Pending", "Paid", "Overdue"].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setFilter(tab);
                  setPage(1);
                }}
                className={filter === tab ? "selected" : ""}
              >
                {tab}
                <span>
                  {tab === "All invoices"
                    ? rows.length
                    : rows.filter((r) => r.status === tab).length}
                </span>
              </button>
            ))}
          </div>
          <div className="table-tools">
            <label className="search-box">
              <span>⌕</span>
              <input
                aria-label="Search invoices"
                placeholder="Search invoices..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <button
              type="button"
              className="outline-button filter-button"
              onClick={() => {
                setFilter(filter === "All invoices" ? "Pending" : "All invoices");
                setPage(1);
              }}
            >
              ☷ <span>{filter === "All invoices" ? "Pending" : "All"}</span>
            </button>
          </div>
        </div>

        {selectedIds.length > 0 && (
          <div className="bulk-bar">
            <span>
              <b>{selectedIds.length}</b> selected
            </span>
            <div className="bulk-actions">
              <button
                type="button"
                className="outline-button"
                onClick={() => runBulkAction("status", "Paid")}
              >
                Mark Paid
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => runBulkAction("status", "Pending")}
              >
                Mark Pending
              </button>
              <button
                type="button"
                className="outline-button"
                onClick={() => runBulkAction("status", "Overdue")}
              >
                Mark Overdue
              </button>
              <button
                type="button"
                className="outline-button danger-outline"
                onClick={() => runBulkAction("delete")}
              >
                Delete
              </button>
            </div>
          </div>
        )}

        <div className="table-wrap">
          <table className="data-table invoice-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all invoices"
                    checked={allPageSelected}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th>INVOICE</th>
                <th>CLIENT</th>
                <th>SERVICE</th>
                <th>DATE</th>
                <th>DUE DATE</th>
                <th>AMOUNT</th>
                <th>STATUS</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {paginated.map((row, i) => (
                <tr key={row.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${row.id}`}
                      checked={selectedIds.includes(row.id)}
                      onChange={() => toggleRow(row.id)}
                    />
                  </td>
                  <td>
                    <b className="invoice-id">{row.id}</b>
                  </td>
                  <td>
                    <div className="customer-cell">
                      <i
                        className={`mini-avatar ${["peach", "lavender", "mint", "blue"][i % 4]}`}
                      >
                        {row.client
                          .split(" ")
                          .filter(Boolean)
                          .map((n) => n[0])
                          .join("")
                          .slice(0, 2)
                          .toUpperCase()}
                      </i>
                      <span>
                        <b>{row.client}</b>
                        <small>{row.email}</small>
                      </span>
                    </div>
                  </td>
                  <td className="muted-cell">{row.service}</td>
                  <td className="muted-cell">{row.date}</td>
                  <td className="muted-cell">{row.due}</td>
                  <td className="amount-cell">{money(row.amount)}</td>
                  <td>
                    <span className={`status-pill ${row.status.toLowerCase()}`}>
                      <i />
                      {row.status}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions visible-actions">
                      <button
                        type="button"
                        onClick={() => sendInvoiceByEmail(row)}
                        disabled={sendingId === row.id}
                        aria-label={`Email ${row.id}`}
                        title="Send invoice by email"
                      >
                        {sendingId === row.id ? "…" : "✉"}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        aria-label={`Edit ${row.id}`}
                        title="Edit"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(row)}
                        aria-label={`Delete ${row.id}`}
                        title="Delete"
                      >
                        ×
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && filtered.length === 0 && (
            <div className="empty-state">
              <span>⌕</span>
              <b>No invoices found</b>
              <p>Try a different search or create a new invoice.</p>
            </div>
          )}
        </div>

        <div className="table-pagination">
          <span>
            Showing <b>{startIndex}–{endIndex}</b> of <b>{filtered.length}</b> invoices
          </span>
          <div>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ← Previous
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next →
            </button>
          </div>
        </div>
      </section>

      <div className="dashboard-footer">
        <span>© 2026 ACME Finance</span>
        <span>Invoice records live in SQLite. ✳</span>
      </div>

      {modal && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal(false);
          }}
        >
          <section
            className="invoice-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => setModal(false)}
              aria-label="Close"
            >
              ×
            </button>
            <div className="eyebrow">
              {editing ? "MAKE A CHANGE" : "GET PAID FOR GOOD WORK"}
            </div>
            <h2 id="modal-title">{editing ? `Edit ${editing.id}` : "New invoice"}</h2>
            <p>Fill in the details below. You can update these anytime.</p>
            <form onSubmit={saveInvoice}>
              {!editing && customers.length > 0 && (
                <>
                  <label htmlFor="customer-preset">Select existing customer (optional)</label>
                  <select
                    id="customer-preset"
                    defaultValue=""
                    onChange={(e) => pickExistingCustomer(e.target.value)}
                  >
                    <option value="">Choose a customer to auto-fill…</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.email})
                      </option>
                    ))}
                  </select>
                </>
              )}
              <div className="form-two-col">
                <div>
                  <label htmlFor="client">Client name</label>
                  <input
                    id="client"
                    value={client}
                    onChange={(e) => setClient(e.target.value)}
                    placeholder="e.g. Olivia Rhye"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="company">Company</label>
                  <input
                    id="company"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="e.g. Olivia Rhye Co."
                  />
                </div>
              </div>
              <label htmlFor="client-email">Client email</label>
              <input
                id="client-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
              />
              <label htmlFor="service">What’s it for?</label>
              <input
                id="service"
                value={service}
                onChange={(e) => setService(e.target.value)}
                placeholder="e.g. Brand identity"
                required
              />
              <div className="form-two-col">
                <div>
                  <label htmlFor="amount">Amount (USD)</label>
                  <input
                    id="amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="status">Status</label>
                  <select
                    id="status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
                  >
                    <option value="Pending">Pending</option>
                    <option value="Paid">Paid</option>
                    <option value="Overdue">Overdue</option>
                  </select>
                </div>
              </div>
              <div className="form-two-col">
                <div>
                  <label htmlFor="issue-date">Issue date</label>
                  <input
                    id="issue-date"
                    type="text"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    placeholder="e.g. Dec 08, 2026"
                  />
                </div>
                <div>
                  <label htmlFor="due">Due date</label>
                  <input
                    id="due"
                    type="text"
                    value={due}
                    onChange={(e) => setDue(e.target.value)}
                    placeholder="e.g. Dec 22, 2026"
                  />
                </div>
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="outline-button"
                  onClick={() => setModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button button-dark"
                  disabled={saving}
                >
                  {saving ? "Saving…" : editing ? "Save changes" : "Create invoice"}{" "}
                  <span>↗</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
