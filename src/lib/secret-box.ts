import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const MIN_KEY_LENGTH = 32;

export function deriveKey(raw: string): Buffer {
  if (raw.length < MIN_KEY_LENGTH) throw new Error(`Encryption key must be at least ${MIN_KEY_LENGTH} characters`);
  return createHash("sha256").update(raw).digest();
}

/** AES-256-GCM. `context` is authenticated, so ciphertext can't be moved to another provider's row. */
export function seal(plain: string, key: Buffer, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(".");
}

export function open(sealed: string, key: Buffer, context: string): string {
  const [version, iv, tag, data] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Unrecognized ciphertext");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), { authTagLength: 16 })
    .setAAD(Buffer.from(context))
    .setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
