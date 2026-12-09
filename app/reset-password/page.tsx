"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [token, setToken] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const resetToken = params.get("token");
    if (resetToken) setToken(resetToken);
    if (params.get("error")) {
      setError("This reset link is invalid or expired. Request a new one.");
    }
  }, []);

  async function requestReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (result.error) {
        setError("Could not request a reset link. Try again shortly.");
      } else {
        setNotice(
          "If an account exists for that address, a password reset link has been sent."
        );
      }
    } catch {
      setError("Could not reach the email service. Try again shortly.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) {
        setError(result.error.message || "This reset link is invalid or expired.");
      } else {
        setDone(true);
        setNotice(
          "Your password has been updated and older sessions have been revoked. Sign in with your new password and authenticator code."
        );
      }
    } catch {
      setError("Could not update the password. Request a new reset link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <Link href="/" className="brand login-brand">
        <span className="brand-mark">a</span> acme
      </Link>
      <div className="reset-card">
        <div className="eyebrow">
          <span className="eyebrow-dot" /> ACCOUNT RECOVERY
        </div>
        <h1>{token ? "Choose a new password." : "Forgot your password?"}</h1>
        <p>
          {token
            ? "Use a unique password with at least 12 characters."
            : "Weâ€™ll send a one-time reset link if an account matches that email."}
        </p>
        {!done && (
          <form onSubmit={token ? resetPassword : requestReset}>
            {!token && (
              <>
                <label htmlFor="reset-email">Email address</label>
                <input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </>
            )}
            {token && (
              <>
                <label htmlFor="new-password">New password</label>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <label htmlFor="confirm-password">Confirm new password</label>
                <input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </>
            )}
            <button className="button button-dark button-submit" disabled={busy}>
              {busy ? "Please waitâ€¦" : token ? "Update password" : "Send reset link"}
              <span>â†—</span>
            </button>
          </form>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="form-notice" role="status">
            {notice}
          </p>
        )}
        <Link className="reset-back" href="/login">
          â† Back to sign in
        </Link>
      </div>
      <div className="login-legal">
        Â© 2026 ACME Finance <span>Password links expire and can only be used once.</span>
      </div>
    </main>
  );
}

