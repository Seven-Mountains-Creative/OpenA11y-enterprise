import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Encrypt Plesk credentials at rest (AES-256-GCM).
 * Key = SHA-256(CREDENTIALS_ENCRYPTION_KEY). Never send ciphertext to the browser.
 */
export function encryptSecret(plaintext: string, encryptionKey: string): string {
  const key = createHash("sha256").update(encryptionKey, "utf8").digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${enc.toString("base64url")}`;
}

export function decryptSecret(blob: string, encryptionKey: string): string {
  const parts = blob.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted secret format");
  }
  const key = createHash("sha256").update(encryptionKey, "utf8").digest();
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const data = Buffer.from(parts[3], "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export function requireEncryptionKey(): string {
  const key = process.env.CREDENTIALS_ENCRYPTION_KEY?.trim();
  if (!key || key.length < 32) {
    if ((process.env.NODE_ENV ?? "development") === "production") {
      throw new Error("CREDENTIALS_ENCRYPTION_KEY (min 32 chars) required in production");
    }
    return "dev-only-credentials-encryption-key!!";
  }
  return key;
}
