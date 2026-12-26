import { afterEach, describe, expect, it, vi } from "vitest";

import { decryptText, encryptText, isEncrypted } from "@/lib/crypto";

const KEY_B64 = Buffer.alloc(32, 7).toString("base64");
const KEY_HEX = Buffer.alloc(32, 9).toString("hex");
const OTHER_KEY = Buffer.alloc(32, 11).toString("base64");

afterEach(() => vi.unstubAllEnvs());

describe("application-level field encryption", () => {
  it("round-trips text with AES-256-GCM and hides the plaintext", () => {
    vi.stubEnv("DATA_ENCRYPTION_KEY", KEY_B64);
    const context = "booking:0xabc:evidence:0xdef";
    const plaintext = "The guide never came. My passport number is X1234567.";
    const enc = encryptText(plaintext, context);
    expect(isEncrypted(enc)).toBe(true);
    expect(enc).not.toContain("passport");
    expect(enc).not.toContain("guide");
    expect(decryptText(enc, context)).toBe(plaintext);
    // A fresh IV means the same plaintext encrypts differently each time.
    expect(encryptText(plaintext, context)).not.toBe(enc);
    expect(decryptText(encryptText("", context), context)).toBe("");
  });

  it("accepts a 64-hex key as well as base64", () => {
    vi.stubEnv("DATA_ENCRYPTION_KEY", KEY_HEX);
    const enc = encryptText("ข้อความทดสอบ", "account:u:name");
    expect(decryptText(enc, "account:u:name")).toBe("ข้อความทดสอบ");
  });

  it("binds ciphertext to its context and rejects tampering", () => {
    vi.stubEnv("DATA_ENCRYPTION_KEY", KEY_B64);
    const enc = encryptText("secret", "account:a:name");
    expect(() => decryptText(enc, "account:b:name")).toThrow("could not decrypt stored data");
    const parts = enc.split(":");
    const tampered = [...parts];
    const data = Buffer.from(parts[3]!, "base64url");
    data[0] = data[0]! ^ 1;
    tampered[3] = data.toString("base64url");
    expect(() => decryptText(tampered.join(":"), "account:a:name")).toThrow("could not decrypt stored data");
    expect(() => decryptText("plain text", "account:a:name")).toThrow("stored value is not encrypted");
    expect(() => decryptText("enc:v1:bad", "account:a:name")).toThrow("invalid encrypted value");
  });

  it("fails when the key is wrong or malformed in live mode", () => {
    vi.stubEnv("DATA_ENCRYPTION_KEY", KEY_B64);
    const enc = encryptText("secret", "ctx");
    vi.stubEnv("DATA_ENCRYPTION_KEY", OTHER_KEY);
    expect(() => decryptText(enc, "ctx")).toThrow("could not decrypt stored data");
    vi.stubEnv("DATA_ENCRYPTION_KEY", "too-short");
    expect(() => encryptText("secret", "ctx")).toThrow("DATA_ENCRYPTION_KEY must decode to 32 bytes");
  });

  it("requires DATA_ENCRYPTION_KEY in live/production", () => {
    vi.stubEnv("DATA_ENCRYPTION_KEY", "");
    vi.stubEnv("CHAIN_MODE", "mock");
    vi.stubEnv("BOOKING_MODE", "mock");
    vi.stubEnv("VERCEL_ENV", "");
    expect(isEncrypted(encryptText("local mock", "ctx"))).toBe(true);

    vi.stubEnv("CHAIN_MODE", "live");
    expect(() => encryptText("secret", "ctx")).toThrow("DATA_ENCRYPTION_KEY is required in live/production");
    vi.stubEnv("CHAIN_MODE", "mock");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(() => encryptText("secret", "ctx")).toThrow("DATA_ENCRYPTION_KEY is required in live/production");
  });
});
