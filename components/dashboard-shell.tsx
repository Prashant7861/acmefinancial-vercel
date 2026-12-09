"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

const navigation = [
  { label: "Overview", href: "/dashboard", icon: "◫" },
  { label: "Invoices", href: "/dashboard/invoices", icon: "▤" },
  { label: "Customers", href: "/dashboard/customers", icon: "♧" },
  { label: "Mailbox", href: "/dashboard/mailbox", icon: "✉" },
];

type User = { name: string; email: string; twoFactorEnabled: boolean };

export default function DashboardShell({
  children,
  user,
}: {
  children: React.ReactNode;
  user: User;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: liveSession } = authClient.useSession();
  const [menuOpen, setMenuOpen] = useState(false);

  const liveUser = liveSession?.user as
    | ({ twoFactorEnabled?: boolean } & Record<string, unknown>)
    | undefined;
  const twoFactorEnabled = liveUser
    ? Boolean(liveUser.twoFactorEnabled)
    : user.twoFactorEnabled;

  useEffect(() => {
    if (!twoFactorEnabled && pathname !== "/dashboard/security") {
      router.replace("/dashboard/security");
    }
  }, [twoFactorEnabled, pathname, router]);

  async function signOut() {
    await authClient.signOut();
    router.push("/");
    router.refresh();
  }

  const title = pathname.endsWith("invoices")
    ? "Invoices"
    : pathname.endsWith("customers")
      ? "Customers"
      : pathname.endsWith("mailbox")
        ? "Mailbox"
        : pathname.endsWith("security")
          ? "Security"
          : "Overview";

  return (
    <div className="dashboard-app">
      <aside className="sidebar">
        <Link href="/dashboard" className="brand side-brand">
          <span className="brand-mark">a</span> acme
        </Link>
        <div className="workspace-switch">
          <div className="workspace-icon">A</div>
          <div>
            <b>Acme Studio</b>
            <small>Finance workspace</small>
          </div>
          <span className="switch-chevron">⌄</span>
        </div>
        <div className="side-label">WORKSPACE</div>
        <nav className="side-nav">
          {navigation.map((item) => (
            <Link
              key={item.href}
              href={twoFactorEnabled ? item.href : "/dashboard/security"}
              aria-disabled={!twoFactorEnabled}
              title={
                twoFactorEnabled
                  ? item.label
                  : "Complete authenticator setup on Security to unlock"
              }
              className={`side-link ${pathname === item.href ? "active" : ""} ${
                !twoFactorEnabled ? "locked-link" : ""
              }`}
            >
              <span className="side-icon">{item.icon}</span>
              {item.label}
              {!twoFactorEnabled && <span className="side-lock">🔒</span>}
            </Link>
          ))}
          <Link
            href="/dashboard/security"
            className={`side-link ${pathname === "/dashboard/security" ? "active" : ""}`}
          >
            <span className="side-icon">⌑</span>Security
          </Link>
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="help-icon">✳</span>
            <b>Security matters</b>
            <p>Your authenticator protects this workspace.</p>
            <Link href="/dashboard/security">Manage security ↗</Link>
          </div>
          <div className="profile-menu-wrap">
            {menuOpen && (
              <div className="profile-popover" role="menu">
                <Link
                  href="/dashboard/security"
                  onClick={() => setMenuOpen(false)}
                  role="menuitem"
                >
                  Security &amp; MFA
                </Link>
                <Link
                  href="/dashboard/mailbox"
                  onClick={() => setMenuOpen(false)}
                  role="menuitem"
                >
                  IMAP &amp; SMTP Mail
                </Link>
                <button type="button" onClick={signOut} role="menuitem">
                  Sign out
                </button>
              </div>
            )}
            <button
              type="button"
              className="profile-row"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
            >
              <span className="profile-avatar">{user.name.slice(0, 1).toUpperCase()}</span>
              <span className="profile-copy">
                <b>{user.name}</b>
                <small>{user.email}</small>
              </span>
              <span className="profile-menu">···</span>
            </button>
          </div>
        </div>
      </aside>
      <div className="dashboard-main">
        <header className="dash-topbar">
          <div className="mobile-brand">
            <span className="brand-mark">a</span> acme
          </div>
          <div className="breadcrumb">
            <span>Workspace</span>
            <i>/</i>
            <b>{title}</b>
          </div>
          <div className="topbar-actions">
            <span className="topbar-date">
              {twoFactorEnabled ? "MFA Protected" : "MFA Setup Pending"}
            </span>
            <button type="button" className="outline-button mobile-signout" onClick={signOut}>
              Sign out
            </button>
          </div>
        </header>
        <main className="dash-content">{children}</main>
      </div>
    </div>
  );
}
