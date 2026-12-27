import type { Hex, QuoteResponse, SettleResponse } from "@ethcm/api";
import { keccak256, toHex, zeroHash } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/order/[id]/route";
import { POST as postQuote } from "@/app/api/quote/route";
import { POST as postSettle } from "@/app/api/settle/route";
import type { ChainClient, ChainOrderStatus, TreasuryClient } from "@/lib/chain";
import { createMockChain } from "@/lib/chain/mock";
import { ApiException } from "@/lib/errors";
import { createQuote, ORDER_TTL_SECONDS } from "@/lib/quote";
import { orderStatus, type SettleDeps, settleOrder } from "@/lib/settle";
import type { Store } from "@/lib/store";
import { createMemoryStore } from "@/lib/store/memory";
import { createRedisClient, createRedisStore } from "@/lib/store/redis";

import { createFakeUpstash } from "./fake-upstash";

import { DEMO_PROXY, qrPayload } from "./qr-payload";

const PAYER = "0x000000000000000000000000000000000000dEaD";
const TX: Hex = `0x${"ab".repeat(32)}`;
const OTHER_TX: Hex = `0x${"cd".repeat(32)}`;

const refHash = (ref: string) => keccak256(toHex(ref));

async function setup({ persistentChain = false } = {}) {
  const clock = { t: 1_800_000_000 };
  const now = () => clock.t;
  const chainTime = now();
  const chain = createMockChain({ now: persistentChain ? () => chainTime : now });
  const store = createMemoryStore({ now });
  const deps: SettleDeps = { chain, store, now };

  const newOrder = async () => {
    const res = await createQuote(
      { ...deps, rate: async () => ({ thbPerUsdc: "33.80", source: "coinbase", spreadBps: 40 }) },
      { qrPayload: qrPayload(), thbAmount: "100", payer: PAYER },
    );
    return res.quote;
  };
  const quote = await newOrder();
  const orderId = quote.orderId;

  const mark = vi.spyOn(chain.treasury, "markProcessing");
  const record = vi.spyOn(chain.treasury, "recordSettlement");

  return {
    clock,
    chain,
    store,
    deps,
    quote,
    orderId,
    newOrder,
    mark,
    record,
    settle: (over: Partial<SettleDeps> = {}, txHash: Hex = TX) =>
      settleOrder({ ...deps, ...over }, { orderId, txHash }),
    payout: () => store.get<{ ref: string; transRefHash: Hex }>(`payout:${orderId}`),
    status: async () => (await chain.treasury.getOrder(orderId)).status,
  };
}

/** The same chain with some treasury methods replaced. */
function withTreasury(chain: ChainClient, over: Partial<TreasuryClient>): ChainClient {
  return { ...chain, treasury: { ...chain.treasury, ...over } };
}

/** A chain whose order can be refunded behind the backend's back. */
function refundable(chain: ChainClient) {
  const state = { refunded: false };
  const wrapped = withTreasury(chain, {
    getOrder: async (id) => {
      const order = await chain.treasury.getOrder(id);
      return state.refunded ? { ...order, status: "refunded" as ChainOrderStatus } : order;
    },
    recordSettlement: async (id, hash) => {
      if (state.refunded) throw new ApiException("CHAIN_ERROR", "reverted");
      return chain.treasury.recordSettlement(id, hash);
    },
  });
  return { state, chain: wrapped };
}

const crash = () => new Error("crash");

beforeEach(() => {
  vi.stubEnv("ALLOWED_QR_OR_WALLETS", DEMO_PROXY);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("settleOrder", () => {
  it("settles a paid order and returns the receipt", async () => {
    const t = await setup();
    const res = await t.settle();

    expect(res).toEqual({
      status: "settled",
      receipt: {
        ref: "DEMO-0001",
        thb: "100.00",
        usdc: "2.970415",
        rate: "33.80",
        txHash: TX,
        transRefHash: refHash("DEMO-0001"),
      },
    });
    expect(t.mark).toHaveBeenCalledTimes(1);
    expect(t.record).toHaveBeenCalledExactlyOnceWith(t.orderId, refHash("DEMO-0001"));
    expect(await t.store.get(`order:${t.orderId}:processingTx`)).toBe(
      await t.mark.mock.results[0]!.value,
    );
    expect(await t.store.get(`order:${t.orderId}:settlementTx`)).toBe(
      await t.record.mock.results[0]!.value,
    );
    expect(await t.store.get(`order:${t.orderId}:settle`)).toBeNull();
  });

  it("numbers the refs in sequence", async () => {
    const t = await setup();
    await t.settle();
    const { orderId } = await t.newOrder();
    const res = await settleOrder(t.deps, { orderId, txHash: OTHER_TX });
    expect(res.receipt?.ref).toBe("DEMO-0002");
  });

  it("gives one payout and one ref for 10 parallel calls", async () => {
    const t = await setup();
    const results = await Promise.all(Array.from({ length: 10 }, () => t.settle()));

    const refs = results.flatMap((r) => (r.receipt ? [r.receipt.ref] : []));
    expect(new Set(refs)).toEqual(new Set(["DEMO-0001"]));
    expect(results.every((r) => r.status !== "refunded")).toBe(true);
    expect(t.record).toHaveBeenCalledTimes(1);
    expect(await t.store.get("payout:seq")).toBe(1);
    expect((await t.settle()).receipt?.ref).toBe("DEMO-0001");
  });

  it("gives the same answer when called again", async () => {
    const t = await setup();
    const first = await t.settle();
    expect(await t.settle()).toEqual(first);
    expect(t.mark).toHaveBeenCalledTimes(1);
    expect(t.record).toHaveBeenCalledTimes(1);
    expect(await t.store.get("payout:seq")).toBe(1);
  });

  it("treats an upper-cased order id as the same order", async () => {
    const t = await setup();
    await t.settle();
    const orderId = `0x${t.orderId.slice(2).toUpperCase()}` as Hex;
    const res = await settleOrder(t.deps, { orderId, txHash: TX });
    expect(res.receipt?.ref).toBe("DEMO-0001");
    expect(await t.store.get("payout:seq")).toBe(1);
  });

  // As when a lock outlives its 150 s: the payout record alone must hold the line. The slow
  // worker reads "no payout yet", a second one settles the order, then the first carries on.
  it("keeps the first ref when a second worker gets past the lock", async () => {
    const t = await setup();
    let other: SettleResponse | undefined;
    const slow: Store = {
      ...t.store,
      get: async <T>(key: string) => {
        if (key === `payout:${t.orderId}` && !other) {
          await t.store.releaseLock(
            `order:${t.orderId}:settle`,
            (await t.store.get<string>(`order:${t.orderId}:settle`))!,
          );
          other = await t.settle();
          return null;
        }
        return t.store.get<T>(key);
      },
    };

    const res = await t.settle({ store: slow });

    expect(other?.receipt?.ref).toBe("DEMO-0001");
    expect(res).toEqual(other);
    expect(await t.payout()).toEqual({ ref: "DEMO-0001", transRefHash: refHash("DEMO-0001") });
    expect(t.record.mock.calls.map((c) => c[1])).toEqual([
      refHash("DEMO-0001"),
      refHash("DEMO-0001"),
    ]);
  });

  it("can be retried after a crash just after markProcessing", async () => {
    const t = await setup();
    const chain = withTreasury(t.chain, {
      markProcessing: async (id) => {
        await t.chain.treasury.markProcessing(id);
        throw crash();
      },
    });
    await expect(t.settle({ chain })).rejects.toThrow("crash");
    expect(await t.status()).toBe("processing");
    expect(await t.payout()).toBeNull();

    expect((await t.settle()).receipt?.ref).toBe("DEMO-0001");
    expect(t.mark).toHaveBeenCalledTimes(1);
  });

  it("resumes a verified live payment after quote expiry and a lost receipt lookup", async () => {
    const t = await setup({ persistentChain: true });
    const live: ChainClient = { ...t.chain, mode: "live" };
    const interrupted = withTreasury(live, {
      recordSettlement: async () => { throw crash(); },
    });
    await expect(t.settle({ chain: interrupted })).rejects.toThrow("crash");
    expect(await t.status()).toBe("processing");
    expect(await t.payout()).toEqual({ ref: "DEMO-0001", transRefHash: refHash("DEMO-0001") });
    const processingTxKey = `order:${t.orderId}:processingTx`;
    const processingTx = await t.store.get(processingTxKey);
    expect(processingTx).toMatch(/^0x[0-9a-f]{64}$/);

    t.clock.t += ORDER_TTL_SECONDS + 1;
    expect(await t.store.get(`order:${t.orderId}`)).toBeNull();
    expect(await t.store.get(processingTxKey)).toBe(processingTx);
    expect(await orderStatus({ ...t.deps, chain: live }, t.orderId)).toEqual({
      status: "processing",
    });

    const verifyPayment = vi.fn(async () => { throw crash(); });
    const restarted = withTreasury(live, { verifyPayment });
    await expect(t.settle({ chain: restarted }, OTHER_TX)).rejects.toMatchObject({
      code: "TX_NOT_FOUND",
    });
    expect(t.record).not.toHaveBeenCalled();
    const settled = await t.settle({ chain: restarted });
    expect(settled).toMatchObject({
      status: "settled",
      receipt: { ref: "DEMO-0001", txHash: TX, thb: "100.00", rate: "33.80" },
    });
    expect(await orderStatus({ ...t.deps, chain: restarted }, t.orderId)).toEqual(settled);
    expect(verifyPayment).not.toHaveBeenCalled();
    expect(t.mark).toHaveBeenCalledTimes(1);
    expect(t.record).toHaveBeenCalledTimes(1);
    expect(await t.store.get("payout:seq")).toBe(1);
  });

  it("stops before chain writes if the verified record cannot be persisted", async () => {
    const t = await setup();
    const store: Store = {
      ...t.store,
      set: async (key, value, options) =>
        key.endsWith(":verifiedPayment") ? false : t.store.set(key, value, options),
    };
    await expect(t.settle({ store })).rejects.toThrow("verified payment record was not stored");
    expect(t.mark).not.toHaveBeenCalled();
    expect(t.record).not.toHaveBeenCalled();
    expect(await t.payout()).toBeNull();
  });

  it("reads receipts written using the legacy quote and payment hash keys", async () => {
    const t = await setup();
    const settled = await t.settle();
    await t.store.set(`order:${t.orderId}:paymentTx`, TX, { ex: ORDER_TTL_SECONDS });
    const legacy: Store = {
      ...t.store,
      get: async <T>(key: string) =>
        key.endsWith(":verifiedPayment") ? null : t.store.get<T>(key),
    };
    expect(await orderStatus({ ...t.deps, store: legacy }, t.orderId)).toEqual(settled);
  });

  it("reuses the ref after a crash just after the payout write", async () => {
    const t = await setup();
    const store: Store = {
      ...t.store,
      set: async (key, value, options) => {
        const written = await t.store.set(key, value, options);
        if (key === `payout:${t.orderId}`) throw crash();
        return written;
      },
    };
    await expect(t.settle({ store })).rejects.toThrow("crash");
    expect((await t.payout())?.ref).toBe("DEMO-0001");
    expect(t.record).not.toHaveBeenCalled();

    expect((await t.settle()).receipt?.ref).toBe("DEMO-0001");
    expect(await t.store.get("payout:seq")).toBe(1);
  });

  it("reuses the ref after recordSettlement fails", async () => {
    const t = await setup();
    const chain = withTreasury(t.chain, {
      recordSettlement: async () => {
        throw new ApiException("CHAIN_ERROR", "rpc down");
      },
    });
    await expect(t.settle({ chain })).rejects.toMatchObject({ code: "CHAIN_ERROR" });
    expect(await t.status()).toBe("processing");
    expect((await t.payout())?.ref).toBe("DEMO-0001");

    expect((await t.settle()).receipt?.ref).toBe("DEMO-0001");
    expect(await t.store.get("payout:seq")).toBe(1);
  });

  it("returns the receipt when recordSettlement was mined but still threw", async () => {
    const t = await setup();
    const chain = withTreasury(t.chain, {
      recordSettlement: async (id, hash) => {
        await t.chain.treasury.recordSettlement(id, hash);
        throw crash();
      },
    });
    expect(await t.settle({ chain })).toMatchObject({
      status: "settled",
      receipt: { ref: "DEMO-0001" },
    });
  });

  it("waits out the lock of a worker that died holding it", async () => {
    const t = await setup();
    await t.store.set(`order:${t.orderId}:settle`, "dead-worker", { nx: true, ex: 150 });
    t.clock.t += 150;
    expect((await t.settle()).status).toBe("settled");
  });

  it("returns the current status while the lock is held, touching nothing", async () => {
    const t = await setup();
    await t.store.set(`order:${t.orderId}:settle`, "other", { nx: true, ex: 150 });
    expect(await t.settle()).toEqual({ status: "paid" });
    expect(t.mark).not.toHaveBeenCalled();
    expect(t.record).not.toHaveBeenCalled();
    expect(await t.payout()).toBeNull();
    expect(await t.store.get(`order:${t.orderId}:settle`)).toBe("other");
  });

  it("keeps its own lock when the reply to taking it was lost", async () => {
    const t = await setup();
    const fake = createFakeUpstash(t.deps.now);
    vi.stubGlobal("fetch", fake.fetch);
    const store = createRedisStore(createRedisClient("https://fake.invalid", "token"), "");
    await store.set(`order:${t.orderId}`, await t.store.get(`order:${t.orderId}`));
    const takesLock = (c: (string | number)[]) => c[1] === `order:${t.orderId}:settle`;
    fake.loseReplyTo(takesLock);

    expect(await t.settle({ store })).toMatchObject({
      status: "settled",
      receipt: { ref: "DEMO-0001" },
    });
    // Sent twice: the client retried, and the retry was told the key exists.
    expect(fake.commands.filter((c) => c[0] === "set" && takesLock(c))).toHaveLength(2);
    expect(await store.get(`order:${t.orderId}:settle`)).toBeNull();
  });

  it("does not pay out when markProcessing fails", async () => {
    const t = await setup();
    const chain = withTreasury(t.chain, {
      markProcessing: async () => {
        throw new ApiException("CHAIN_ERROR", "reverted");
      },
    });
    await expect(t.settle({ chain })).rejects.toMatchObject({ code: "CHAIN_ERROR" });
    expect(await t.payout()).toBeNull();
    expect(await t.store.get("payout:seq")).toBeNull();
    expect(t.record).not.toHaveBeenCalled();
    expect(await t.status()).toBe("paid");
    expect(await t.store.get(`order:${t.orderId}:settle`)).toBeNull();
  });

  it("does not pay out an order refunded before markProcessing landed", async () => {
    const t = await setup();
    const { state, chain } = refundable(t.chain);
    const racing = withTreasury(chain, {
      markProcessing: async () => {
        state.refunded = true;
        throw new ApiException("CHAIN_ERROR", "reverted");
      },
    });
    expect(await t.settle({ chain: racing })).toEqual({ status: "refunded" });
    expect(await t.payout()).toBeNull();
  });

  it("reports a refund during processing, with no receipt", async () => {
    const t = await setup();
    const { state, chain } = refundable(t.chain);
    const racing = withTreasury(chain, {
      markProcessing: async (id) => {
        const hash = await t.chain.treasury.markProcessing(id);
        state.refunded = true;
        return hash;
      },
    });
    expect(await t.settle({ chain: racing })).toEqual({ status: "refunded" });
    expect(await t.settle({ chain })).toEqual({ status: "refunded" });
  });

  it("refuses to go on if the verified payment is not on the contract", async () => {
    const t = await setup();
    const chain = withTreasury(t.chain, { verifyPayment: async () => {} });
    await expect(t.settle({ chain })).rejects.toMatchObject({ code: "CHAIN_ERROR" });
    expect(await t.payout()).toBeNull();
  });

  it("gives no receipt without a payout record", async () => {
    const t = await setup();
    await t.settle();
    const store: Store = {
      ...t.store,
      get: async <T>(key: string) => (key.startsWith("payout:") ? null : t.store.get<T>(key)),
    };
    expect(await orderStatus({ ...t.deps, store }, t.orderId)).toEqual({ status: "settled" });
  });

  it("still gives the receipt when the tx hashes cannot be stored", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const t = await setup();
    const store: Store = {
      ...t.store,
      set: async (key, value, options) => {
        if (/:(processing|settlement)Tx$/.test(key)) throw crash();
        return t.store.set(key, value, options);
      },
    };
    expect((await t.settle({ store })).receipt?.ref).toBe("DEMO-0001");
  });

  it("says TX_NOT_FOUND, then QUOTE_EXPIRED once no payment can arrive", async () => {
    const t = await setup();
    await expect(t.settle({}, zeroHash)).rejects.toMatchObject({ code: "TX_NOT_FOUND" });
    t.clock.t = Number(t.quote.expiry) + 60;
    await expect(t.settle({}, zeroHash)).rejects.toMatchObject({ code: "TX_NOT_FOUND" });
    t.clock.t += 1;
    await expect(t.settle({}, zeroHash)).rejects.toMatchObject({
      code: "QUOTE_EXPIRED",
      status: 410,
    });
  });

  it("does not call a paid order expired", async () => {
    const t = await setup();
    await t.settle();
    t.clock.t += 3600;
    await expect(t.settle({}, OTHER_TX)).rejects.toMatchObject({ code: "TX_NOT_FOUND" });
    expect((await t.settle()).status).toBe("settled");
  });

  it.each([
    ["an unknown id", () => `0x${"00".repeat(32)}`],
    ["a malformed id", () => "nope"],
    ["a store key suffix", (id: string) => `${id}:paymentTx`],
  ])("answers TX_NOT_FOUND for %s", async (_, idFrom) => {
    const t = await setup();
    await t.settle();
    const orderId = idFrom(t.orderId) as Hex;
    const expected = { code: "TX_NOT_FOUND", status: 404 };
    await expect(settleOrder(t.deps, { orderId, txHash: TX })).rejects.toMatchObject(expected);
    await expect(orderStatus(t.deps, orderId)).rejects.toMatchObject(expected);
  });
});

// Fails at each store and chain call in turn, before and after it takes effect, then retries.
// "dies" also fails every later call, so no cleanup runs, as when the process is killed.
describe("failure between any two steps", () => {
  it.each([
    ["dies", "before"],
    ["dies", "after"],
    ["errors once", "before"],
    ["errors once", "after"],
  ] as const)("the process %s %s a call: one payout, one settlement", async (kind, when) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    for (let at = 0; ; at++) {
      const t = await setup();
      let calls = 0;
      let tripped = false;
      let payoutsWritten = 0;
      let settlements = 0;

      const counted: Store = {
        ...t.store,
        set: async (key, value, options) => {
          const written = await t.store.set(key, value, options);
          if (written && key === `payout:${t.orderId}`) payoutsWritten++;
          return written;
        },
      };
      const chain = withTreasury(t.chain, {
        recordSettlement: async (id, hash) => {
          const tx = await t.chain.treasury.recordSettlement(id, hash);
          settlements++;
          return tx;
        },
      });

      const flaky = <T extends object>(target: T): T =>
        Object.fromEntries(
          Object.entries(target).map(([name, value]) => [
            name,
            typeof value !== "function"
              ? value
              : async (...args: unknown[]) => {
                  if (kind === "dies" && tripped) throw crash();
                  const here = calls++ === at;
                  if (here && when === "before") {
                    tripped = true;
                    throw crash();
                  }
                  const result = await value(...args);
                  if (here) {
                    tripped = true;
                    throw crash();
                  }
                  return result;
                },
          ]),
        ) as T;

      await t
        .settle({ store: flaky(counted), chain: { ...chain, treasury: flaky(chain.treasury) } })
        .catch(() => {});
      const before = await t.payout();
      if (!tripped) {
        // Every call of a clean run has had its turn.
        expect(at).toBeGreaterThanOrEqual(16);
        break;
      }

      t.clock.t += 150;
      const res: SettleResponse = await t.settle({ store: counted, chain });
      const after = await t.payout();

      expect(res.status, `call ${at}`).toBe("settled");
      expect(res.receipt?.ref, `call ${at}`).toBe(after!.ref);
      if (before) expect(after, `call ${at}`).toEqual(before);
      expect(payoutsWritten, `call ${at}`).toBe(1);
      expect(settlements, `call ${at}`).toBe(1);
    }
  });
});

describe("routes", () => {
  const post = (handler: typeof postSettle, body: unknown) =>
    handler(
      new Request("http://test/api", { method: "POST", body: JSON.stringify(body) }),
      undefined,
    );
  const get = (id: string) =>
    GET(new Request("http://test/api"), { params: Promise.resolve({ id }) });

  it("takes an order from quoted to settled", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ data: { amount: "33.80" } }));
    const quoted = await post(postQuote, {
      qrPayload: qrPayload(),
      thbAmount: "100",
      payer: PAYER,
    });
    const { quote } = (await quoted.json()) as QuoteResponse;
    expect(await (await get(quote.orderId)).json()).toEqual({ status: "quoted" });

    const settled = await post(postSettle, { orderId: quote.orderId, txHash: TX });
    expect(settled.status).toBe(200);
    const body = (await settled.json()) as SettleResponse;
    expect(body).toMatchObject({ status: "settled", receipt: { txHash: TX } });
    expect(await (await get(quote.orderId)).json()).toEqual(body);
  });

  it.each([
    ["no txHash", { orderId: `0x${"00".repeat(32)}` }, 400],
    ["a short order id", { orderId: "0x12", txHash: TX }, 400],
    ["an unknown order", { orderId: `0x${"00".repeat(32)}`, txHash: TX }, 404],
  ])("rejects a settle with %s", async (_, body, status) => {
    const res = await post(postSettle, body);
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ error: { code: "TX_NOT_FOUND" } });
  });

  it("answers 404 for an unknown order", async () => {
    const res = await get(`0x${"00".repeat(32)}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: "TX_NOT_FOUND" } });
  });
});

describe("orders on the contract used before", () => {
  it("still shows the receipt, and only asks when the current contract has no such order", async () => {
    const t = await setup();
    await t.settle();
    const settled = await orderStatus(t.deps, t.orderId);
    expect(settled.status).toBe("settled");

    const past = vi.fn(t.chain.treasury.getOrder);
    const none = async (id: Hex) => ({ ...(await t.chain.treasury.getOrder(id)), status: "none" as const });
    const moved = withTreasury(t.chain, { getOrder: none, getPastOrder: past });
    expect(await orderStatus({ ...t.deps, chain: moved }, t.orderId)).toEqual(settled);

    past.mockClear();
    const current = withTreasury(t.chain, { getPastOrder: past });
    expect(await orderStatus({ ...t.deps, chain: current }, t.orderId)).toEqual(settled);
    expect(past).not.toHaveBeenCalled();
  });

  it("is a quote when neither contract has the order", async () => {
    const t = await setup();
    const chain = withTreasury(t.chain, { getPastOrder: t.chain.treasury.getOrder });
    expect(await orderStatus({ ...t.deps, chain }, t.orderId)).toEqual({ status: "quoted" });
  });
});
