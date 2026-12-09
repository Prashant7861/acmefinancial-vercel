"use client";

import Link from "next/link";
import QRCode from "react-qr-code";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

type SessionRow = {
  id: string;
  token: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: string | Date;
  expiresAt: string | Date;
};

function extractSecretFromUri(uri: string): string {
  try {
    const parsed = new URL(uri);
    return parsed.searchParams.get("secret") || "";
  } catch {
    return "";
  }
}

export default function AuthenticatorSetup() {
  const router = useRouter();
  const { data: session, isPending, refetch } = authClient.useSession();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [totpUri, setTotpUri] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [managePassword, setManagePassword] = useState("");
  const [revealedUri, setRevealedUri] = useState("");
  const [regeneratedCodes, setRegeneratedCodes] = useState<string[]>([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const isEnabled = Boolean(session?.user.twoFactorEnabled);

  const loadSessions = useCallback(async () => {
    try {
      const result = await authClient.listSessions();
      if (result.data && Array.isArray(result.data)) {
        setSessions(result.data as SessionRow[]);
      }
    } catch {
      // Ignore transient session list errors.
    }
  }, []);

  useEffect(() => {
    if (session?.user) {
      void loadSessions();
    }
  }, [session?.user, loadSessions]);

  async function beginSetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await authClient.twoFactor.enable({
        password,
        method: "totp",
        issuer: "ACME Finance",
      });
      if (result.error) {
        setError(result.error.message || "Could not set up the authenticator. Check your password.");
      } else if (result.data?.method === "totp" && result.data.totpURI) {
        setTotpUri(result.data.totpURI);
        setBackupCodes(result.data.backupCodes);
        setPassword("");
      } else {
        setError("The authenticator setup response was incomplete. Please try again.");
      }
    } catch {
      setError("Could not reach the authentication service. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmSetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await authClient.twoFactor.verifyTotp({
        code: code.replace(/\s/g, ""),
      });
      if (result.error) {
        setError(
          result.error.message ||
            "That code was not accepted. Use the latest code in your authenticator."
        );
      } else {
        await refetch();
        window.location.assign("/dashboard");
      }
    } catch {
      setError("Could not verify the code. Check your device clock and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevealQr() {
    if (!managePassword) {
      setError("Enter your current password to view your authenticator QR code.");
      return;
    }
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await authClient.twoFactor.getTotpUri({ password: managePassword });
      if (res.error) {
        setError(res.error.message || "Could not verify your password.");
      } else if (res.data?.totpURI) {
        setRevealedUri(res.data.totpURI);
        setNotice("Authenticator QR code unlocked for this session view.");
      }
    } catch {
      setError("Could not load authenticator URI.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRegenerateCodes() {
    if (!managePassword) {
      setError("Enter your current password to regenerate backup codes.");
      return;
    }
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await authClient.twoFactor.generateBackupCodes({ password: managePassword });
      if (res.error) {
        setError(res.error.message || "Could not regenerate backup codes.");
      } else if (res.data?.backupCodes) {
        setRegeneratedCodes(res.data.backupCodes);
        setNotice("Generated fresh one-time backup codes. Previous unused codes are now invalid.");
      }
    } catch {
      setError("Could not regenerate backup codes.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableTwoFactor() {
    if (!managePassword) {
      setError("Enter your current password to reset your authenticator.");
      return;
    }
    if (
      !window.confirm(
        "Resetting your authenticator removes your current TOTP key. Workspace pages remain locked until you enroll a new authenticator. Continue?"
      )
    ) {
      return;
    }
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await authClient.twoFactor.disable({ password: managePassword });
      if (res.error) {
        setError(res.error.message || "Could not disable authenticator.");
      } else {
        setManagePassword("");
        setRevealedUri("");
        setRegeneratedCodes([]);
        setTotpUri("");
        setBackupCodes([]);
        setCode("");
        await refetch();
        router.refresh();
        setNotice("Authenticator removed. Complete Step 01 below to enroll a new device.");
      }
    } catch {
      setError("Could not disable authenticator.");
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (newPassword !== confirmNewPassword) {
      setError("New passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const res = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      if (res.error) {
        setError(res.error.message || "Could not update password.");
      } else {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmNewPassword("");
        setNotice("Password updated and all other active sessions were signed out.");
        await loadSessions();
      }
    } catch {
      setError("Could not update password.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeSession(token: string) {
    setError("");
    setNotice("");
    const res = await authClient.revokeSession({ token });
    if (res.error) {
      setError(res.error.message || "Could not revoke session.");
      return;
    }
    setNotice("Session revoked.");
    await loadSessions();
  }

  async function handleRevokeOtherSessions() {
    setError("");
    setNotice("");
    const res = await authClient.revokeOtherSessions();
    if (res.error) {
      setError(res.error.message || "Could not revoke other sessions.");
      return;
    }
    setNotice("Signed out all other active sessions.");
    await loadSessions();
  }

  function copyText(text: string, label: string) {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(text).then(() => {
      setNotice(`${label} copied to clipboard.`);
    });
  }

  if (isPending) {
    return (
      <div className="app-loading">
        <span className="brand-mark">a</span>
        <p>Loading security settings…</p>
      </div>
    );
  }

  const setupSecret = totpUri ? extractSecretFromUri(totpUri) : "";
  const revealedSecret = revealedUri ? extractSecretFromUri(revealedUri) : "";

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">ACCOUNT PROTECTION</div>
          <h1>Authenticator security</h1>
          <p>Use a time-based code to protect your ACME account.</p>
        </div>
        <span className={`status-pill ${isEnabled ? "paid" : "pending"}`}>
          <i />
          {isEnabled ? "Authenticator active" : "Setup required"}
        </span>
      </div>

      {!isEnabled && (
        <div className="database-notice" role="status">
          <b>Authenticator setup required:</b> Overview, Invoices, Customers, and Mailbox are locked
          until you complete Step 01 &amp; Step 02 below.
        </div>
      )}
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

      <section className="panel security-panel">
        {isEnabled ? (
          <>
            <div className="security-complete">
              <div className="security-success-mark">✓</div>
              <div>
                <h2>Your authenticator is active</h2>
                <p>
                  New sign-ins require a current code from your authenticator app. Keep your
                  recovery codes somewhere private and separate from your phone.
                </p>
                <div className="security-action-row">
                  <Link className="outline-button" href="/dashboard">
                    Return to dashboard →
                  </Link>
                  <Link className="outline-button" href="/dashboard/mailbox">
                    Open mailbox →
                  </Link>
                </div>
              </div>
            </div>

            <div className="security-divider" />
            <h2>Manage authenticator &amp; recovery codes</h2>
            <p className="security-description">
              Confirm your password to reveal the enrollment QR code for a backup device, regenerate
              one-time recovery codes, or reset your authenticator.
            </p>
            <div className="security-form">
              <label htmlFor="manage-password">Current password</label>
              <input
                id="manage-password"
                type="password"
                autoComplete="current-password"
                value={managePassword}
                onChange={(e) => setManagePassword(e.target.value)}
                placeholder="Enter current password"
              />
              <div className="security-inline-buttons">
                <button
                  type="button"
                  className="outline-button"
                  onClick={handleRevealQr}
                  disabled={busy}
                >
                  Show QR code
                </button>
                <button
                  type="button"
                  className="outline-button"
                  onClick={handleRegenerateCodes}
                  disabled={busy}
                >
                  New backup codes
                </button>
                <button
                  type="button"
                  className="outline-button danger-outline"
                  onClick={handleDisableTwoFactor}
                  disabled={busy}
                >
                  Reset MFA
                </button>
              </div>
            </div>

            {revealedUri && (
              <div className="totp-enrollment">
                <div className="qr-card">
                  <QRCode value={revealedUri} size={160} bgColor="#ffffff" fgColor="#20251a" />
                </div>
                <div className="totp-instructions">
                  <b>Authenticator key</b>
                  <p className="security-description">
                    Scan with a backup authenticator app or copy the manual key below.
                  </p>
                  {revealedSecret && (
                    <div className="secret-copy-row">
                      <code>{revealedSecret}</code>
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => copyText(revealedSecret, "Setup key")}
                      >
                        Copy key
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {regeneratedCodes.length > 0 && (
              <div className="backup-codes">
                <div className="backup-codes-head">
                  <b>New recovery codes</b>
                  <button
                    type="button"
                    className="outline-button"
                    onClick={() => copyText(regeneratedCodes.join("\n"), "Backup codes")}
                  >
                    Copy all
                  </button>
                </div>
                <p>Each code works once if you lose access to your authenticator.</p>
                <div>
                  {regeneratedCodes.map((backup) => (
                    <code key={backup}>{backup}</code>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : !totpUri ? (
          <>
            <div className="security-step">01</div>
            <h2>Connect an authenticator app</h2>
            <p className="security-description">
              Google Authenticator and other apps that support TOTP work here. Confirm your password
              to create a private setup key.
            </p>
            <form className="security-form" onSubmit={beginSetup}>
              <label htmlFor="current-password">Current password</label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                minLength={12}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button className="button button-dark" type="submit" disabled={busy}>
                {busy ? "Preparing…" : "Set up authenticator"}
                <span>↗</span>
              </button>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
            </form>
          </>
        ) : (
          <>
            <div className="security-step">02</div>
            <h2>Scan and verify</h2>
            <p className="security-description">
              Scan this code in Google Authenticator, then enter the 6-digit code it gives you.
              The QR code is rendered on this device.
            </p>
            <div className="totp-enrollment">
              <div className="qr-card">
                <QRCode value={totpUri} size={188} bgColor="#ffffff" fgColor="#20251a" />
              </div>
              <div className="totp-instructions">
                <b>Before you continue</b>
                <ol>
                  <li>Open your authenticator app.</li>
                  <li>Add an account and scan the QR code.</li>
                  <li>Enter the current 6-digit code below.</li>
                </ol>
                {setupSecret && (
                  <div className="secret-copy-row">
                    <code>{setupSecret}</code>
                    <button
                      type="button"
                      className="outline-button"
                      onClick={() => copyText(setupSecret, "Setup key")}
                    >
                      Copy key
                    </button>
                  </div>
                )}
              </div>
            </div>
            {backupCodes.length > 0 && (
              <div className="backup-codes">
                <div className="backup-codes-head">
                  <b>Save these recovery codes now</b>
                  <button
                    type="button"
                    className="outline-button"
                    onClick={() => copyText(backupCodes.join("\n"), "Backup codes")}
                  >
                    Copy all
                  </button>
                </div>
                <p>
                  Each code works once if you lose access to your authenticator. They will not be
                  shown again.
                </p>
                <div>
                  {backupCodes.map((backup) => (
                    <code key={backup}>{backup}</code>
                  ))}
                </div>
              </div>
            )}
            <form className="security-form verify-totp-form" onSubmit={confirmSetup}>
              <label htmlFor="setup-code">Authenticator code</label>
              <input
                id="setup-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
              <button className="button button-dark" type="submit" disabled={busy}>
                {busy ? "Verifying…" : "Verify and finish"}
                <span>↗</span>
              </button>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
            </form>
          </>
        )}
      </section>

      <div className="security-grid">
        <section className="panel security-panel">
          <h2>Update password</h2>
          <p className="security-description">
            Passwords require at least 12 characters and are hashed with Argon2id. Changing your
            password signs out other devices.
          </p>
          <form className="security-stack-form" onSubmit={handleChangePassword}>
            <label htmlFor="pw-current">Current password</label>
            <input
              id="pw-current"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <label htmlFor="pw-new">New password</label>
            <input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            <label htmlFor="pw-confirm">Confirm new password</label>
            <input
              id="pw-confirm"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              required
            />
            <button className="button button-dark" type="submit" disabled={busy}>
              Change password
            </button>
          </form>
        </section>

        <section className="panel security-panel">
          <div className="panel-heading">
            <div>
              <h2>Active sessions</h2>
              <p>Devices currently signed in to your workspace</p>
            </div>
            {sessions.length > 1 && (
              <button
                type="button"
                className="outline-button"
                onClick={handleRevokeOtherSessions}
              >
                Sign out others
              </button>
            )}
          </div>
          <div className="session-list">
            {sessions.length === 0 ? (
              <p className="security-description">No active sessions listed.</p>
            ) : (
              sessions.map((item) => {
                const isCurrent = item.token === session?.session.token;
                return (
                  <div key={item.id} className="session-item">
                    <div>
                      <b>
                        {isCurrent ? "Current browser session" : "Signed-in device"}
                        {isCurrent && <span className="status-pill paid">Current</span>}
                      </b>
                      <small>
                        {item.ipAddress || "Local"} ·{" "}
                        {item.userAgent ? item.userAgent.slice(0, 56) : "Web browser"}
                      </small>
                    </div>
                    {!isCurrent && (
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => handleRevokeSession(item.token)}
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      <div className="dashboard-footer">
        <span>Account security</span>
        <span>Recovery codes are one-time use. ✳</span>
      </div>
    </>
  );
}
