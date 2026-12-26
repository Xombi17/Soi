// Several server instances are several mock chains on one store.
import type { Hex } from "@ethcm/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getChain } from "@/lib/chain";
import { createMockChain, type MockChainClient } from "@/lib/chain/mock";
import type { ExpectedPayment } from "@/lib/chain/types";
import { createQuote } from "@/lib/quote";
import { settleOrder } from "@/lib/settle";
import { getStore, type Store } from "@/lib/store";
import { createMemoryStore } from "@/lib/store/memory";
import { createRedisClient, createRedisStore } from "@/lib/store/redis";

import { createFakeUpstash } from "./fake-upstash";
import { DEMO_PROXY, qrPayload } from "./qr-payload";

const word = (digit: string): Hex => `0x${digit.repeat(64)}`;

const NOW = 1_800_000_000;
const now = () => NOW;
const txHash = word("a");
const refHash = word("b");
const payment: ExpectedPayment = {
  orderId: word("1"),
  payer: `0x${"c".repeat(40)}`,
  qrCommitment: word("d"),
  thbSatang: 12050n,
  tokenAmount: 3_400_000n,
};

type Backend = {
  /** What one more instance would open. */
  connect: () => Store;
  fake?: ReturnType<typeof createFakeUpstash>;
};

const backends: [string, () => Backend][] = [
  [
    "memory store",
    () => {
      const store = createMemoryStore({ now });
      return { connect: () => store };
    },
  ],
  [
    "redis store",
    () => {
      const fake = createFakeUpstash(now);
      vi.stubGlobal("fetch", fake.fetch);
      return {
        connect: () =>
          createRedisStore(createRedisClient("https://fake.invalid", "token"), "test:"),
        fake,
      };
    },
  ],
];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const outcomes = (results: PromiseSettledResult<unknown>[]) =>
  results.map((r) => (r.status === "fulfilled" ? "ok" : (r.reason as { code: string }).code));

describe.each(backends)("mock chains sharing a %s", (_, open) => {
  function setup() {
    const backend = open();
    const instance = () => {
      const store = backend.connect();
      return createMockChain({ now, store: () => store });
    };
    return { ...backend, a: instance(), b: instance() };
  }

  const status = async (chain: MockChainClient, orderId = payment.orderId) =>
    (await chain.treasury.getOrder(orderId)).status;

  it("see each other's orders", async () => {
    const { a, b } = setup();
    await a.treasury.verifyPayment(txHash, payment);
    expect(await b.treasury.getOrder(payment.orderId)).toEqual({
      payer: payment.payer,
      tokenAmount: payment.tokenAmount,
      refundableAt: NOW + 600,
      processingAt: 0,
      status: "paid",
    });

    await b.treasury.markProcessing(payment.orderId);
    expect(await a.treasury.getOrder(payment.orderId)).toMatchObject({
      status: "processing",
      processingAt: NOW,
    });

    await a.treasury.recordSettlement(payment.orderId, refHash);
    expect(await status(b)).toBe("settled");
    await expect(b.treasury.verifyPayment(txHash, payment)).resolves.toBeUndefined();
  });

  it("see each other's bookings", async () => {
    const { a, b } = setup();
    const booking = { status: "disputed" as const, disputeId: 2n ** 70n, txHashes: [txHash] };
    await a.setBooking(word("3"), booking);
    expect(await b.booking.getBooking(word("3"))).toStrictEqual(booking);
  });

  it("accept one payment from two racing verifications of it", async () => {
    const { a, b } = setup();
    const results = await Promise.allSettled([
      a.treasury.verifyPayment(txHash, payment),
      b.treasury.verifyPayment(txHash, payment),
    ]);
    expect(outcomes(results)).toEqual(["ok", "ok"]);
    expect(await status(a)).toBe("paid");
  });

  it("let one of two transactions pay an order", async () => {
    const { a, b } = setup();
    const results = await Promise.allSettled([
      a.treasury.verifyPayment(txHash, payment),
      b.treasury.verifyPayment(word("e"), payment),
    ]);
    expect(outcomes(results).sort()).toEqual(["TX_NOT_FOUND", "ok"]);
  });

  it("let one transaction pay one of two orders", async () => {
    const { a, b } = setup();
    const other = { ...payment, orderId: word("2") };
    const results = await Promise.allSettled([
      a.treasury.verifyPayment(txHash, payment),
      b.treasury.verifyPayment(txHash, other),
    ]);
    expect(outcomes(results).sort()).toEqual(["TX_NOT_FOUND", "ok"]);
    expect([await status(a), await status(a, other.orderId)].sort()).toEqual(["none", "paid"]);
  });

  it("give each transition one winner", async () => {
    const { a, b } = setup();
    await a.treasury.verifyPayment(txHash, payment);

    const marks = await Promise.allSettled(
      [a, b, a, b].map((c) => c.treasury.markProcessing(payment.orderId)),
    );
    expect(outcomes(marks).sort()).toEqual(["CHAIN_ERROR", "CHAIN_ERROR", "CHAIN_ERROR", "ok"]);
    expect(await status(b)).toBe("processing");

    const records = await Promise.allSettled(
      [a, b, a, b].map((c) => c.treasury.recordSettlement(payment.orderId, refHash)),
    );
    expect(outcomes(records).sort()).toEqual(["CHAIN_ERROR", "CHAIN_ERROR", "CHAIN_ERROR", "ok"]);
    expect(await status(a)).toBe("settled");
  });

  it("settle once from 10 parallel calls split between two instances", async () => {
    vi.stubEnv("ALLOWED_QR_OR_WALLETS", DEMO_PROXY);
    const backend = open();
    const instances = [0, 1].map(() => {
      const store = backend.connect();
      const chain = createMockChain({ now, store: () => store });
      return { chain, store, now, record: vi.spyOn(chain.treasury, "recordSettlement") };
    });
    const [first, second] = instances as [(typeof instances)[0], (typeof instances)[0]];
    const { quote } = await createQuote(
      { ...first, rate: async () => ({ thbPerUsdc: "33.80", source: "coinbase", spreadBps: 40 }) },
      { qrPayload: qrPayload(), thbAmount: "100", payer: payment.payer },
    );
    const request = { orderId: quote.orderId, txHash };

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => settleOrder(i % 2 ? second : first, request)),
    );
    const after = await Promise.all(instances.map((deps) => settleOrder(deps, request)));

    expect(after.map((r) => [r.status, r.receipt?.ref])).toEqual([
      ["settled", "DEMO-0001"],
      ["settled", "DEMO-0001"],
    ]);
    const refs = [...results, ...after].flatMap((r) => (r.receipt ? [r.receipt.ref] : []));
    expect(new Set(refs)).toEqual(new Set(["DEMO-0001"]));
    expect(await first.store.get("payout:seq")).toBe(1);
    expect(first.record.mock.calls.length + second.record.mock.calls.length).toBe(1);
  });
});

describe("a Redis reply that is lost", () => {
  it.each(["processing", "settled"])(
    "does not cost the caller the %s transition it won",
    async (name) => {
      const fake = createFakeUpstash(now);
      vi.stubGlobal("fetch", fake.fetch);
      const store = createRedisStore(createRedisClient("https://fake.invalid", "token"), "");
      const chain = createMockChain({ now, store: () => store });
      await chain.treasury.verifyPayment(txHash, payment);
      if (name === "settled") await chain.treasury.markProcessing(payment.orderId);

      const claim = `mockchain:order:${payment.orderId}:${name}`;
      const claims = (c: (string | number)[]) => c[0] === "set" && c[1] === claim;
      fake.loseReplyTo(claims);
      await (name === "processing"
        ? chain.treasury.markProcessing(payment.orderId)
        : chain.treasury.recordSettlement(payment.orderId, refHash));

      // Sent twice: the retry was told the key exists.
      expect(fake.commands.filter(claims)).toHaveLength(2);
      expect((await chain.treasury.getOrder(payment.orderId)).status).toBe(name);
    },
  );
});

describe("getChain", () => {
  const globals = globalThis as { ethcmMockChain?: unknown; ethcmStore?: unknown };
  const reset = () => {
    delete globals.ethcmMockChain;
    delete globals.ethcmStore;
  };

  beforeEach(reset);
  afterEach(reset);

  it("keeps the mock's orders in getStore(), where the next instance finds them", async () => {
    await getChain().treasury.verifyPayment(txHash, payment);
    delete globals.ethcmMockChain;
    expect((await getChain().treasury.getOrder(payment.orderId)).status).toBe("paid");
    expect(await getStore().get(`mockchain:order:${payment.orderId}`)).not.toBeNull();
    expect(await getStore().get(`mockchain:tx:${txHash}`)).toBe(payment.orderId);
  });

  it("works when the store is asked for first", async () => {
    const store = getStore();
    await getChain().treasury.verifyPayment(txHash, payment);
    expect(await store.get(`mockchain:order:${payment.orderId}`)).not.toBeNull();
  });
});
