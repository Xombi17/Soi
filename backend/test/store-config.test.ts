import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getStore } from "@/lib/store";

import { createFakeUpstash } from "./fake-upstash";

// Stubbed to use a mixed-case contract, and because the live client needs settings of its own.
vi.mock("@/lib/chain", () => ({
  getChain: () => ({ treasury: { chainId: 10, contract: `0x${"AbCd".repeat(10)}` } }),
}));

const CONTRACT = `0x${"abcd".repeat(10)}`;
const globals = globalThis as { ethcmStore?: unknown };

function env(mode: string, url: string, token: string) {
  vi.stubEnv("CHAIN_MODE", mode);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", url);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", token);
}

describe("getStore", () => {
  let fake: ReturnType<typeof createFakeUpstash>;

  beforeEach(() => {
    delete globals.ethcmStore;
    fake = createFakeUpstash(() => 1000);
    vi.stubGlobal("fetch", fake.fetch);
  });

  afterEach(() => {
    delete globals.ethcmStore;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each(["mock", "live"])(
    "keeps everything in Redis in %s mode, under a mode, chain and contract prefix",
    async (mode) => {
      env(mode, "https://fake.invalid", "token");
      const store = getStore();
      const key = `${mode}:10:${CONTRACT}:k`;

      await store.set("k", "v", { nx: true });
      await store.get("k");
      await store.incr("n");
      await store.releaseLock("k", "v");

      expect(fake.commands.map((c) => (c[0] === "eval" ? c[3] : c[1]))).toEqual([
        key,
        key,
        `${mode}:10:${CONTRACT}:n`,
        key,
      ]);
    },
  );

  it("uses memory in mock mode with neither variable", async () => {
    env("mock", "", "");
    await getStore().set("k", "v");
    expect(await getStore().get("k")).toBe("v");
    expect(fake.commands).toEqual([]);
  });

  it("refuses to run live without Redis", () => {
    env("live", "", "");
    expect(() => getStore()).toThrow(/live mode needs UPSTASH_/);
  });

  it.each([
    ["mock", "https://fake.invalid", ""],
    ["mock", "", "token"],
    ["live", "https://fake.invalid", ""],
    ["live", "", "token"],
  ])("refuses one variable without the other (%s, %j, %j)", (mode, url, token) => {
    env(mode, url, token);
    expect(() => getStore()).toThrow(/set both/);
  });

  it("does not repeat a wrong URL back", () => {
    env("mock", "rediss://default:hunter2@db.example:6379", "token");
    expect(() => getStore()).toThrow(
      expect.objectContaining({ message: "UPSTASH_REDIS_REST_URL is not a valid https URL" }),
    );
  });
});
