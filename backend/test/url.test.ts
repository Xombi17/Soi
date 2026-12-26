import { afterEach, describe, expect, it, vi } from "vitest";

import { rpcUrl } from "@/lib/chain/settings";
import { isLocalHost, isSecureUrl, requireSecureUrl, secureEnvUrl } from "@/lib/url";

afterEach(() => vi.unstubAllEnvs());

describe("backend URL security", () => {
  it("recognizes local hosts and secure URLs", () => {
    for (const host of ["localhost", "127.0.0.1", "::1", "[::1]", "LOCALHOST"]) expect(isLocalHost(host)).toBe(true);
    for (const host of ["example.com", "localhost.evil.com", "127.0.0.2"]) expect(isLocalHost(host)).toBe(false);

    expect(isSecureUrl("https://api.example.com/path")).toBe(true);
    expect(isSecureUrl("http://localhost:3001")).toBe(true);
    expect(isSecureUrl("http://127.0.0.1:8545")).toBe(true);
    expect(isSecureUrl("http://api.example.com")).toBe(false);
    expect(isSecureUrl("http://localhost.evil.com")).toBe(false);
    expect(isSecureUrl("wss://api.example.com")).toBe(false);
    expect(isSecureUrl("not a url")).toBe(false);
    expect(isSecureUrl("http://localhost", false)).toBe(false);
  });

  it("rejects non-local http without echoing the value", () => {
    for (const bad of ["", "http://rpc.secret-key.example", "wss://secret.invalid"]) {
      expect(() => requireSecureUrl("RPC_URL", bad)).toThrow("RPC_URL must be an https:// URL");
      try {
        requireSecureUrl("RPC_URL", bad);
      } catch (error) {
        expect((error as Error).message).not.toContain("secret");
      }
    }
  });

  it("uses HTTPS defaults and validates env overrides", () => {
    vi.stubEnv("OPTIMISM_RPC_URL", "https://rpc.example");
    expect(rpcUrl("OPTIMISM_RPC_URL")).toBe("https://rpc.example");
    vi.stubEnv("OPTIMISM_RPC_URL", "http://rpc.example");
    expect(() => rpcUrl("OPTIMISM_RPC_URL")).toThrow("OPTIMISM_RPC_URL must be an https:// URL");
    vi.stubEnv("OPTIMISM_RPC_URL", "http://localhost:8545");
    expect(rpcUrl("OPTIMISM_RPC_URL")).toBe("http://localhost:8545");

    vi.stubEnv("BRIDGE_RPC_URL", "");
    expect(secureEnvUrl("BRIDGE_RPC_URL", "https://sepolia.optimism.io")).toBe("https://sepolia.optimism.io");
    vi.stubEnv("BRIDGE_RPC_URL", "http://rpc.example");
    expect(() => secureEnvUrl("BRIDGE_RPC_URL", "https://sepolia.optimism.io")).toThrow("BRIDGE_RPC_URL must be an https:// URL");
  });
});
