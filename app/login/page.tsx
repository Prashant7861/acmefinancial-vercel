"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";

type Stage = "credentials" | "emailVerification" | "totp" | "recovery";

export default function LoginPage() {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [stage, setStage] = useState<Stage>("credentials");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [trustDevice, setTrustDevice] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("error")) {
      setError("That email link could not be verified. Request a fresh link and try again.");
    } else if (params.has("verified")) {
      setNotice("Email verified. You can now sign in.");
    }
  }, []);

  useEffect(() => {
    if (!session?.user) return;
    const user = session.user as typeof session.user & { twoFactorEnabled?: boolean };
    router.replace(user.twoFactorEnabled ? "/dashboard" : "/dashboard/security");
  }, [session, router]);

  async function submitCredentials(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (mode === "signUp") {
        const result = await authClient.signUp.email({
          name: name.trim(),
          email: email.trim(),
          password,
          callbackURL: `${window.location.origin}/login?verified=1`,
        });
        if (result.error) {
          setError(result.error.message || "Could not create your account.");
        } else {
          setCode("");
          setStage("emailVerification");
          setNotice(
            "We sent a 6-digit verification code to your email. Enter it below to verify your account."
          );
        }
      } else {
        const result = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (result.error) {
          const message = result.error.message || "Sign-in failed. Check your details and try again.";
          const unverified =
            result.error.code === "EMAIL_NOT_VERIFIED" ||
            message.toLowerCase().includes("verified");
          if (unverified) {
            setCode("");
            setStage("emailVerification");
            setNotice("We sent a 6-digit verification code to your email. Enter it below to continue.");
          } else {
            setError(message);
          }
        } else if ("twoFactorRedirect" in result.data && result.data.twoFactorRedirect) {
          setCode("");
          setStage("totp");
        } else {
          router.push("/dashboard");
        }
      }
    } catch {
      setError("We could not reach the authentication service. Try again shortly.");
    } finally {
      setBusy(false);
    }
  }

  async function resendVerification() {
    if (!email.trim()) {
      setError("Enter your email address first so we know where to send the link.");
      return;
    }
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: email.trim(),
        type: "email-verification",
      });
      if (result.error) {
        setError(result.error.message || "Could not resend verification code.");
      } else {
        setNotice("A new verification code was sent. Check your inbox.");
      }
    } catch {
      setError("Could not reach the email service. Try again shortly.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyEmailCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await authClient.emailOtp.verifyEmail({
        email: email.trim(),
        otp: code.replace(/\s/g, ""),
      });
      if (result.error) {
        setError(result.error.message || "That code was not accepted. Request a new one and try again.");
      } else {
        setStage("credentials");
        setMode("signIn");
        setPassword("");
        setCode("");
        setNotice("Email verified. Sign in with the password you just created.");
      }
    } catch {
      setError("Could not verify the code. Try again shortly.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const cleanCode = code.replace(/\s/g, "");
      const result =
        stage === "recovery"
          ? await authClient.twoFactor.verifyBackupCode({
              code: code.trim(),
              trustDevice,
            })
          : await authClient.twoFactor.verifyTotp({
              code: cleanCode,
              trustDevice,
            });
      if (result.error) {
        setError(
          result.error.message ||
            "That code was not accepted. Try the current code from your authenticator."
        );
      } else {
        router.push("/dashboard");
      }
    } catch {
      setError("Could not verify the code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <Link href="/" className="brand login-brand">
        <span className="brand-mark">a</span> acme
      </Link>
      <div className="login-shell">
        <div className="login-art">
          <div className="login-art-kicker">A CALMER WAY TO RUN THE NUMBERS</div>
          <div className="login-big">
            Good work
            <br />
            deserves a
            <br />
            <em>clear view.</em>
          </div>
          <div className="login-chart">
            <div className="login-chart-head">
              <span>REVENUE</span>
              <b>$48,290</b>
            </div>
            <div className="login-bars">
              {[35, 54, 42, 68, 51, 79, 58, 90, 72, 100, 77, 93].map((h, i) => (
                <i key={i} style={{ height: `${h}%` }} />
              ))}
            </div>
            <div className="chart-months">
              <span>JAN</span>
              <span>APR</span>
              <span>JUL</span>
              <span>OCT</span>
              <span>DEC</span>
            </div>
          </div>
          <div className="login-art-footer">✳ &nbsp; FINANCES, FINALLY IN FOCUS</div>
        </div>
        <div className="login-form-side">
          <div className="login-form-wrap">
            <div className="eyebrow">
              <span className="eyebrow-dot" />
              {stage === "credentials"
                ? mode === "signUp"
                  ? "CREATE YOUR ACCOUNT"
                  : "WELCOME BACK"
                : stage === "emailVerification"
                  ? "VERIFY YOUR EMAIL"
                  : "SECOND STEP"}
            </div>
            {stage === "credentials" ? (
              <>
                <h1>
                  {mode === "signUp" ? (
                    <>
                      A good place
                      <br />
                      to get started.
                    </>
                  ) : (
                    <>
                      Good to see
                      <br />
                      you again.
                    </>
                  )}
                </h1>
                <p className="login-subtitle">
                  {mode === "signUp"
                    ? "Create your ACME account. We’ll send a one-time code to verify your email."
                    : "First time here? Create an account below, then verify your email with a one-time code."}
                </p>
                <form onSubmit={submitCredentials}>
                  {mode === "signUp" && (
                    <>
                      <label htmlFor="name">Your name</label>
                      <input
                        id="name"
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    </>
                  )}
                  <label htmlFor="email">Email address</label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                  <label htmlFor="password">Password</label>
                  <input
                    id="password"
                    type="password"
                    autoComplete={mode === "signUp" ? "new-password" : "current-password"}
                    minLength={mode === "signUp" ? 12 : 1}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  {mode === "signUp" && (
                    <small className="password-hint">Use at least 12 characters.</small>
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
                  <button
                    className="button button-dark button-submit"
                    type="submit"
                    disabled={busy}
                  >
                    {busy ? "Please wait…" : mode === "signUp" ? "Create account" : "Sign in"}
                    <span>↗</span>
                  </button>
                </form>
                {mode === "signIn" && (
                  <Link className="forgot-link" href="/reset-password">
                    Forgot password?
                  </Link>
                )}
                <div className="login-bottom">
                  <span>
                    {mode === "signUp" ? "Already have an account?" : "New around here?"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode(mode === "signUp" ? "signIn" : "signUp");
                      setError("");
                      setNotice("");
                    }}
                  >
                    {mode === "signUp" ? "Sign in" : "Create an account"}
                  </button>
                </div>
              </>
            ) : stage === "emailVerification" ? (
              <>
                <h1>
                  Verify your
                  <br />
                  email address.
                </h1>
                <p className="login-subtitle">
                  Enter the 6-digit code we sent to <strong>{email}</strong>. The code expires in 10 minutes.
                </p>
                <form onSubmit={verifyEmailCode}>
                  <label htmlFor="email-otp-code">Email verification code</label>
                  <input
                    id="email-otp-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    required
                  />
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
                  <button
                    className="button button-dark button-submit"
                    type="submit"
                    disabled={busy}
                  >
                    {busy ? "Checking…" : "Verify email"}
                    <span>↗</span>
                  </button>
                  <button
                    type="button"
                    className="outline-button resend-button"
                    onClick={resendVerification}
                    disabled={busy}
                  >
                    Resend verification code
                  </button>
                </form>
                <div className="login-bottom">
                  <button
                    type="button"
                    onClick={() => {
                      setStage("credentials");
                      setMode("signIn");
                      setCode("");
                      setError("");
                      setNotice("");
                    }}
                  >
                    Back to sign in
                  </button>
                </div>
              </>
            ) : (
              <>
                <h1>
                  {stage === "totp" ? (
                    <>
                      Check your
                      <br />
                      authenticator.
                    </>
                  ) : (
                    <>
                      Use a recovery
                      <br />
                      code.
                    </>
                  )}
                </h1>
                <p className="login-subtitle">
                  {stage === "totp"
                    ? "Enter the current 6-digit code from Google Authenticator or another TOTP app."
                    : "Enter one of the backup codes you saved when setting up your authenticator."}
                </p>
                <form onSubmit={verifyCode}>
                  <label htmlFor="totp-code">
                    {stage === "totp" ? "6-digit code" : "Backup code"}
                  </label>
                  <input
                    id="totp-code"
                    inputMode={stage === "totp" ? "numeric" : "text"}
                    autoComplete="one-time-code"
                    pattern={stage === "totp" ? "[0-9]{6}" : undefined}
                    maxLength={stage === "totp" ? 6 : 32}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                  />
                  <label className="checkbox-inline" htmlFor="trust-device">
                    <input
                      id="trust-device"
                      type="checkbox"
                      checked={trustDevice}
                      onChange={(e) => setTrustDevice(e.target.checked)}
                    />
                    <span>Trust this device for 30 days</span>
                  </label>
                  {error && (
                    <p className="form-error" role="alert">
                      {error}
                    </p>
                  )}
                  <button
                    className="button button-dark button-submit"
                    type="submit"
                    disabled={busy}
                  >
                    {busy ? "Checking…" : "Verify and continue"}
                    <span>↗</span>
                  </button>
                </form>
                <div className="login-bottom">
                  <button
                    type="button"
                    onClick={() => {
                      setStage(stage === "recovery" ? "totp" : "recovery");
                      setCode("");
                      setError("");
                    }}
                  >
                    {stage === "totp" ? "Use a backup code" : "Use authenticator code"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStage("credentials");
                      setCode("");
                      setError("");
                    }}
                  >
                    Back
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="login-legal">
        © 2026 ACME Finance <span>Secure sign-in with authenticator verification.</span>
      </div>
    </main>
  );
}

