import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as postBooking } from "@/app/api/booking/route";
import { getChain } from "@/lib/chain";
import { chainMode } from "@/lib/env";
import { getStore } from "@/lib/store";

describe("chainMode", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    [undefined, "mock"],
    ["", "mock"],
    ["mock", "mock"],
    ["live", "live"],
  ])("reads CHAIN_MODE=%j as %s", (value, expected) => {
    vi.stubEnv("VERCEL_ENV", undefined);
    vi.stubEnv("CHAIN_MODE", value);
    expect(chainMode()).toBe(expected);
  });

  it.each([undefined, ""])("throws in production when CHAIN_MODE is %j", (value) => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("CHAIN_MODE", value);
    expect(() => chainMode()).toThrow(/CHAIN_MODE must be set/);
  });

  it.each(["mock", "live"])("takes an explicit %s in production", (mode) => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("CHAIN_MODE", mode);
    expect(chainMode()).toBe(mode);
  });

  it.each(["preview", "development"])("still defaults to mock on a %s deploy", (deploy) => {
    vi.stubEnv("VERCEL_ENV", deploy);
    vi.stubEnv("CHAIN_MODE", undefined);
    expect(chainMode()).toBe("mock");
  });

  it.each(["LIVE", "off", " mock"])("throws on %j", (value) => {
    vi.stubEnv("CHAIN_MODE", value);
    expect(() => chainMode()).toThrow(/CHAIN_MODE/);
  });
});

describe("production with CHAIN_MODE unset", () => {
  beforeEach(() => {
    delete (globalThis as { ethcmStore?: unknown }).ethcmStore;
    vi.stubEnv("CHAIN_MODE", undefined);
    vi.stubEnv("VERCEL_ENV", "production");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("gives out neither a chain nor a store", () => {
    expect(() => getChain()).toThrow(/CHAIN_MODE/);
    expect(() => getStore()).toThrow(/CHAIN_MODE/);
  });

  it("fails a route that only uses the store", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await postBooking(
      new Request("http://test/api", { method: "POST", body: "{}" }),
      undefined,
    );
    expect(res.status).toBe(500);
  });
});
