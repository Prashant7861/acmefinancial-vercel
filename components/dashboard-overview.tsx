"use client";

import Link from "next/link";
import { useState } from "react";
import type { DashboardSummary, InvoiceRecord } from "@/lib/db";

const money = (amount: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);

const wholeMoney = (amount: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);

const tones = ["peach", "lavender", "mint", "blue", "rose", "gold"];

function buildChartPaths(series: { collected: number; outstanding: number }[]) {
  const width = 640;
  const height = 220;
  const maxVal = Math.max(
    1000,
    ...series.map((p) => Math.max(p.collected, p.outstanding))
  );
  const stepX = series.length > 1 ? width / (series.length - 1) : width;

  const toPoints = (values: number[]) =>
    values.map((val, idx) => {
      const x = Math.round(idx * stepX);
      const y = Math.round(height - 18 - (val / maxVal) * (height - 38));
      return { x, y };
    });

  const smoothLine = (pts: { x: number; y: number }[]) => {
    if (pts.length === 0) return "";
    if (pts.length === 1) return `M0 ${pts[0].y} L${width} ${pts[0].y}`;
    return pts.reduce((path, pt, idx, arr) => {
      if (idx === 0) return `M${pt.x} ${pt.y}`;
      const prev = arr[idx - 1];
      const cx = Math.round((prev.x + pt.x) / 2);
      return `${path} C${cx} ${prev.y} ${cx} ${pt.y} ${pt.x} ${pt.y}`;
    }, "");
  };

  const collectedPts = toPoints(series.map((s) => s.collected));
  const outstandingPts = toPoints(series.map((s) => s.outstanding));

  const collectedLine = smoothLine(collectedPts);
  const collectedArea = `${collectedLine} L${width} ${height} L0 ${height}Z`;
  const outstandingLine = smoothLine(outstandingPts);

  return { collectedLine, collectedArea, outstandingLine, maxVal };
}

export default function DashboardOverview({
  userName,
  todayLabel,
  initialSummary,
}: {
  userName: string;
  todayLabel: string;
  initialSummary: DashboardSummary;
}) {
  const [summary, setSummary] = useState<DashboardSummary>(initialSummary);
  const [months, setMonths] = useState("6");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const firstName = userName.trim().split(/\s+/)[0] || userName;
  const { collectedLine, collectedArea, outstandingLine, maxVal } = buildChartPaths(
    summary.monthlySeries
  );

  async function handlePeriodChange(nextMonths: string) {
    setMonths(nextMonths);
    const res = await fetch(`/api/dashboard?months=${nextMonths}`);
    if (res.ok) {
      setSummary(await res.json());
    }
  }

  async function markInvoicePaid(invoice: InvoiceRecord) {
    setUpdatingId(invoice.id);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "Paid" }),
      });
      if (res.ok) {
        const refreshed = await fetch(`/api/dashboard?months=${months}`);
        if (refreshed.ok) {
          setSummary(await refreshed.json());
        }
      }
    } finally {
      setUpdatingId(null);
    }
  }

  const totalCollectedFormatted = money(summary.totalCollected);
  const [dollars, cents] = totalCollectedFormatted.split(".");

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{todayLabel}</div>
          <h1>
            Good day, {firstName} <span>✳</span>
          </h1>
          <p>Here’s what’s happening with your business today.</p>
        </div>
        <Link href="/dashboard/invoices?new=1" className="button button-dark">
          <span className="button-plus">＋</span> Create invoice
        </Link>
      </div>

      <section className="stat-grid">
        <article className="stat-card">
          <div className="stat-top">
            <span>Total collected</span>
            <span className="stat-icon stat-lime">↗</span>
          </div>
          <div className="stat-number">
            {dollars}
            <span>.{cents ?? "00"}</span>
          </div>
          <div className="stat-foot">
            <span className="trend-up">{summary.collectionRate}%</span>
            <span>collection rate</span>
          </div>
          <div className="sparkline lime-spark">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Outstanding</span>
            <span className="stat-icon stat-orange">◷</span>
          </div>
          <div className="stat-number">
            {wholeMoney(summary.outstandingAmount)}
            <span>.00</span>
          </div>
          <div className="stat-foot">
            <span className="trend-neutral">{summary.outstandingCount} invoices</span>
            <span>awaiting payment</span>
          </div>
          <div className="sparkline orange-spark">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Paid invoices</span>
            <span className="stat-icon stat-violet">✓</span>
          </div>
          <div className="stat-number">
            {summary.paidCount}
            <span> of {summary.totalInvoices}</span>
          </div>
          <div className="stat-foot">
            <span className="trend-up">{summary.overdueCount} overdue</span>
            <span>across workspace</span>
          </div>
          <div className="sparkline violet-spark">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </article>
        <article className="stat-card">
          <div className="stat-top">
            <span>Customers &amp; mail</span>
            <span className="stat-icon stat-blue">♧</span>
          </div>
          <div className="stat-number">
            {summary.activeCustomers}
            <span> people</span>
          </div>
          <div className="stat-foot">
            <Link href="/dashboard/mailbox" className="trend-up">
              {summary.unreadMailCount} unread mail
            </Link>
            <span>· {summary.configuredMailAccounts} inbox</span>
          </div>
          <div className="sparkline blue-spark">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </article>
      </section>

      <section className="overview-grid">
        <article className="panel revenue-panel">
          <div className="panel-heading">
            <div>
              <h2>Revenue over time</h2>
              <p>Live collected and outstanding totals from your invoices</p>
            </div>
            <select
              aria-label="Chart period"
              value={months}
              onChange={(e) => handlePeriodChange(e.target.value)}
            >
              <option value="6">Last 6 months</option>
              <option value="12">Last 12 months</option>
            </select>
          </div>
          <div className="chart-legend">
            <span>
              <i className="legend-dot lime-dot" />
              Collected
            </span>
            <span>
              <i className="legend-dot gray-dot" />
              Outstanding
            </span>
          </div>
          <div className="dashboard-chart">
            <div className="chart-axis">
              <span>{wholeMoney(maxVal)}</span>
              <span>{wholeMoney(Math.round((maxVal * 2) / 3))}</span>
              <span>{wholeMoney(Math.round(maxVal / 3))}</span>
              <span>$0</span>
            </div>
            <div className="chart-plot">
              <div className="chart-gridlines">
                <i />
                <i />
                <i />
                <i />
              </div>
              <svg
                viewBox="0 0 640 220"
                preserveAspectRatio="none"
                aria-label="Revenue chart"
              >
                <defs>
                  <linearGradient id="revenueFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#c8e665" stopOpacity=".3" />
                    <stop offset="100%" stopColor="#c8e665" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={collectedArea} fill="url(#revenueFill)" />
                <path
                  d={outstandingLine}
                  fill="none"
                  stroke="#d5d8ce"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                  strokeLinecap="round"
                />
                <path
                  d={collectedLine}
                  fill="none"
                  stroke="#9dbd24"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
              <div className="chart-labels">
                {summary.monthlySeries.map((pt, idx) => (
                  <span key={`${pt.label}-${idx}`}>{pt.label}</span>
                ))}
              </div>
            </div>
          </div>
        </article>

        <article className="panel due-panel">
          <div className="panel-heading">
            <div>
              <h2>Coming up</h2>
              <p>Payments to keep an eye on</p>
            </div>
            <Link href="/dashboard/invoices" className="outline-button">
              Manage
            </Link>
          </div>
          <div className="due-total">
            <b>{wholeMoney(summary.outstandingAmount)}</b>
            <span>across {summary.outstandingCount} invoices</span>
          </div>
          <div className="due-progress">
            <i style={{ width: `${summary.collectionRate}%` }} />
          </div>
          <div className="due-labels">
            <span>Collected share</span>
            <b>{summary.collectionRate}%</b>
          </div>
          <div className="due-list">
            {summary.upcomingInvoices.length === 0 ? (
              <div className="due-empty">All invoices are settled!</div>
            ) : (
              summary.upcomingInvoices.map((inv, idx) => (
                <div key={inv.id}>
                  <span
                    className={`due-date ${inv.status === "Overdue" ? "red-date" : ""}`}
                  >
                    {inv.status === "Overdue" ? "OVERDUE" : inv.due.slice(0, 6).toUpperCase()}
                  </span>
                  <span className="due-person">
                    <i className={`mini-avatar ${tones[idx % tones.length]}`}>
                      {inv.client
                        .split(" ")
                        .filter(Boolean)
                        .map((n) => n[0])
                        .join("")
                        .slice(0, 2)
                        .toUpperCase()}
                    </i>
                    <b>{inv.client}</b>
                  </span>
                  <b>{wholeMoney(inv.amount)}</b>
                </div>
              ))
            )}
          </div>
          <Link href="/dashboard/invoices" className="full-link">
            View all invoices <span>→</span>
          </Link>
        </article>
      </section>

      <section className="panel recent-panel">
        <div className="panel-heading">
          <div>
            <h2>Recent invoices</h2>
            <p>A quick look at your latest activity</p>
          </div>
          <Link href="/dashboard/invoices" className="outline-button">
            View all
          </Link>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>CLIENT</th>
                <th>INVOICE</th>
                <th>DATE</th>
                <th>AMOUNT</th>
                <th>STATUS</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {summary.recentInvoices.map((row, i) => (
                <tr key={row.id}>
                  <td>
                    <div className="customer-cell">
                      <i className={`mini-avatar ${tones[i % tones.length]}`}>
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
                        <small>{row.company || row.email}</small>
                      </span>
                    </div>
                  </td>
                  <td className="muted-cell">{row.id}</td>
                  <td className="muted-cell">{row.date}</td>
                  <td className="amount-cell">{money(row.amount)}</td>
                  <td>
                    <span className={`status-pill ${row.status.toLowerCase()}`}>
                      <i />
                      {row.status}
                    </span>
                  </td>
                  <td>
                    <div className="row-actions visible-actions">
                      {row.status !== "Paid" && (
                        <button
                          type="button"
                          onClick={() => markInvoicePaid(row)}
                          disabled={updatingId === row.id}
                          title="Mark as paid"
                          aria-label={`Mark ${row.id} as paid`}
                        >
                          {updatingId === row.id ? "…" : "✓"}
                        </button>
                      )}
                      <Link
                        href="/dashboard/invoices"
                        className="row-action-link"
                        title="Open in invoices"
                        aria-label={`Open ${row.id} in invoices`}
                      >
                        ↗
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="dashboard-footer">
        <span>© 2026 ACME Finance</span>
        <span>Keep making good things. ✳</span>
      </div>
    </>
  );
}
