// The live client against a fake RPC: no network and no real keys.
import type { Hex } from "@ethcm/api";
import {
  custom,
  decodeFunctionData,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionResult,
  getAddress,
  keccak256,
  parseAbiParameters,
  parseTransaction,
  recoverTransactionAddress,
  RpcRequestError,
  toHex,
  zeroAddress,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getChain } from "@/lib/chain";
import { createLiveChain } from "@/lib/chain/live";
import { createMockChain } from "@/lib/chain/mock";
import { TREASURY_ABI } from "@/lib/chain/treasury-abi";
import type { ExpectedPayment } from "@/lib/chain/types";
import { createQuote } from "@/lib/quote";
import { settleOrder } from "@/lib/settle";
import { createMemoryStore } from "@/lib/store/memory";
import { createRedisClient, createRedisStore } from "@/lib/store/redis";

import { type Command, createFakeUpstash } from "./fake-upstash";
import { DEMO_PROXY, qrPayload } from "./qr-payload";

const TREASURY = getAddress(`0x${"7a".repeat(20)}`);
const OTHER_CONTRACT = getAddress(`0x${"9b".repeat(20)}`);
const PAYER = "0x000000000000000000000000000000000000dEaD";
const PAY_TX: Hex = `0x${"ab".repeat(32)}`;

const NONE = 0;
const PAID = 1;
const PROCESSING = 2;
const SETTLED = 3;
const REFUNDED = 4;

const PAYMENT: ExpectedPayment = {
  orderId: `0x${"11".repeat(32)}`,
  payer: PAYER,
  qrCommitment: `0x${"22".repeat(32)}`,
  thbSatang: 10_000n,
  tokenAmount: 2_970_415n,
};

type Order = {
  status: number;
  payer: Hex;
  tokenAmount: bigint;
  /** While above 0, reads still show `before`. */
  lag: number;
  before: number;
};

type Sent = { hash: Hex; nonce: number; name: string; args: readonly unknown[]; raw: Hex };

const rpcError = (code: number, message: string) => Object.assign(new Error(message), { code });
// As the HTTP transport reports it. viem retries a plain Error by itself, which would hide ours.
const revert = () =>
  new RpcRequestError({ body: {}, error: { code: 3, message: "execution reverted" }, url: "" });

function fakeRpc() {
  const state = {
    chainId: 10,
    block: 100,
    nonce: 7,
    orders: new Map<string, Order>(),
    receipts: new Map<string, object>(),
    /** Every `eth_sendRawTransaction`, refused ones too. */
    sent: [] as Sent[],
    calls: [] as string[],
    /** Methods that fail as an unreachable RPC does; "*" is all of them. */
    failing: new Set<string>(),
    /** Messages the node refuses the next sends with. */
    refusals: [] as string[],
    mine: "success" as "success" | "reverted" | "never",
    lag: 0,
    /** Statuses the next order reads get from nodes that are behind. undefined is up to date. */
    staleOrders: [] as (number | undefined)[],
    /** The same for the operator's nonce. */
    staleNonces: [] as number[],
    /** How many of the next runs of a write revert, on nodes that are behind. */
    staleRuns: { eth_call: 0, eth_estimateGas: 0 },
  };

  function order(id: Hex): Order {
    let found = state.orders.get(id);
    if (!found) {
      found = { status: NONE, payer: zeroAddress, tokenAmount: 0n, lag: 0, before: NONE };
      state.orders.set(id, found);
    }
    return found;
  }

  function receipt(hash: Hex, status: "success" | "reverted", logs: { address: Hex }[] = []) {
    const at = {
      blockHash: keccak256(toHex("block")),
      blockNumber: toHex(state.block),
      transactionHash: hash,
      transactionIndex: "0x0",
    };
    state.receipts.set(hash, {
      ...at,
      from: PAYER,
      to: TREASURY,
      contractAddress: null,
      cumulativeGasUsed: "0x1",
      gasUsed: "0x1",
      effectiveGasPrice: "0x1",
      logsBloom: `0x${"00".repeat(256)}`,
      status: status === "success" ? "0x1" : "0x0",
      type: "0x2",
      logs: logs.map((log, i) => ({ ...at, ...log, logIndex: toHex(i), removed: false })),
    });
  }

  /** The payer's `payPromptPay`, as the chain records it. */
  function pay(
    payment: ExpectedPayment,
    { hash = PAY_TX, from = TREASURY, status = "success" as "success" | "reverted" } = {},
  ) {
    const { orderId, payer, qrCommitment, thbSatang, tokenAmount } = payment;
    receipt(hash, status, [
      {
        address: from.toLowerCase() as Hex,
        topics: encodeEventTopics({
          abi: TREASURY_ABI,
          eventName: "PaymentReceived",
          args: { orderId, payer },
        }),
        data: encodeAbiParameters(parseAbiParameters("bytes32, uint256, uint256, uint256"), [
          qrCommitment,
          thbSatang,
          tokenAmount,
          1_800_000_600n,
        ]),
      } as { address: Hex },
    ]);
    Object.assign(order(orderId), { status: PAID, payer, tokenAmount });
  }

  function call(data: Hex): { result: Hex; apply: () => void } {
    const { functionName, args } = decodeFunctionData({ abi: TREASURY_ABI, data });
    const found = order(args![0] as Hex);
    if (functionName === "orders") {
      const stale = state.staleOrders.shift();
      const status = stale ?? (found.lag > 0 ? found.before : found.status);
      if (found.lag > 0) found.lag--;
      return {
        result: encodeFunctionResult({
          abi: TREASURY_ABI,
          functionName: "orders",
          result: [found.payer, found.tokenAmount, 1_800_000_600n, 0n, status],
        }),
        apply: () => {},
      };
    }
    const [from, to] =
      functionName === "markProcessing" ? [PAID, PROCESSING] : [PROCESSING, SETTLED];
    if (found.status !== from) throw revert();
    return {
      result: "0x",
      apply: () => Object.assign(found, { before: from, status: to, lag: state.lag }),
    };
  }

  function run(method: keyof typeof state.staleRuns, data: Hex): Hex {
    const { functionName } = decodeFunctionData({ abi: TREASURY_ABI, data });
    if (functionName !== "orders" && state.staleRuns[method] > 0) {
      state.staleRuns[method]--;
      throw revert();
    }
    return call(data).result;
  }

  async function request({ method, params = [] }: { method: string; params?: unknown[] }) {
    state.calls.push(method);
    if (state.failing.has("*") || state.failing.has(method)) throw new Error("fetch failed");

    switch (method) {
      case "eth_chainId":
        return toHex(state.chainId);
      case "eth_blockNumber":
        return toHex(state.block);
      case "eth_getTransactionReceipt":
        return state.receipts.get(params[0] as string) ?? null;
      case "eth_getTransactionCount":
        expect(params[1]).toBe("pending");
        return toHex(state.staleNonces.shift() ?? state.nonce);
      case "eth_call": {
        const [{ data, to }] = params as [{ data: Hex; to: Hex }];
        expect(getAddress(to)).toBe(TREASURY);
        return run(method, data);
      }
      case "eth_getBlockByNumber":
        return {
          number: toHex(state.block),
          hash: keccak256(toHex("block")),
          baseFeePerGas: "0x64",
          timestamp: "0x1",
          transactions: [],
        };
      case "eth_maxPriorityFeePerGas":
        return "0x1";
      case "eth_estimateGas":
        run(method, (params[0] as { data: Hex }).data);
        return "0x186a0";
      case "eth_sendRawTransaction": {
        const raw = params[0] as Hex;
        const tx = parseTransaction(raw);
        const { functionName, args } = decodeFunctionData({ abi: TREASURY_ABI, data: tx.data! });
        const hash = keccak256(raw);
        state.sent.push({ hash, raw, nonce: tx.nonce!, name: functionName, args: args! });

        const refusal = state.refusals.shift();
        if (refusal) {
          state.nonce++;
          throw rpcError(-32000, refusal);
        }
        if (tx.nonce! < state.nonce) throw rpcError(-32000, "nonce too low");
        state.nonce++;
        if (state.mine === "never") return hash;
        if (state.mine === "success") call(tx.data!).apply();
        receipt(hash, state.mine);
        state.block++;
        return hash;
      }
      default:
        throw rpcError(-32601, "method not found");
    }
  }

  return {
    state,
    order,
    pay,
    request,
    transport: custom({ request }),
  };
}

/** Runs the fake clock until `promise` ends. */
async function drive<T>(promise: Promise<T>): Promise<T> {
  let done = false;
  const ended = promise.finally(() => {
    done = true;
  });
  ended.catch(() => {});
  for (let i = 0; !done && i < 2_000; i++) await vi.advanceTimersByTimeAsync(100);
  return ended;
}

const operatorKey = generatePrivateKey();
const operator = privateKeyToAccount(operatorKey).address;

function setup() {
  const rpc = fakeRpc();
  // Booking is not under test here; settleOrder only needs a whole ChainClient.
  const chain = {
    ...createLiveChain({ transport: rpc.transport }),
    booking: createMockChain().booking,
  };
  const { treasury } = chain;
  return { ...rpc, chain, treasury };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("TREASURY_ADDRESS", TREASURY);
  vi.stubEnv("TREASURY_CHAIN_ID", undefined);
  vi.stubEnv("OPTIMISM_RPC_URL", "https://rpc.invalid");
  vi.stubEnv("OPERATOR_KEY", operatorKey);
  vi.stubEnv("QUOTE_SIGNER_KEY", generatePrivateKey());
});

afterEach(() => {
  delete (globalThis as { ethcmLiveChain?: unknown }).ethcmLiveChain;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const NOT_FOUND = { code: "TX_NOT_FOUND" };
const CHAIN_ERROR = { code: "CHAIN_ERROR" };

describe("settings", () => {
  it.each(["TREASURY_ADDRESS", "OPTIMISM_RPC_URL", "OPERATOR_KEY"])("needs %s", (name) => {
    vi.stubEnv(name, "");
    expect(() => createLiveChain()).toThrow(`${name} is required`);
  });

  it.each([
    ["TREASURY_ADDRESS", "0xnot-an-address"],
    ["TREASURY_ADDRESS", zeroAddress],
    ["TREASURY_CHAIN_ID", "8453"],
    ["OPTIMISM_RPC_URL", "wss://secret-key.invalid"],
    ["OPERATOR_KEY", "0xdeadbeef"],
  ])("names an invalid %s without repeating it", (name, value) => {
    vi.stubEnv(name, value);
    let message = "";
    try {
      createLiveChain();
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain(name);
    expect(message).not.toContain(value);
  });

  it("refuses the quote signer's key as the operator key", () => {
    vi.stubEnv("QUOTE_SIGNER_KEY", `0x${operatorKey.slice(2).toUpperCase()}`);
    expect(() => createLiveChain()).toThrow("OPERATOR_KEY must differ from QUOTE_SIGNER_KEY");
  });

  it("is on OP Mainnet unless TREASURY_CHAIN_ID says Sepolia", () => {
    expect(createLiveChain().treasury).toMatchObject({ chainId: 10, contract: TREASURY });
    vi.stubEnv("TREASURY_CHAIN_ID", "11155420");
    expect(createLiveChain().treasury.chainId).toBe(11155420);
  });

  it("is what getChain() gives in live mode", () => {
    vi.stubEnv("CHAIN_MODE", "live");
    const chain = getChain();
    expect(chain.mode).toBe("live");
    expect(chain.treasury.contract).toBe(TREASURY);
    expect(getChain().treasury).toBe(chain.treasury);
  });
});

describe("verifyPayment", () => {
  const verify = (t: ReturnType<typeof setup>, expected = PAYMENT) =>
    drive(t.treasury.verifyPayment(PAY_TX, expected));

  it("accepts the exact payment, and again when repeated", async () => {
    const t = setup();
    t.pay(PAYMENT);
    await expect(verify(t)).resolves.toBeUndefined();
    await expect(verify(t)).resolves.toBeUndefined();
  });

  it.each([
    ["orderId", `0x${"33".repeat(32)}`],
    ["payer", "0x000000000000000000000000000000000000bEEF"],
    ["qrCommitment", `0x${"44".repeat(32)}`],
    ["thbSatang", 10_001n],
    ["tokenAmount", 2_970_414n],
  ])("rejects a payment with another %s", async (field, value) => {
    const t = setup();
    t.pay({ ...PAYMENT, [field]: value });
    await expect(verify(t)).rejects.toMatchObject(NOT_FOUND);
  });

  it("rejects the right event from another contract", async () => {
    const t = setup();
    t.pay(PAYMENT, { from: OTHER_CONTRACT });
    await expect(verify(t)).rejects.toMatchObject(NOT_FOUND);
  });

  it("rejects a reverted tx", async () => {
    const t = setup();
    t.pay(PAYMENT, { status: "reverted" });
    await expect(verify(t)).rejects.toMatchObject(NOT_FOUND);
  });

  it("waits 20 s for the receipt, then says TX_NOT_FOUND", async () => {
    const t = setup();
    let code: string | undefined;
    t.treasury.verifyPayment(PAY_TX, PAYMENT).catch((e: { code: string }) => {
      code = e.code;
    });
    await vi.advanceTimersByTimeAsync(19_000);
    expect(code).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(code).toBe("TX_NOT_FOUND");
  });

  it("accepts a payment mined while it waits", async () => {
    const t = setup();
    const result = t.treasury.verifyPayment(PAY_TX, PAYMENT);
    await vi.advanceTimersByTimeAsync(5_000);
    t.pay(PAYMENT);
    t.state.block++;
    await expect(drive(result)).resolves.toBeUndefined();
  });

  it.each(["*", "eth_getTransactionReceipt"])(
    "says CHAIN_ERROR, not TX_NOT_FOUND, when %s fails",
    async (method) => {
      const t = setup();
      t.pay(PAYMENT);
      t.state.failing.add(method);
      await expect(verify(t)).rejects.toMatchObject(CHAIN_ERROR);
    },
  );
});

describe("getOrder", () => {
  it.each(["none", "paid", "processing", "settled", "refunded"].entries().toArray())(
    "reads status %i as %s",
    async (value, status) => {
      const t = setup();
      Object.assign(t.order(PAYMENT.orderId), { status: value, payer: PAYER, tokenAmount: 5n });
      await expect(drive(t.treasury.getOrder(PAYMENT.orderId))).resolves.toEqual({
        payer: PAYER,
        tokenAmount: 5n,
        refundableAt: 1_800_000_600,
        processingAt: 0,
        status,
      });
    },
  );

  it("says CHAIN_ERROR for an unknown status", async () => {
    const t = setup();
    t.order(PAYMENT.orderId).status = 5;
    await expect(drive(t.treasury.getOrder(PAYMENT.orderId))).rejects.toMatchObject(CHAIN_ERROR);
  });

  it("says CHAIN_ERROR when the RPC is down, keeping the cause", async () => {
    const t = setup();
    t.state.failing.add("*");
    await expect(drive(t.treasury.getOrder(PAYMENT.orderId))).rejects.toMatchObject({
      code: "CHAIN_ERROR",
      message: "could not read the order",
      cause: expect.any(Error),
    });
  });
});

describe("a node that is behind", () => {
  const status = async (t: ReturnType<typeof setup>, id = PAYMENT.orderId) =>
    (await drive(t.treasury.getOrder(id))).status;

  it("cannot take an order back to an earlier status", async () => {
    const t = setup();
    t.pay(PAYMENT);
    expect(await status(t)).toBe("paid");
    t.state.staleOrders = [NONE];
    expect(await status(t)).toBe("paid");

    t.order(PAYMENT.orderId).status = SETTLED;
    expect(await status(t)).toBe("settled");
    t.state.staleOrders = [PROCESSING];
    expect(await status(t)).toBe("settled");
  });

  it("cannot hide a refund", async () => {
    const t = setup();
    Object.assign(t.order(PAYMENT.orderId), { status: PROCESSING });
    expect(await status(t)).toBe("processing");
    t.order(PAYMENT.orderId).status = REFUNDED;
    expect(await status(t)).toBe("refunded");
    t.state.staleOrders = [PROCESSING];
    expect(await status(t)).toBe("refunded");
  });

  it("is believed again after 60 s without the later status, as after a reorg", async () => {
    const t = setup();
    t.pay(PAYMENT);
    expect(await status(t)).toBe("paid");
    t.order(PAYMENT.orderId).status = NONE;
    await vi.advanceTimersByTimeAsync(59_000);
    expect(await status(t)).toBe("paid");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await status(t)).toBe("none");
  });

  it("remembers only the latest 1000 orders", async () => {
    const t = setup();
    const ids = Array.from({ length: 1_001 }, (_, i) => toHex(i + 1, { size: 32 }));
    for (const id of ids) {
      t.order(id).status = PAID;
      await t.treasury.getOrder(id);
    }
    for (const id of ids) t.order(id).status = NONE;

    expect((await t.treasury.getOrder(ids[1]!)).status).toBe("paid");
    expect((await t.treasury.getOrder(ids[0]!)).status).toBe("none");
  });
});

describe("operator writes", () => {
  const REF_HASH: Hex = `0x${"55".repeat(32)}`;

  function paid() {
    const t = setup();
    t.pay(PAYMENT);
    return t;
  }
  const mark = (t: ReturnType<typeof setup>) => drive(t.treasury.markProcessing(PAYMENT.orderId));

  it("sends markProcessing as the operator and resolves once it is mined", async () => {
    const t = paid();
    const hash = await mark(t);

    expect(t.state.sent).toHaveLength(1);
    const [tx] = t.state.sent;
    expect(tx).toMatchObject({ hash, nonce: 7, name: "markProcessing" });
    expect(tx!.args).toEqual([PAYMENT.orderId]);
    expect(parseTransaction(tx!.raw)).toMatchObject({ chainId: 10, to: TREASURY.toLowerCase() });
    expect(
      await recoverTransactionAddress({ serializedTransaction: tx!.raw as `0x02${string}` }),
    ).toBe(operator);
    expect(t.order(PAYMENT.orderId).status).toBe(PROCESSING);
    // Replacement detection would hand back another order's tx on the same nonce.
    expect(t.state.calls).not.toContain("eth_getTransactionByHash");
  });

  it("sends recordSettlement with the transfer ref hash", async () => {
    const t = paid();
    await mark(t);
    await drive(t.treasury.recordSettlement(PAYMENT.orderId, REF_HASH));
    expect(t.state.sent[1]).toMatchObject({ name: "recordSettlement", nonce: 8 });
    expect(t.state.sent[1]!.args).toEqual([PAYMENT.orderId, REF_HASH]);
    expect(t.order(PAYMENT.orderId).status).toBe(SETTLED);
  });

  it("sends nothing when the call would revert", async () => {
    const t = setup();
    await expect(mark(t)).rejects.toMatchObject(CHAIN_ERROR);
    expect(t.state.sent).toHaveLength(0);
  });

  it("fails when the tx reverts on chain", async () => {
    const t = paid();
    t.state.mine = "reverted";
    await expect(mark(t)).rejects.toMatchObject({
      code: "CHAIN_ERROR",
      message: "markProcessing reverted",
    });
    expect(t.state.sent).toHaveLength(1);
  });

  it("gives up after 30 s without a receipt, having sent once", async () => {
    const t = paid();
    t.state.mine = "never";
    let failure: unknown;
    t.treasury.markProcessing(PAYMENT.orderId).catch((e: unknown) => {
      failure = e;
    });
    await vi.advanceTimersByTimeAsync(29_000);
    expect(failure).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(failure).toMatchObject(CHAIN_ERROR);
    expect(t.state.sent).toHaveLength(1);
  });

  it.each(["nonce too low", "replacement transaction underpriced", "already known"])(
    "sends again with a fresh nonce on '%s'",
    async (message) => {
      const t = paid();
      t.state.refusals.push(message);
      const hash = await mark(t);
      expect(hash).toBe(t.state.sent[1]!.hash);
      expect(t.state.sent.map((tx) => tx.nonce)).toEqual([7, 8]);
    },
  );

  it("stops after 3 nonce clashes", async () => {
    const t = paid();
    t.state.refusals.push("nonce too low", "nonce too low", "nonce too low", "nonce too low");
    await expect(mark(t)).rejects.toMatchObject(CHAIN_ERROR);
    expect(t.state.sent).toHaveLength(3);
  });

  it("does not send again for another refusal", async () => {
    const t = paid();
    t.state.refusals.push("insufficient funds for gas * price + value");
    await expect(mark(t)).rejects.toMatchObject(CHAIN_ERROR);
    expect(t.state.sent).toHaveLength(1);
  });

  it("does not send again when the send gets no answer", async () => {
    const t = paid();
    t.state.failing.add("eth_sendRawTransaction");
    await expect(mark(t)).rejects.toMatchObject(CHAIN_ERROR);
    expect(t.state.calls.filter((m) => m === "eth_sendRawTransaction")).toHaveLength(1);
  });

  it.each([
    ["markProcessing", "eth_call"],
    ["markProcessing", "eth_estimateGas"],
    ["recordSettlement", "eth_call"],
    ["recordSettlement", "eth_estimateGas"],
  ] as const)("sends %s once after %s reverts on nodes that are behind", async (name, method) => {
    const t = paid();
    if (name === "recordSettlement") await mark(t);
    t.state.staleRuns[method] = 3;

    await drive(
      name === "markProcessing"
        ? t.treasury.markProcessing(PAYMENT.orderId)
        : t.treasury.recordSettlement(PAYMENT.orderId, REF_HASH),
    );

    expect(t.state.staleRuns[method]).toBe(0);
    expect(t.state.sent.filter((tx) => tx.name === name)).toHaveLength(1);
    expect(t.order(PAYMENT.orderId).status).toBe(name === "markProcessing" ? PROCESSING : SETTLED);
  });

  /** The failure of a markProcessing that nobody waits for, so that the clock can be stepped. */
  function failureOf(t: ReturnType<typeof setup>) {
    const seen: { error?: unknown } = {};
    t.treasury.markProcessing(PAYMENT.orderId).catch((e: unknown) => {
      seen.error = e;
    });
    return seen;
  }

  it("believes a revert that lasts 5 s, having sent nothing", async () => {
    const t = setup();
    const failure = failureOf(t);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(failure.error).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(failure.error).toMatchObject({ code: "CHAIN_ERROR", message: "markProcessing failed" });
    expect(t.state.sent).toHaveLength(0);
  });

  it.each([
    ["settled", SETTLED],
    ["refunded", REFUNDED],
  ])("stops retrying as soon as the order is %s", async (_, ended) => {
    const t = paid();
    t.state.staleRuns.eth_call = 1_000;
    const failure = failureOf(t);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(failure.error).toBeUndefined();
    t.order(PAYMENT.orderId).status = ended;
    await vi.advanceTimersByTimeAsync(600);
    expect(failure.error).toMatchObject(CHAIN_ERROR);
    expect(t.state.sent).toHaveLength(0);
  });

  it("pauses before each retry of a nonce that a node behind gave", async () => {
    const t = paid();
    t.state.staleNonces = [6, 6];

    const result = t.treasury.markProcessing(PAYMENT.orderId);
    result.catch(() => {});
    await vi.advanceTimersByTimeAsync(400);
    expect(t.state.sent).toHaveLength(1);
    await drive(result);

    // The first two were refused.
    expect(t.state.sent.map((tx) => tx.nonce)).toEqual([6, 6, 7]);
    expect(t.order(PAYMENT.orderId).status).toBe(PROCESSING);
  });

  it("waits 10 s at most for nodes behind, before and after the send together", async () => {
    const t = paid();
    t.state.staleRuns.eth_call = 8;
    t.state.lag = 1_000;
    const failure = failureOf(t);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(failure.error).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(failure.error).toMatchObject(CHAIN_ERROR);
    expect(t.state.sent).toHaveLength(1);
  });

  it("resolves only once reads show the new status", async () => {
    const t = paid();
    t.state.lag = 4;
    await mark(t);
    expect(t.order(PAYMENT.orderId).lag).toBe(0);
    await expect(drive(t.treasury.getOrder(PAYMENT.orderId))).resolves.toMatchObject({
      status: "processing",
    });
  });

  it("fails if reads never show the new status", async () => {
    const t = paid();
    t.state.lag = 1_000;
    await expect(mark(t)).rejects.toMatchObject(CHAIN_ERROR);
    expect(t.state.sent).toHaveLength(1);
  });
});

describe("settleOrder on the live client", () => {
  async function quoted() {
    vi.stubEnv("ALLOWED_QR_OR_WALLETS", DEMO_PROXY);
    const t = setup();
    const clock = { t: 1_800_000_000 };
    const now = () => clock.t;
    const deps = { chain: t.chain, store: createMemoryStore({ now }), now };
    const { quote } = await createQuote(
      { ...deps, rate: async () => ({ thbPerUsdc: "33.80", source: "coinbase", spreadBps: 40 }) },
      { qrPayload: qrPayload(), thbAmount: "100", payer: PAYER },
    );
    const payment: ExpectedPayment = {
      orderId: quote.orderId,
      payer: quote.payer,
      qrCommitment: quote.qrCommitment,
      thbSatang: BigInt(quote.thbSatang),
      tokenAmount: BigInt(quote.tokenAmount),
    };
    const settle = () => drive(settleOrder(deps, { orderId: quote.orderId, txHash: PAY_TX }));
    return { ...t, deps, clock, payment, settle };
  }

  it("takes a paid order to settled, sending each tx once", async () => {
    const t = await quoted();
    t.pay(t.payment);
    t.state.lag = 2;

    const res = await t.settle();

    expect(res).toMatchObject({
      status: "settled",
      receipt: { ref: "DEMO-0001", thb: "100.00", txHash: PAY_TX },
    });
    expect(t.state.sent.map((tx) => tx.name)).toEqual(["markProcessing", "recordSettlement"]);
    expect(t.state.sent[1]!.args).toEqual([t.payment.orderId, res.receipt!.transRefHash]);
    expect(await t.settle()).toEqual(res);
    expect(t.state.sent).toHaveLength(2);
  });

  const sentNames = (t: Awaited<ReturnType<typeof quoted>>) => t.state.sent.map((tx) => tx.name);
  const BOTH = ["markProcessing", "recordSettlement"];

  it("settles in one call when the reads after the receipt are stale", async () => {
    const t = await quoted();
    t.pay(t.payment);
    t.state.staleOrders = [NONE, NONE, NONE];

    expect(await t.settle()).toMatchObject({ status: "settled", receipt: { ref: "DEMO-0001" } });
    expect(sentNames(t)).toEqual(BOTH);
  });

  it("does not go back to none when a later node is behind", async () => {
    const t = await quoted();
    t.pay(t.payment);
    t.state.staleOrders = [NONE, undefined, NONE, NONE];

    expect(await t.settle()).toMatchObject({ status: "settled" });
    expect(sentNames(t)).toEqual(BOTH);
  });

  it("gives up after 10 s if the order is still none, sending nothing", async () => {
    const t = await quoted();
    t.pay(t.payment);
    t.order(t.payment.orderId).status = NONE;

    let failure: unknown;
    settleOrder(t.deps, { orderId: t.payment.orderId, txHash: PAY_TX }).catch((e: unknown) => {
      failure = e;
    });
    await vi.advanceTimersByTimeAsync(9_000);
    expect(failure).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(failure).toMatchObject({
      code: "CHAIN_ERROR",
      message: "the payment is not on the contract yet",
    });
    expect(t.state.sent).toHaveLength(0);
  });

  it("keeps waiting for 10 s, repeating a read that fails", async () => {
    const t = await quoted();
    t.pay(t.payment);
    const order = t.order(t.payment.orderId);
    order.status = NONE;

    let done = false;
    const result = t.treasury.verifyPayment(PAY_TX, t.payment).finally(() => {
      done = true;
    });
    result.catch(() => {});
    await vi.advanceTimersByTimeAsync(4_000);
    t.state.failing.add("eth_call");
    await vi.advanceTimersByTimeAsync(4_000);
    expect(done).toBe(false);
    t.state.failing.delete("eth_call");
    order.status = PAID;
    await expect(drive(result)).resolves.toBeUndefined();
  });

  it("stops waiting as soon as the order shows a refund", async () => {
    const t = await quoted();
    t.pay(t.payment);
    t.order(t.payment.orderId).status = NONE;

    let res: unknown;
    const result = settleOrder(t.deps, { orderId: t.payment.orderId, txHash: PAY_TX });
    result.then(
      (r) => (res = r),
      (e: unknown) => (res = e),
    );
    await vi.advanceTimersByTimeAsync(2_000);
    expect(res).toBeUndefined();
    t.order(t.payment.orderId).status = REFUNDED;
    await vi.advanceTimersByTimeAsync(1_000);

    expect(res).toEqual({ status: "refunded" });
    expect(t.state.sent).toHaveLength(0);
  });

  it.each(["eth_call", "eth_estimateGas"] as const)(
    "settles when %s reverts on nodes that are behind",
    async (method) => {
      const t = await quoted();
      t.pay(t.payment);
      t.state.staleRuns[method] = 3;

      expect(await t.settle()).toMatchObject({ status: "settled" });
      expect(sentNames(t)).toEqual(BOTH);
    },
  );

  it("answers refunded, paying nothing out, for a refund made while it retries", async () => {
    const t = await quoted();
    t.pay(t.payment);
    t.state.staleRuns.eth_call = 1_000;

    let res: unknown;
    settleOrder(t.deps, { orderId: t.payment.orderId, txHash: PAY_TX }).then(
      (r) => (res = r),
      (e: unknown) => (res = e),
    );
    await vi.advanceTimersByTimeAsync(1_000);
    expect(res).toBeUndefined();
    t.order(t.payment.orderId).status = REFUNDED;
    await vi.advanceTimersByTimeAsync(600);

    expect(res).toEqual({ status: "refunded" });
    expect(t.state.sent).toHaveLength(0);
    expect(await t.deps.store.get(`payout:${t.payment.orderId}`)).toBeNull();
  });

  it("answers the same to a repeat that reaches nodes which are behind", async () => {
    const t = await quoted();
    t.pay(t.payment);
    const res = await t.settle();
    t.state.staleOrders = [PROCESSING, PAID, NONE, PROCESSING];

    expect(await t.settle()).toEqual(res);
    expect(sentNames(t)).toEqual(BOTH);
  });

  it("does not call an order expired while the RPC is down", async () => {
    const t = await quoted();
    t.clock.t += 3_600;
    t.state.failing.add("*");
    await expect(t.settle()).rejects.toMatchObject(CHAIN_ERROR);
  });
});

describe("a server replaced in mid-Processing", () => {
  const never = () => new Promise<never>(() => {});

  type DiesAfter = {
    /** The tx that is mined, with the reply to sending it never arriving. */
    sending?: string;
    /** The Redis command that runs, with its reply never arriving. */
    storing?: (command: Command) => boolean;
  };

  /** One chain and one Redis, which outlive the servers that use them. */
  function world() {
    vi.stubEnv("ALLOWED_QR_OR_WALLETS", DEMO_PROXY);
    const rpc = fakeRpc();
    const clock = { t: 1_800_000_000 };
    const now = () => clock.t;
    const upstash = createFakeUpstash(now);
    const hosts = new Map<string, typeof fetch>();
    vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
      hosts.get(new URL(url).host)!(url, init),
    );

    /** New clients, as a new process builds them. Once dead, nothing it sends gets through. */
    function server(name: string, diesAfter: DiesAfter = {}) {
      const process = { dead: false };
      const die = () => {
        process.dead = true;
        return never();
      };

      const transport = custom({
        async request(args: { method: string; params?: unknown[] }) {
          if (process.dead) return never();
          const result = await rpc.request(args);
          const sent = args.method === "eth_sendRawTransaction" && rpc.state.sent.at(-1)!.name;
          return sent && sent === diesAfter.sending ? die() : result;
        },
      });
      hosts.set(`${name}.invalid`, async (url, init) => {
        if (process.dead) return never();
        const from = upstash.commands.length;
        const reply = await upstash.fetch(url, init);
        const { storing } = diesAfter;
        return storing && upstash.commands.slice(from).some(storing) ? die() : reply;
      });

      const chain = {
        ...createLiveChain({ transport }),
        booking: createMockChain().booking,
      };
      const redis = createRedisClient(`https://${name}.invalid`, "token");
      const store = createRedisStore(redis, `live:10:${TREASURY.toLowerCase()}:`);
      return { process, deps: { chain, store, now } };
    }

    return { ...rpc, clock, server };
  }

  const isPayoutWrite = ([name, key]: Command) =>
    name === "set" && String(key).includes(":payout:0x");

  it.each<[string, DiesAfter, string | undefined]>([
    ["markProcessing is mined", { sending: "markProcessing" }, undefined],
    ["the payout record is stored", { storing: isPayoutWrite }, "DEMO-0001"],
  ])("finishes the order when the first one stops after %s", async (_, diesAfter, refAtStop) => {
    const t = world();
    const first = t.server("first", diesAfter);
    const { quote } = await createQuote(
      {
        ...first.deps,
        rate: async () => ({ thbPerUsdc: "33.80", source: "coinbase", spreadBps: 40 }),
      },
      { qrPayload: qrPayload(), thbAmount: "100", payer: PAYER },
    );
    const { orderId } = quote;
    t.pay({
      orderId,
      payer: quote.payer,
      qrCommitment: quote.qrCommitment,
      thbSatang: BigInt(quote.thbSatang),
      tokenAmount: BigInt(quote.tokenAmount),
    });
    const request = { orderId, txHash: PAY_TX };

    let returned = false;
    settleOrder(first.deps, request).finally(() => {
      returned = true;
    });
    for (let i = 0; !first.process.dead && i < 2_000; i++) {
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(first.process.dead).toBe(true);
    expect(t.order(orderId).status).toBe(PROCESSING);

    const second = t.server("second");
    const { store } = second.deps;
    const payout = () => store.get<{ ref: string }>(`payout:${orderId}`);
    const lock = () => store.get<string>(`order:${orderId}:settle`);
    const settle = () => drive(settleOrder(second.deps, request));
    const held = await lock();
    expect(held).toEqual(expect.any(String));
    expect((await payout())?.ref).toBe(refAtStop);

    // The dead server's lock is good for 150 s.
    t.clock.t += 149;
    expect(await settle()).toEqual({ status: "processing" });
    expect(await lock()).toBe(held);
    expect(t.state.sent).toHaveLength(1);

    t.clock.t += 1;
    const res = await settle();

    expect(res).toMatchObject({ status: "settled", receipt: { ref: "DEMO-0001" } });
    expect(await payout()).toMatchObject({ ref: "DEMO-0001" });
    expect(await store.get("payout:seq")).toBe(1);
    expect(await settle()).toEqual(res);

    await vi.advanceTimersByTimeAsync(600_000);
    expect(returned).toBe(false);
    expect(t.state.sent.map((tx) => tx.name)).toEqual(["markProcessing", "recordSettlement"]);
    expect(t.state.sent[1]!.args).toEqual([orderId, res.receipt!.transRefHash]);
  });
});
