import { betterAuth } from "better-auth";
import { emailOTP, twoFactor } from "better-auth/plugins";
import { hash, verify, type Options } from "@node-rs/argon2";
import nodemailer from "nodemailer";
import { db } from "@/lib/db";

const production = process.env.NODE_ENV === "production";
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
const appUrl = process.env.BETTER_AUTH_URL || "http://localhost:3000";
const appOrigin = new URL(appUrl).origin;
const databaseUrl =
  process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL;
const isLocalOrigin =
  appUrl.startsWith("http://localhost") || appUrl.startsWith("http://127.0.0.1");
const secret = process.env.BETTER_AUTH_SECRET;
const developmentBaseUrl = {
  allowedHosts: (
    process.env.BETTER_AUTH_ALLOWED_HOSTS ||
    "localhost:3000,127.0.0.1:3000,192.168.*.*:3000,10.*.*.*:3000,172.*.*.*:3000"
  )
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean),
  protocol: "http" as const,
  fallback: appUrl,
};

if (production && !isBuildPhase && (!secret || secret.length < 32)) {
  throw new Error("Set BETTER_AUTH_SECRET to a random value of at least 32 characters.");
}
if (production && !isBuildPhase && !databaseUrl) {
  throw new Error("Set DATABASE_URL to your Neon Postgres connection string.");
}
if (production && !isBuildPhase && !isLocalOrigin && !appUrl.startsWith("https://")) {
  throw new Error("Set BETTER_AUTH_URL to the public HTTPS origin in production.");
}
if (
  production &&
  !isBuildPhase &&
  !isLocalOrigin &&
  (!process.env.SMTP_HOST ||
    !process.env.SMTP_USER ||
    !process.env.SMTP_PASS ||
    !process.env.SMTP_FROM)
) {
  throw new Error(
    "Configure SMTP_HOST, SMTP_USER, SMTP_PASS, and SMTP_FROM for production email delivery."
  );
}

function normalizeGmailAppPassword(host: string, rawPassword: string): string {
  const trimmed = rawPassword.trim();
  if (
    host.toLowerCase().endsWith(".gmail.com") &&
    /^[a-zA-Z0-9]{4}(?:\s+[a-zA-Z0-9]{4}){3}$/.test(trimmed)
  ) {
    return trimmed.replace(/\s+/g, "");
  }
  return rawPassword;
}

function getMailer() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: normalizeGmailAppPassword(process.env.SMTP_HOST, process.env.SMTP_PASS),
    },
  });
}

const argonOptions: Options = {
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4,
  outputLen: 32,
  algorithm: 2,
};

async function hashPassword(password: string) {
  return hash(password, argonOptions);
}

async function verifyPassword(data: { password: string; hash: string }) {
  return verify(data.hash, data.password, argonOptions);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendAuthEmail(to: string, subject: string, url: string, ctaLabel: string) {
  const mailer = getMailer();
  const fromAddress = process.env.SMTP_FROM || process.env.SMTP_USER;
  if (mailer && fromAddress) {
    const safeUrl = escapeHtml(url);
    try {
      await mailer.sendMail({
        from: fromAddress,
        to,
        subject,
        text: `Use this one-time link to continue: ${url}\n\nIf you did not request this, you can ignore this message.`,
        html: `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e9ebe5;border-radius:10px;background:#fbfcf8;color:#1d211c;">
        <p style="font-size:12px;letter-spacing:1.4px;font-weight:700;color:#718d12;margin:0 0 12px;">ACME FINANCE</p>
        <h2 style="margin:0 0 12px;font-size:20px;">${escapeHtml(subject)}</h2>
        <p style="font-size:14px;line-height:1.6;color:#555c4c;margin:0 0 20px;">Use the button below to continue. This one-time link expires automatically.</p>
        <a href="${safeUrl}" style="display:inline-block;padding:12px 18px;border-radius:8px;background:#242820;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;">${escapeHtml(ctaLabel)}</a>
        <p style="font-size:11px;color:#858a80;margin:20px 0 0;">If you did not request this, you can safely ignore this email.</p>
      </div>`,
      });
      return;
    } catch (error) {
      console.error("[auth email error] SMTP delivery failed:", error);
      if (process.env.NODE_ENV !== "production") {
        console.info(`[local email preview fallback] ${subject} -> ${to}: ${url}`);
        return;
      }
      throw error;
    } finally {
      mailer.close();
    }
  }
  if (process.env.NODE_ENV !== "production" || isLocalOrigin) {
    console.info(`[local email preview] ${subject} -> ${to}: ${url}`);
    return;
  }
  throw new Error("Email delivery is not configured.");
}

async function sendAuthOtp(to: string, subject: string, otp: string) {
  const mailer = getMailer();
  const fromAddress = process.env.SMTP_FROM || process.env.SMTP_USER;
  if (!mailer || !fromAddress) {
    throw new Error("Email delivery is not configured.");
  }
  try {
    await mailer.sendMail({
      from: fromAddress,
      to,
      subject,
      text: `Your ACME Finance verification code is ${otp}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
      html: `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e9ebe5;border-radius:10px;background:#fbfcf8;color:#1d211c;"><p style="font-size:12px;letter-spacing:1.4px;font-weight:700;color:#718d12;margin:0 0 12px;">ACME FINANCE</p><h2 style="margin:0 0 12px;font-size:20px;">${escapeHtml(subject)}</h2><p style="font-size:14px;line-height:1.6;color:#555c4c;margin:0 0 12px;">Enter this one-time code to verify your email address:</p><p style="font-size:30px;letter-spacing:8px;font-weight:700;margin:0 0 16px;">${escapeHtml(otp)}</p><p style="font-size:11px;color:#858a80;margin:0;">The code expires in 10 minutes. If you did not request this, you can ignore this email.</p></div>`,
    });
  } catch (error) {
    console.error("[auth email error] OTP delivery failed:", error);
    throw error;
  } finally {
    mailer.close();
  }
}

export const auth = betterAuth({
  appName: "ACME Finance",
  baseURL: production ? appUrl : developmentBaseUrl,
  secret: secret || "local-development-only-secret-change-before-deploying",
  ...(production ? { trustedOrigins: [appOrigin] } : {}),
  database: db,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    password: { hash: hashPassword, verify: verifyPassword },
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendAuthEmail(user.email, "Reset your ACME Finance password", url, "Reset password");
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: false,
    expiresIn: 60 * 60,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAuthEmail(user.email, "Verify your ACME Finance email", url, "Verify email");
    },
  },
  rateLimit: { enabled: true },
  plugins: [
    emailOTP({
      overrideDefaultEmailVerification: true,
      sendVerificationOnSignUp: true,
      expiresIn: 600,
      async sendVerificationOTP({ email, otp, type }) {
        const subject =
          type === "email-verification"
            ? "Verify your ACME Finance email"
            : type === "sign-in"
              ? "Your ACME Finance sign-in code"
              : type === "forget-password"
                ? "Your ACME Finance password reset code"
                : "Your ACME Finance verification code";
        await sendAuthOtp(email, subject, otp);
      },
    }),
    twoFactor({ issuer: "ACME Finance" }),
  ],
});

