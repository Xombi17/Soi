import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/health/route";
import { getChain } from "@/lib/chain";

describe("GET /api/health", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([undefined, "mock"])("reports the mock chain for CHAIN_MODE=%j", async (value) => {
    vi.stubEnv("CHAIN_MODE", value);
    const res = GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      chain: 10,
      contract: "0x1111111111111111111111111111111111111111",
      mode: "mock",
    });
  });

  it("says live is not available", async () => {
    vi.stubEnv("CHAIN_MODE", "live");
    const res = GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, chain: 10, contract: null, mode: "live" });
  });

  it("returns an error for an invalid CHAIN_MODE", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("CHAIN_MODE", "banana");
    const res = GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: "CHAIN_ERROR", message: "internal error" },
    });
  });

  it("keeps one mock client, so orders survive between requests", () => {
    vi.stubEnv("CHAIN_MODE", "mock");
    expect(getChain()).toBe(getChain());
  });
});
