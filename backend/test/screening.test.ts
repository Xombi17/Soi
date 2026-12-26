import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiException } from "@/lib/errors";
import { assertAddressAllowed, blockedAddressList, isBlockedAddress } from "@/lib/screening";

const A = "0x86c23956e64c9af42df26a83765102da10f0afe1";
const B = "0xdbCe93e3cA6ac5C9ab3d474BFd7cc7e9242C1668";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("simulated demo block list", () => {
  it("parses comma-separated valid addresses and ignores empty or invalid entries", () => {
    const list = blockedAddressList(` ${A} , not-an-address, 0x${B.slice(2).toUpperCase()}, ,0x12 `);
    expect(list).toEqual(new Set([A.toLowerCase(), B.toLowerCase()]));
    expect(blockedAddressList("")).toEqual(new Set());
    expect(blockedAddressList(undefined)).toEqual(new Set());
  });

  it("matches case-insensitively and reads BLOCKED_ADDRESSES from the environment", () => {
    expect(isBlockedAddress(A, A)).toBe(true);
    expect(isBlockedAddress(`0x${A.slice(2).toUpperCase()}`, A)).toBe(true);
    expect(isBlockedAddress(B, A)).toBe(false);
    expect(isBlockedAddress("not-an-address", A)).toBe(false);

    vi.stubEnv("BLOCKED_ADDRESSES", B.toLowerCase());
    expect(isBlockedAddress(B)).toBe(true);
    expect(isBlockedAddress(A)).toBe(false);
  });

  it("throws NOT_ALLOWED 403 for a listed address and allows others", () => {
    vi.stubEnv("BLOCKED_ADDRESSES", A);
    expect(() => assertAddressAllowed(B)).not.toThrow();
    expect(() => assertAddressAllowed(A)).toThrowError(ApiException);
    try {
      assertAddressAllowed(A);
    } catch (error) {
      expect(error).toMatchObject({
        code: "NOT_ALLOWED",
        status: 403,
        message: "This address is on the demo block list",
      });
    }
  });
});
