import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const FALLBACK_DEV_SECRET = "local-development-only-secret-change-before-deploying";

function deriveKey(): Buffer {
  const rawSecret = process.env.BETTER_AUTH_SECRET || FALLBACK_DEV_SECRET;
  return crypto.scryptSync(rawSecret, "acme-finance-mail-key-v1", 32);
}

/** Encrypt a sensitive credential string with AES-256-GCM. */
export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, deriveKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

/** Decrypt an AES-256-GCM secret produced by encryptSecret. */
export function decryptSecret(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted credential format.");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    deriveKey(),
    Buffer.from(ivB64, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

