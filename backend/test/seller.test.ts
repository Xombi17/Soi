// The seller agent against fake chains: no network, and only throwaway keys.
import type { BookingRequest, Hex } from "@ethcm/api";
import {
  custom,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionResult,
  getAddress,
  keccak256,
  parseAbiParameters,
  parseTransaction,
  recoverTransactionAddress,
  stringToBytes,
  toHex,
  zeroAddress,
  zeroHash,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getAnswer, POST as postSeller } from "@/app/api/booking/[id]/seller/route";
import { POST as postBooking } from "@/app/api/booking/route";
import { createBooking, writeTerms } from "@/lib/booking";
import type { ChainOffer } from "@/lib/chain";
import { BOOKING_ABI } from "@/lib/chain/booking-abi";
import { askSeller, LOCK_SECONDS, type SellerDeps, sellerAnswer } from "@/lib/seller/agent";
import { type AcceptResult, createSellerWallet } from "@/lib/seller/wallet";
import { createMemoryStore } from "@/lib/store/memory";

import { createFakeUpstash } from "./fake-upstash";

const NOW = 1_800_000_000;
const DAY = 86_400;
const AGENT = privateKeyToAccount(generatePrivateKey()).address;
const OTHER = "0x000000000000000000000000000000000000bEEF";
const CONTRACT = getAddress(`0x${"b0".repeat(20)}`);
const TX: Hex = `0x${"a1".repeat(32)}`;
const UNKNOWN = `0x${"ab".repeat(32)}`;

type Terms = Parameters<typeof writeTerms>[0];

async function setup({
  item = "Cooking class",
  amount = "5.00",
  seller = AGENT as Hex,
  complaintMinutes = 24 * 60,
} = {}) {
  let time = NOW;
  const now = () => time;
  const store = createMemoryStore({ now });
  vi.stubEnv("ALLOWED_QR_OR_WALLETS", seller);
  const input: BookingRequest = {
    itemRef: item,
    seller,
    amountUsdc: amount,
    serviceTime: NOW + 3 * DAY,
    acceptMinutes: 60,
    complaintMinutes,
  };
  const booked = await createBooking({ store, now }, input, "http://api.test");
  const id = booked.bookingId;
  const terms: Terms = {
    bookingId: id,
    itemRef: item,
    seller,
    amount: BigInt(Math.round(Number(amount) * 1e6)),
    serviceTime: booked.serviceTime,
    acceptDeadline: booked.acceptDeadline,
    complaintWindow: booked.complaintWindow,
  };
  const offer: ChainOffer = {
    status: "offered",
    seller,
    amount: terms.amount,
    serviceTime: BigInt(booked.serviceTime),
    acceptDeadline: BigInt(booked.acceptDeadline),
    complaintWindow: BigInt(booked.complaintWindow),
    termsHash: booked.termsHash,
    chainTime: BigInt(NOW),
  };

  const sends: Hex[] = [];
  const chain = { offer, result: { outcome: "mined", hash: TX } as AcceptResult, lands: true };
  const deps: SellerDeps = {
    store,
    booking: { getOffer: async () => ({ ...chain.offer }) },
    wallet: {
      address: AGENT,
      async accept(bookingId) {
        sends.push(bookingId);
        if (chain.lands) chain.offer.status = "accepted";
        return chain.result;
      },
    },
  };
  return {
    deps,
    chain,
    sends,
    id,
    terms,
    store,
    tick: (seconds: number) => (time += seconds),
    ask: () => askSeller(deps, id),
  };
}

const failed = (answer: { checks: { name: string; ok: boolean }[] }) =>
  answer.checks.filter((c) => !c.ok).map((c) => c.name);

const hashOf = (terms: Terms) => keccak256(stringToBytes(writeTerms(terms)));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("rules", () => {
  it("accepts a booking that passes every rule, and keeps the answer", async () => {
    const s = await setup();
    const answer = await s.ask();
    expect(answer).toMatchObject({ decision: "accepted", seller: AGENT, txHash: TX });
    expect(answer.checks.map((c) => [c.name, c.ok])).toEqual([
      ["terms", true],
      ["seller", true],
      ["price", true],
      ["deadline", true],
      ["complaint window", true],
    ]);
    expect(answer.checks[2]!.note).toBe("The price is right: 5 USDC");
    expect(s.sends).toEqual([s.id]);
    expect(await sellerAnswer(s.store, s.id)).toEqual(answer);
  });

  it.each([
    ["Cooking class", "5.00"],
    ["Scooter rental", "4.50"],
    ["Guided tour", "4.00"],
    ["Testnet demo: Doi Suthep sunrise tour", "1.00"],
  ])("takes %s at %s USDC", async (item, amount) => {
    const s = await setup({ item, amount });
    expect((await s.ask()).decision).toBe("accepted");
  });

  it.each([
    ["an item not on the list", { item: "Helicopter ride" }, "price"],
    ["a price below the list", { amount: "4.99" }, "price"],
    ["another seller", { seller: OTHER as Hex }, "seller"],
    ["a complaint window over 7 days", { complaintMinutes: 7 * 24 * 60 + 1 }, "complaint window"],
  ])("refuses %s and sends nothing", async (_, options, name) => {
    const s = await setup(options);
    const answer = await s.ask();
    expect(answer.decision).toBe("refused");
    expect(failed(answer)).toEqual([name]);
    expect(s.sends).toEqual([]);
    expect(await sellerAnswer(s.store, s.id)).toEqual(answer);
    expect(await s.ask()).toEqual(answer);
  });

  it("allows exactly 7 days and exactly 30 seconds", async () => {
    const s = await setup({ complaintMinutes: 7 * 24 * 60 });
    s.chain.offer.chainTime = s.chain.offer.acceptDeadline - 30n;
    expect((await s.ask()).decision).toBe("accepted");
  });

  it("refuses 29 seconds before the deadline, on the chain's clock", async () => {
    const s = await setup();
    s.chain.offer.chainTime = s.chain.offer.acceptDeadline - 29n;
    const answer = await s.ask();
    expect(failed(answer)).toEqual(["deadline"]);
    expect(s.sends).toEqual([]);
    s.chain.offer.chainTime = BigInt(NOW);
    expect((await s.ask()).decision).toBe("accepted");
  });

  // The payer chooses what goes into offer: the hash may stay while the amount drops, or may be
  // made to fit the changed numbers.
  it.each([
    ["a lower amount under the stored hash", (o: ChainOffer) => (o.amount = 4_000_000n)],
    ["another service time", (o: ChainOffer) => (o.serviceTime += 1n)],
    ["another accept deadline", (o: ChainOffer) => (o.acceptDeadline += 1n)],
    ["a longer complaint window", (o: ChainOffer) => (o.complaintWindow += 1n)],
    ["another hash", (o: ChainOffer) => (o.termsHash = zeroHash)],
    ["a time no date can hold", (o: ChainOffer) => (o.serviceTime = 2n ** 64n - 1n)],
  ])("refuses an offer with %s", async (_, tamper) => {
    const s = await setup();
    tamper(s.chain.offer);
    const answer = await s.ask();
    expect(answer.decision).toBe("refused");
    expect(failed(answer)).toContain("terms");
    expect(s.sends).toEqual([]);
  });

  it("refuses a changed offer whose hash was made to match it", async () => {
    const s = await setup();
    s.chain.offer.amount = 5_000_001n;
    s.chain.offer.termsHash = hashOf({ ...s.terms, amount: 5_000_001n });
    const answer = await s.ask();
    expect(failed(answer)).toEqual(["terms"]);
    expect(s.sends).toEqual([]);
  });
});

describe("chain state", () => {
  it("waits while the offer is not on chain, and keeps no answer", async () => {
    const s = await setup();
    s.chain.offer.status = "none";
    s.chain.offer.seller = zeroAddress;
    expect(await s.ask()).toEqual({ decision: "waiting", seller: AGENT, checks: [] });
    await expect(sellerAnswer(s.store, s.id)).rejects.toMatchObject({ code: "TX_NOT_FOUND" });
    expect(s.sends).toEqual([]);
  });

  it.each(["accepted", "released", "disputed", "ruled"] as const)(
    "answers accepted for %s and sends nothing",
    async (status) => {
      const s = await setup();
      s.chain.offer.status = status;
      expect((await s.ask()).decision).toBe("accepted");
      expect(s.sends).toEqual([]);
    },
  );

  it("refuses a cancelled booking", async () => {
    const s = await setup();
    s.chain.offer.status = "refunded";
    const answer = await s.ask();
    expect(answer.decision).toBe("refused");
    expect(failed(answer)).toEqual(["booking"]);
    expect(s.sends).toEqual([]);
  });

  it("does not know a booking made elsewhere", async () => {
    const s = await setup();
    await expect(askSeller(s.deps, UNKNOWN)).rejects.toMatchObject({ code: "TX_NOT_FOUND" });
    expect(s.sends).toEqual([]);
  });
});

describe("sending", () => {
  it("sends once for requests at the same time", async () => {
    const s = await setup();
    const answers = await Promise.all([s.ask(), s.ask(), s.ask()]);
    expect(s.sends).toEqual([s.id]);
    expect(answers.map((a) => a.decision).sort()).toEqual(["accepted", "waiting", "waiting"]);
    expect((await s.ask()).decision).toBe("accepted");
    expect(s.sends).toEqual([s.id]);
  });

  it("looks again once it holds the lock", async () => {
    const s = await setup();
    let reads = 0;
    s.deps.booking.getOffer = async () => ({
      ...s.chain.offer,
      // Another request accepted between this one's first look and its lock.
      status: reads++ === 0 ? "offered" : "accepted",
    });
    expect((await s.ask()).decision).toBe("accepted");
    expect(s.sends).toEqual([]);
  });

  it("settles a lost reply by reading the chain", async () => {
    const s = await setup();
    s.chain.result = { outcome: "unknown", error: new Error("reply lost") };
    const answer = await s.ask();
    expect(answer.decision).toBe("accepted");
    expect(answer).not.toHaveProperty("txHash");
    expect(answer.checks).toHaveLength(5);
  });

  it("holds the lock while a tx may still be unmined", async () => {
    vi.useFakeTimers();
    const s = await setup();
    s.chain.lands = false;
    s.chain.result = { outcome: "pending", hash: TX };
    const asked = s.ask();
    await vi.advanceTimersByTimeAsync(11_000);
    expect(await asked).toMatchObject({ decision: "waiting", txHash: TX });
    expect(await s.ask()).toMatchObject({ decision: "waiting" });
    expect(s.sends).toEqual([s.id]);
    s.tick(LOCK_SECONDS);
    s.chain.offer.status = "accepted";
    expect((await s.ask()).decision).toBe("accepted");
    expect(s.sends).toEqual([s.id]);
  });

  it("fails with CHAIN_ERROR and frees the lock when nothing was sent", async () => {
    const s = await setup();
    s.chain.lands = false;
    s.chain.result = { outcome: "unsent", error: new Error("revert") };
    await expect(s.ask()).rejects.toMatchObject({ code: "CHAIN_ERROR" });
    s.chain.lands = true;
    s.chain.result = { outcome: "mined", hash: TX };
    expect((await s.ask()).decision).toBe("accepted");
    expect(s.sends).toHaveLength(2);
  });
});

/** Answers what the wallet asks an Arbitrum Sepolia node, and applies the accept it is sent. */
function fakeNode() {
  const state = {
    chainId: 421614,
    status: 1,
    offer: undefined as undefined | Omit<ChainOffer, "status" | "chainTime">,
    raw: [] as Hex[],
    methods: [] as string[],
    fail: {} as Record<string, string>,
    receipt: "0x1",
  };
  async function request({ method, params = [] }: { method: string; params?: unknown[] }) {
    state.methods.push(method);
    if (state.fail[method]) throw new Error(state.fail[method]);
    const block = { timestamp: toHex(NOW), baseFeePerGas: "0x1", number: "0x2", transactions: [] };
    switch (method) {
      case "eth_chainId":
        return toHex(state.chainId);
      case "eth_call": {
        const [{ data }] = params as [{ data: Hex }];
        if (decodeFunctionData({ abi: BOOKING_ABI, data }).functionName === "accept") return "0x";
        const o = state.offer;
        return encodeFunctionResult({
          abi: BOOKING_ABI,
          functionName: "bookings",
          result: [
            zeroAddress,
            o?.seller ?? zeroAddress,
            o?.amount ?? 0n,
            o?.serviceTime ?? 0n,
            o?.acceptDeadline ?? 0n,
            o?.complaintWindow ?? 0n,
            o?.termsHash ?? zeroHash,
            0n,
            0n,
            state.status,
          ],
        });
      }
      case "eth_estimateGas":
        return "0x5208";
      case "eth_getTransactionCount":
        return "0x3";
      case "eth_maxPriorityFeePerGas":
        return "0x1";
      case "eth_blockNumber":
        return "0x2";
      case "eth_getBlockByNumber":
        return block;
      case "eth_getLogs":
        return [];
      case "eth_sendRawTransaction":
        state.raw.push((params as [Hex])[0]);
        state.status = 2;
        return TX;
      case "eth_getTransactionReceipt":
        return {
          status: state.receipt,
          transactionHash: TX,
          blockNumber: "0x2",
          blockHash: TX,
          transactionIndex: "0x0",
          from: zeroAddress,
          to: CONTRACT,
          logs: [],
          logsBloom: "0x00",
          cumulativeGasUsed: "0x1",
          gasUsed: "0x1",
          effectiveGasPrice: "0x1",
          type: "0x2",
          contractAddress: null,
        };
      case "eth_getTransactionByHash":
        return null;
      default:
        throw Object.assign(new Error("method not found"), { code: -32601 });
    }
  }
  return { state, request };
}

describe("wallet", () => {
  const key = generatePrivateKey();
  const wallet = (node: ReturnType<typeof fakeNode>) =>
    createSellerWallet({
      key,
      chainId: 421614,
      contract: CONTRACT,
      url: "https://rpc.invalid",
      transport: custom({ request: node.request }, { retryCount: 0 }),
    });

  it("signs only accept of that id, value 0, to the contract, on 421614", async () => {
    const node = fakeNode();
    expect(await wallet(node).accept(TX)).toEqual({ outcome: "mined", hash: TX });
    expect(node.state.raw).toHaveLength(1);
    const tx = parseTransaction(node.state.raw[0]!);
    expect(tx).toMatchObject({ chainId: 421614, to: CONTRACT.toLowerCase(), nonce: 3 });
    expect(tx.value ?? 0n).toBe(0n);
    expect(decodeFunctionData({ abi: BOOKING_ABI, data: tx.data! })).toEqual({
      functionName: "accept",
      args: [TX],
    });
    const from = await recoverTransactionAddress({
      serializedTransaction: node.state.raw[0] as `0x02${string}`,
    });
    expect(from).toBe(privateKeyToAccount(key).address);
    // Simulated before the send.
    const { methods } = node.state;
    expect(methods.indexOf("eth_call")).toBeLessThan(methods.indexOf("eth_sendRawTransaction"));
  });

  it("sends nothing when the RPC is on another chain", async () => {
    const node = fakeNode();
    node.state.chainId = 42161;
    expect((await wallet(node).accept(TX)).outcome).toBe("unsent");
    expect(node.state.raw).toEqual([]);
  });

  it("sends nothing when the simulation fails", async () => {
    const node = fakeNode();
    node.state.fail.eth_call = "execution reverted: not offered";
    expect((await wallet(node).accept(TX)).outcome).toBe("unsent");
    expect(node.state.raw).toEqual([]);
  });

  it("tells a lost send from a reverted tx", async () => {
    const lost = fakeNode();
    lost.state.fail.eth_sendRawTransaction = "socket hang up";
    expect((await wallet(lost).accept(TX)).outcome).toBe("unknown");
    const reverted = fakeNode();
    reverted.state.receipt = "0x0";
    expect(await wallet(reverted).accept(TX)).toEqual({ outcome: "reverted", hash: TX });
  });

  it.each([42161, 1])("is not built for chain %i", (chainId) => {
    expect(() =>
      createSellerWallet({ key, chainId, contract: CONTRACT, url: "https://rpc.invalid" }),
    ).toThrow("421614");
  });

  it("keeps the key out of its errors", async () => {
    const node = fakeNode();
    node.state.fail.eth_sendRawTransaction = `bad node ${key} ${key.slice(2).toUpperCase()}`;
    const result = await wallet(node).accept(TX);
    const error = "error" in result ? result.error! : undefined;
    const text = `${error?.message} ${error?.stack} ${String(error?.cause)}`;
    expect(text).toContain("[key]");
    expect(text.toLowerCase()).not.toContain(key.slice(2).toLowerCase());
    expect(() =>
      createSellerWallet({
        key: `${key}00`,
        chainId: 421614,
        contract: CONTRACT,
        url: "https://rpc.invalid",
      }),
    ).toThrow(/^SELLER_AGENT_KEY is not a valid private key$/);
  });
});

describe("routes", () => {
  const RPC = "https://rpc.invalid";
  let node: ReturnType<typeof fakeNode>;
  let ip = 0;

  const context = (id: string) => ({ params: Promise.resolve({ id }) });
  const request = (method: string, from = `10.0.0.${ip}`) =>
    new Request("http://api.test/x", { method, headers: { "x-forwarded-for": from } });
  const post = (id: string, from?: string) => postSeller(request("POST", from), context(id));
  const get = (id: string) => getAnswer(request("GET"), context(id));

  async function live({ key = generatePrivateKey() as string, chain = "421614" } = {}) {
    node = fakeNode();
    const upstash = createFakeUpstash(() => Math.floor(Date.now() / 1000));
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
      if (!String(url).startsWith(RPC)) return upstash.fetch(url, init);
      const { id, method, params } = JSON.parse(String(init?.body));
      try {
        const result = await node.request({ method, params });
        return Response.json({ jsonrpc: "2.0", id, result });
      } catch (e) {
        const error = { code: -32603, message: (e as Error).message };
        return Response.json({ jsonrpc: "2.0", id, error });
      }
    });
    const seller = privateKeyToAccount(key as Hex).address;
    vi.stubEnv("VERCEL_ENV", undefined);
    vi.stubEnv("CHAIN_MODE", "mock");
    vi.stubEnv("BOOKING_MODE", "live");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://upstash.invalid");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    vi.stubEnv("BOOKING_CHAIN_ID", chain);
    vi.stubEnv("BOOKING_ADDRESS", CONTRACT);
    vi.stubEnv("BOOKING_FROM_BLOCK", "1");
    vi.stubEnv("ARBITRUM_RPC_URL", RPC);
    vi.stubEnv("ALLOWED_QR_OR_WALLETS", seller);
    vi.stubEnv("SELLER_AGENT_KEY", key);
    // Settings are read once per process.
    for (const name of Object.keys(globalThis)) {
      if (name.startsWith("ethcm")) Reflect.deleteProperty(globalThis, name);
    }

    const res = await postBooking(
      new Request("http://api.test/api/booking", {
        method: "POST",
        headers: { "x-forwarded-for": `10.1.0.${++ip}` },
        body: JSON.stringify({
          itemRef: "Cooking class",
          seller,
          amountUsdc: "5.00",
          serviceTime: NOW + DAY,
        }),
      }),
      undefined as never,
    );
    const booked = (await res.json()) as Record<string, never>;
    node.state.offer = {
      seller,
      amount: 5_000_000n,
      serviceTime: BigInt(booked.serviceTime),
      acceptDeadline: BigInt(booked.acceptDeadline),
      complaintWindow: BigInt(booked.complaintWindow),
      termsHash: booked.termsHash,
    };
    return { id: booked.bookingId as Hex, seller, key };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW * 1000);
  });
  afterEach(() => {
    for (const name of Object.keys(globalThis)) {
      if (name.startsWith("ethcm")) Reflect.deleteProperty(globalThis, name);
    }
  });

  it("accepts over HTTP and serves the answer", async () => {
    const { id, seller } = await live();
    expect((await get(id)).status).toBe(404);
    const res = await post(id);
    expect(res.status).toBe(200);
    const answer = await res.json();
    expect(answer).toMatchObject({ decision: "accepted", seller, txHash: TX });
    expect(node.state.raw).toHaveLength(1);
    expect(await (await get(id)).json()).toEqual(answer);
    expect((await post(UNKNOWN)).status).toBe(404);
  });

  it.each([
    ["no key", { SELLER_AGENT_KEY: "" }],
    ["mock booking", { BOOKING_MODE: "mock" }],
  ])("is off with %s", async (_, env) => {
    const { id } = await live();
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    for (const res of [await post(id), await get(id)]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({
        error: { code: "NOT_ALLOWED", message: "the seller agent is off" },
      });
    }
    expect(node.state.raw).toEqual([]);
  });

  it("refuses to start with a key on another chain", async () => {
    const { id } = await live({ chain: "42161" });
    const res = await post(id);
    expect(res.status).toBe(500);
    expect(node.state.raw).toEqual([]);
    expect(String(vi.mocked(console.error).mock.calls)).toContain("must be 421614");
  });

  it("allows 20 a minute, as the page asks every 4 seconds", async () => {
    const { id } = await live();
    for (let i = 0; i < 20; i++) expect((await post(id, "10.9.9.9")).status).toBe(200);
    expect((await post(id, "10.9.9.9")).status).toBe(429);
  });

  it.each(["eth_call", "eth_getTransactionCount", "eth_sendRawTransaction"])(
    "never answers or logs the key when %s fails",
    async (method) => {
      const logs: string[] = [];
      for (const level of ["log", "warn", "error"] as const) {
        vi.spyOn(console, level).mockImplementation((...args) => void logs.push(args.join(" ")));
      }
      const { id, key } = await live();
      const hex = key.slice(2);
      // Only the wallet's calls: the read of the booking must still work.
      const request = node.request;
      node.request = async (call) => {
        const [first] = (call.params ?? []) as [{ data?: Hex }];
        const reading =
          call.method === "eth_call" &&
          decodeFunctionData({ abi: BOOKING_ABI, data: first.data! }).functionName === "bookings";
        if (call.method === method && !reading) throw new Error(`node echoed ${key} and ${hex}`);
        return request(call);
      };
      // Each read of the clock moves it on, so the wait for the chain ends soon.
      let spent = 0;
      vi.spyOn(Date, "now").mockImplementation(() => NOW * 1000 + (spent += 2_000));
      const res = await post(id);
      const seen = `${await res.text()}\n${logs.join("\n")}`.toLowerCase();
      expect(res.status).toBe(502);
      // The safe logger drops third-party `details`, so the scrubbed key marker may be absent;
      // what matters is that neither the key nor its hex form appears in the response or logs.
      expect(seen).not.toContain(hex.toLowerCase());
      expect(seen).not.toContain(key.toLowerCase());
    },
    20_000,
  );
});

