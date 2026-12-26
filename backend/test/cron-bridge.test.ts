import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/cron/bridge/route";

afterEach(() => {
  vi.unstubAllEnvs();
  delete (globalThis as { ethcmStore?: unknown }).ethcmStore;
});

const call = (headers: Record<string, string> = {}) =>
  GET(new Request("http://test/api/cron/bridge", { headers }), undefined);

describe("GET /api/cron/bridge", () => {
  it("is hidden while CRON_SECRET is unset", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await call();
    expect(res.status).toBe(404);
  });

  it("refuses a missing or wrong bearer", async () => {
    vi.stubEnv("CRON_SECRET", "cron-secret-value");
    for (const headers of [{}, { authorization: "Bearer wrong" }] as Record<string, string>[]) {
      const res = await call(headers);
      expect(res.status).toBe(403);
    }
  });

  it("fails as CHAIN_ERROR when the payout wallet is not configured", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("CRON_SECRET", "cron-secret-value");
    vi.stubEnv("OPERATOR_KEY", "");
    const res = await call({ authorization: "Bearer cron-secret-value" });
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: { code: "CHAIN_ERROR" } });
    vi.restoreAllMocks();
  });
});
