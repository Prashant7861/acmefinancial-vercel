"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Customer = {
  id: number;
  name: string;
  email: string;
  company: string;
  phone: string;
  notes: string;
  invoices: number;
  total: number;
  latest: string | null;
};

const PAGE_SIZE = 10;
const money = (amount: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
const tones = ["peach", "lavender", "mint", "blue", "rose", "gold"];

export default function CustomerManager() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  async function loadCustomers() {
    setLoading(true);
    try {
      const response = await fetch("/api/customers");
      if (!response.ok) throw new Error();
      setCustomers(await response.json());
    } catch {
      setError("Could not load customers from the database.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCustomers();
  }, []);

  const visible = useMemo(
    () =>
      customers.filter((row) =>
        `${row.name} ${row.company} ${row.email} ${row.phone}`
          .toLowerCase()
          .includes(query.toLowerCase())
      ),
    [customers, query]
  );

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = visible.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );
  const lifetime = customers.reduce((sum, row) => sum + row.total, 0);

  function openCreate() {
    setEditing(null);
    setName("");
    setEmail("");
    setCompany("");
    setPhone("");
    setNotes("");
    setError("");
    setModalOpen(true);
  }

  function openEdit(row: Customer) {
    setEditing(row);
    setName(row.name);
    setEmail(row.email);
    setCompany(row.company);
    setPhone(row.phone);
    setNotes(row.notes);
    setError("");
    setModalOpen(true);
  }

  async function saveCustomer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const url = editing ? `/api/customers/${editing.id}` : "/api/customers";
      const response = await fetch(url, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, company, phone, notes }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        setError(result?.error || "Could not save customer.");
        return;
      }
      if (editing) {
        setCustomers((current) =>
          current.map((c) => (c.id === editing.id ? result : c))
        );
        setNotice(`Updated ${result.name}.`);
      } else {
        setCustomers((current) =>
          [...current, result].sort((a, b) => a.name.localeCompare(b.name))
        );
        setNotice(`Added ${result.name}.`);
      }
      setModalOpen(false);
    } catch {
      setError("Could not connect to the customer database.");
    } finally {
      setSaving(false);
    }
  }

  async function removeCustomer(row: Customer) {
    setError("");
    setNotice("");
    if (!window.confirm(`Delete customer ${row.name} (${row.email})?`)) return;

    let response = await fetch(`/api/customers/${row.id}`, { method: "DELETE" });
    if (response.status === 409) {
      const payload = await response.json().catch(() => null);
      const confirmCascade = window.confirm(
        `${payload?.error || "This customer has existing invoices."}\n\nDelete ${row.name} AND all ${payload?.invoiceCount ?? ""} associated invoice(s)?`
      );
      if (!confirmCascade) return;
      response = await fetch(`/api/customers/${row.id}?cascade=true`, {
        method: "DELETE",
      });
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      setError(payload?.error || "Could not delete customer.");
      return;
    }
    setCustomers((current) => current.filter((item) => item.id !== row.id));
    setNotice(`Deleted ${row.name}.`);
  }

  const startIndex = visible.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0;
  const endIndex = Math.min(currentPage * PAGE_SIZE, visible.length);

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">GOOD WORK, GOOD PEOPLE</div>
          <h1>
            Customers <span className="heading-count">{customers.length}</span>
          </h1>
          <p>Keep the people behind your projects close.</p>
        </div>
        <button className="button button-dark" onClick={openCreate}>
          <span className="button-plus">＋</span> Add customer
        </button>
      </div>

      {loading && <div className="database-notice">Loading customers from SQLite…</div>}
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

      <section className="stat-grid invoice-summary">
        <article className="stat-card">
          <div className="stat-top">
            <span>All customers</span>
            <span className="stat-icon stat-blue">♧</span>
          </div>
          <div className="stat-number">
            {customers.length}
            <span> people</span>
          </div>
          <div className="stat-foot">
            <span className="trend-neutral">In your database</span>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Customer revenue</span>
            <span className="stat-icon stat-lime">↗</span>
          </div>
          <div className="stat-number">{money(lifetime)}</div>
          <div className="stat-foot">
            <span className="trend-neutral">Across all invoices</span>
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Average value</span>
            <span className="stat-icon stat-violet">✳</span>
          </div>
          <div className="stat-number">
            {money(customers.length ? Math.round(lifetime / customers.length) : 0)}
          </div>
          <div className="stat-foot">
            <span className="trend-neutral">Per customer</span>
          </div>
        </article>
      </section>

      <section className="panel customer-panel">
        <div className="customer-toolbar">
          <div>
            <h2>All customers</h2>
            <p>A little context goes a long way.</p>
          </div>
          <label className="search-box">
            <span>⌕</span>
            <input
              aria-label="Search customers"
              placeholder="Search customers..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>

        <div className="table-wrap">
          <table className="data-table customer-table">
            <thead>
              <tr>
                <th>CUSTOMER</th>
                <th>EMAIL &amp; PHONE</th>
                <th>INVOICES</th>
                <th>ALL-TIME SPEND</th>
                <th>LAST ACTIVE</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {paginated.map((row, i) => (
                <tr key={row.id}>
                  <td>
                    <div className="customer-cell">
                      <i className={`mini-avatar ${tones[i % tones.length]}`}>
                        {row.name
                          .split(" ")
                          .filter(Boolean)
                          .map((n) => n[0])
                          .join("")
                          .slice(0, 2)
                          .toUpperCase()}
                      </i>
                      <span>
                        <b>{row.name}</b>
                        <small>{row.company || "Independent"}</small>
                      </span>
                    </div>
                  </td>
                  <td className="muted-cell">
                    <div>{row.email}</div>
                    {row.phone && <small className="sub-detail">{row.phone}</small>}
                  </td>
                  <td className="muted-cell">{row.invoices} invoices</td>
                  <td className="amount-cell">{money(row.total)}</td>
                  <td className="muted-cell">{row.latest || "New customer"}</td>
                  <td>
                    <div className="row-actions visible-actions">
                      <Link
                        href={`/dashboard/invoices?new=1&client=${encodeURIComponent(
                          row.name
                        )}&email=${encodeURIComponent(row.email)}&company=${encodeURIComponent(
                          row.company
                        )}`}
                        className="row-action-link"
                        title={`New invoice for ${row.name}`}
                        aria-label={`New invoice for ${row.name}`}
                      >
                        ＋
                      </Link>
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        aria-label={`Edit ${row.name}`}
                        title="Edit customer"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        onClick={() => removeCustomer(row)}
                        aria-label={`Delete ${row.name}`}
                        title="Delete customer"
                      >
                        ×
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && visible.length === 0 && (
            <div className="empty-state">
              <span>⌕</span>
              <b>No customers found</b>
              <p>Try searching by name, company, or email, or add a new customer.</p>
            </div>
          )}
        </div>

        <div className="table-pagination">
          <span>
            Showing <b>{startIndex}–{endIndex}</b> of <b>{visible.length}</b> customers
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
        <span>Customer records live in SQLite. ✳</span>
      </div>

      {modalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <section
            className="invoice-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-modal-title"
          >
            <button
              type="button"
              className="modal-close"
              onClick={() => setModalOpen(false)}
              aria-label="Close"
            >
              ×
            </button>
            <div className="eyebrow">
              {editing ? "UPDATE RECORD" : "ADD TO WORKSPACE"}
            </div>
            <h2 id="customer-modal-title">
              {editing ? "Edit customer" : "New customer"}
            </h2>
            <p>Manage customer contact details in your SQLite workspace.</p>
            <form onSubmit={saveCustomer}>
              <label htmlFor="cust-name">Full name</label>
              <input
                id="cust-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Olivia Rhye"
                required
              />
              <label htmlFor="cust-email">Email address</label>
              <input
                id="cust-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
              />
              <div className="form-two-col">
                <div>
                  <label htmlFor="cust-company">Company</label>
                  <input
                    id="cust-company"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="e.g. Olivia Rhye Co."
                  />
                </div>
                <div>
                  <label htmlFor="cust-phone">Phone</label>
                  <input
                    id="cust-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 (555) 000-0000"
                  />
                </div>
              </div>
              <label htmlFor="cust-notes">Notes</label>
              <textarea
                id="cust-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Billing preferences or account context"
              />
              <div className="modal-actions">
                <button
                  type="button"
                  className="outline-button"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button button-dark"
                  disabled={saving}
                >
                  {saving ? "Saving…" : editing ? "Save changes" : "Add customer"}{" "}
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
