import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const PREFIX = "enc:v1:";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

/** Local mock/test mode only; live/production requires a real DATA_ENCRYPTION_KEY. */
const DEV_KEY = createHash("sha256").update("soi-local-mock-only-encryption-key").digest();

function liveEncryptionRequired(): boolean {
  return process.env.CHAIN_MODE === "live"
    || process.env.BOOKING_MODE === "live"
    || process.env.VERCEL_ENV === "production";
}

function parseKey(raw: string): Buffer {
  const value = raw.trim();
  if (!value) throw new Error("DATA_ENCRYPTION_KEY is required");
  const key = /^[0-9a-fA-F]{64}$/.test(value) ? Buffer.from(value, "hex") : Buffer.from(value, "base64");
  if (key.length !== KEY_BYTES) throw new Error("DATA_ENCRYPTION_KEY must decode to 32 bytes");
  return key;
}

function encryptionKey(): Buffer {
  const raw = process.env.DATA_ENCRYPTION_KEY;
  if (raw?.trim()) return parseKey(raw);
  if (liveEncryptionRequired()) throw new Error("DATA_ENCRYPTION_KEY is required in live/production");
  return DEV_KEY;
}

export function isEncrypted(value: string): boolean {
  return value.startsWith(PREFIX);
}

/**
 * AES-256-GCM with a random IV and context as AAD. The context binds ciphertext to one field.
 * JSON-encoding the string first preserves lone surrogates and every JavaScript code unit.
 */
export function encryptText(plaintext: string, context: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const enc = Buffer.concat([cipher.update(JSON.stringify(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${enc.toString("base64url")}`;
}

export function decryptText(envelope: string, context: string): string {
  if (!envelope.startsWith(PREFIX)) throw new Error("stored value is not encrypted");
  const parts = envelope.slice(PREFIX.length).split(":");
  if (parts.length !== 3) throw new Error("invalid encrypted value");
  try {
    const iv = Buffer.from(parts[0]!, "base64url");
    const tag = Buffer.from(parts[1]!, "base64url");
    const data = Buffer.from(parts[2]!, "base64url");
    if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new Error("invalid encrypted value");
    const decipher = createDecipheriv(ALGORITHM, encryptionKey(), iv);
    decipher.setAAD(Buffer.from(context, "utf8"));
    decipher.setAuthTag(tag);
    const decoded: unknown = JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8"));
    if (typeof decoded !== "string") throw new Error("invalid plaintext");
    return decoded;
  } catch {
    throw new Error("could not decrypt stored data");
  }
}
