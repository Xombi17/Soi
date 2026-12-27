import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keccak256, stringToBytes } from "viem";

import { bookingTerms, createBooking, readEvidence } from "@/lib/booking";
import { getAccountStore, getBookingStore, getStore } from "@/lib/store";

import { createFakeUpstash } from "./fake-upstash";

// Stubbed to use a mixed-case contract that a test can replace, and because the live client needs
// settings of its own.
const chain = vi.hoisted(() => ({ treasury: { chainId: 10, contract: "" } }));
vi.mock("@/lib/chain", () => ({ getChain: () => chain }));

const DEPLOYED = `0x${"AbCd".repeat(10)}`;
const CONTRACT = `0x${"abcd".repeat(10)}`;
const SELLER = "0x000000000000000000000000000000000000dEaD";
const globals = globalThis as {
  ethcmStore?: unknown;
  ethcmBookingStore?: unknown;
  ethcmAccountStore?: unknown;
};

function clearStores() {
  delete globals.ethcmStore;
  delete globals.ethcmBookingStore;
  delete globals.ethcmAccountStore;
}

function env(mode: string, url: string, token: string, booking = "") {
  vi.stubEnv("CHAIN_MODE", mode);
  vi.stubEnv("BOOKING_MODE", booking);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", url);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", token);
}

let fake: ReturnType<typeof createFakeUpstash>;

beforeEach(() => {
  clearStores();
  chain.treasury = { chainId: 10, contract: DEPLOYED };
  fake = createFakeUpstash(() => 1000);
  vi.stubGlobal("fetch", fake.fetch);
});

afterEach(() => {
  clearStores();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const keysSent = () => fake.commands.map((c) => (c[0] === "eval" ? c[3] : c[1]));

describe("getStore", () => {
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

      expect(keysSent()).toEqual([
        key,
        key,
        `${mode}:10:${CONTRACT}:n`,
        key,
      ]);
    },
  );

  it("lets the tUSD treasury go on with the USDC treasury's records", async () => {
    env("live", "https://redis.test", "token");
    chain.treasury = { chainId: 11155420, contract: "0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0" };
    await getStore().set("order", "old");
    clearStores();
    chain.treasury = { chainId: 11155420, contract: "0x023cb527983155E6cC88E36063FDFEef32Ced9e3" };
    expect(await getStore().get("order")).toBe("old");
  });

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

describe("getBookingStore", () => {
  const NEEDS_REDIS = "live mode needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN";

  it.each([
    ["mock", "", "mock"],
    ["mock", "live", "live"],
    ["live", "", "live"],
    ["live", "mock", "mock"],
  ])(
    "with CHAIN_MODE=%s and BOOKING_MODE=%j, puts keys under %s:shared:",
    async (mode, booking, prefix) => {
      env(mode, "https://fake.invalid", "token", booking);
      const store = getBookingStore();

      await store.set("k", "v", { nx: true });
      await store.get("k");
      await store.incr("n");
      await store.releaseLock("k", "v");

      const key = `${prefix}:shared:k`;
      expect(keysSent()).toEqual([key, key, `${prefix}:shared:n`, key]);
    },
  );

  it("still opens terms and evidence after a contract is replaced", async () => {
    env("mock", "https://fake.invalid", "token", "live");
    vi.stubEnv("ALLOWED_QR_OR_WALLETS", SELLER);
    vi.stubEnv("BOOKING_ADDRESS", DEPLOYED);
    const now = () => 1000;
    const base = "http://api.test";
    const { bookingId } = await createBooking(
      { store: getBookingStore(), now },
      { itemRef: "Tour", seller: SELLER, amountUsdc: "1.00", serviceTime: 2000 },
      base,
    );
    const hash = keccak256(stringToBytes("late"));
    await getBookingStore().set(`booking:${bookingId}:evidence:${hash}`, "late");
    await getStore().set("k", "v");

    clearStores();
    chain.treasury = { chainId: 11155420, contract: `0x${"9".repeat(40)}` };
    vi.stubEnv("BOOKING_ADDRESS", `0x${"8".repeat(40)}`);

    await expect(bookingTerms(getBookingStore(), bookingId)).resolves.toContain(bookingId);
    await expect(readEvidence(getBookingStore(), bookingId, hash)).resolves.toMatchObject({
      description: expect.stringContaining("late"),
    });
    expect(await getStore().get("k")).toBeNull();
  });

  it("uses memory when both modes are mock and there is no Redis", async () => {
    env("mock", "", "", "mock");
    await getBookingStore().set("k", "v");
    expect(await getBookingStore().get("k")).toBe("v");
    expect(fake.commands).toEqual([]);
  });

  it.each([
    ["live", ""],
    ["live", "mock"],
    ["mock", "live"],
  ])(
    "refuses, like getStore, to run without Redis with CHAIN_MODE=%s and BOOKING_MODE=%j",
    (mode, booking) => {
      env(mode, "", "", booking);
      expect(() => getStore()).toThrow(NEEDS_REDIS);
      expect(() => getBookingStore()).toThrow(NEEDS_REDIS);
    },
  );

  it.each(["", "live"])(
    "refuses a production deploy without CHAIN_MODE, with BOOKING_MODE=%j",
    (booking) => {
      env("", "https://fake.invalid", "token", booking);
      vi.stubEnv("VERCEL_ENV", "production");
      expect(() => getBookingStore()).toThrow("CHAIN_MODE must be set in production");
    },
  );
});

describe("getAccountStore", () => {
  it.each(["mock", "live"])("puts keys under the Firebase project in %s mode", async (mode) => {
    env(mode, "https://fake.invalid", "token");
    vi.stubEnv("FIREBASE_PROJECT_ID", "soi-test");
    const store = getAccountStore();

    await store.set("k", "v", { nx: true });
    await store.get("k");
    await store.del("k");

    const key = "accounts:soi-test:k";
    expect(keysSent()).toEqual([key, key, key]);
  });

  it("refuses to run live without Redis", () => {
    env("live", "", "");
    expect(() => getAccountStore()).toThrow(/live mode needs UPSTASH_/);
  });

  it("needs the project id before it writes to Redis", () => {
    env("mock", "https://fake.invalid", "token");
    vi.stubEnv("FIREBASE_PROJECT_ID", "");
    expect(() => getAccountStore()).toThrow("FIREBASE_PROJECT_ID must be set");
  });
});
