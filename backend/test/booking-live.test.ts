// The live booking client against a fake Arbitrum: no network and no real keys.
import type { BookingResponse, Hex } from "@ethcm/api";
import {
  custom,
  decodeFunctionData,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionResult,
  getAddress,
  parseAbi,
  parseAbiParameters,
  toHex,
  zeroAddress,
  zeroHash,
} from "viem";
import { generatePrivateKey } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getStatus } from "@/app/api/booking/[id]/route";
import { POST as postBooking } from "@/app/api/booking/route";
import { getChain } from "@/lib/chain";
import { BOOKING_ABI } from "@/lib/chain/booking-abi";
import { createLiveBooking } from "@/lib/chain/booking-live";

import { createFakeUpstash } from "./fake-upstash";

const RPC = "http://rpc.invalid";
const BOOKING = getAddress(`0x${"b0".repeat(20)}`);
const SELLER = "0x000000000000000000000000000000000000dEaD";
const TERMS_HASH: Hex = `0x${"7e".repeat(32)}`;
const FROM_BLOCK = 190_000_000;
const TX_HASH: Hex = `0x${"a1".repeat(32)}`;

const COST = 810_000_000_000_000n;
const KLEROS = {
  42161: "0x991d2df165670b9cac3B022f4B68D65b664222ea",
  421614: "0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479",
} as const;

const ACCEPTED = 2;
const DISPUTED = 4;
const RULED = 5;

type OnChain = { status: number; disputeId?: bigint; ruling?: bigint; logs?: Hex[] };

function fakeArbitrum() {
  const state = {
    chainId: 421614,
    bookings: new Map<string, OnChain>(),
    /** false makes BOOKING an address with no contract. */
    deployed: true,
    /** Methods that fail as an unreachable RPC does; "*" is all of them. */
    failing: new Set<string>(),
    /** Every request, in order. */
    requests: [] as { method: string; params: unknown[] }[],
  };

  function bookingResult(data: Hex): Hex {
    const { args } = decodeFunctionData({ abi: BOOKING_ABI, data });
    const found = state.bookings.get(args[0] as string);
    return encodeFunctionResult({
      abi: BOOKING_ABI,
      functionName: "bookings",
      result: [
        zeroAddress,
        zeroAddress,
        0n,
        0n,
        0n,
        0n,
        found ? TERMS_HASH : zeroHash,
        found?.disputeId ?? 0n,
        found?.ruling ?? 0n,
        found?.status ?? 0,
      ],
    });
  }

  function logs(filter: { address: Hex; topics: Hex[] }) {
    const id = filter.topics[1]!;
    const found = state.bookings.get(id);
    return (found?.logs ?? []).map((transactionHash, i) => ({
      address: filter.address,
      topics: encodeEventTopics({
        abi: BOOKING_ABI,
        eventName: "BookingStatusChanged",
        args: { bookingId: id },
      }),
      data: encodeAbiParameters(parseAbiParameters("uint8"), [found!.status]),
      blockHash: TERMS_HASH,
      blockNumber: toHex(FROM_BLOCK + i),
      transactionHash,
      transactionIndex: "0x0",
      logIndex: toHex(i),
      removed: false,
    }));
  }

  async function request({ method, params = [] }: { method: string; params?: unknown[] }) {
    state.requests.push({ method, params });
    if (state.failing.has("*") || state.failing.has(method)) {
      throw new Error(`could not fetch ${RPC}/secret-key`);
    }
    switch (method) {
      case "eth_chainId":
        return toHex(state.chainId);
      case "eth_call": {
        const [{ data, to }] = params as [{ data: Hex; to: Hex }];
        if (getAddress(to) !== BOOKING) {
          return encodeAbiParameters(parseAbiParameters("uint256"), [COST]);
        }
        return state.deployed ? bookingResult(data) : "0x";
      }
      case "eth_getLogs":
        return logs(params[0] as { address: Hex; topics: Hex[] });
      default:
        throw Object.assign(new Error("method not found"), { code: -32601 });
    }
  }

  return { state, request };
}

let arbitrum: ReturnType<typeof fakeArbitrum>;

/** One fetch for both services: the RPC and the Upstash database. */
function stubNetwork() {
  arbitrum = fakeArbitrum();
  const upstash = createFakeUpstash(() => Math.floor(Date.now() / 1000));
  vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
    if (!String(url).startsWith(RPC)) return upstash.fetch(url, init);
    const { id, method, params } = JSON.parse(String(init?.body));
    return Response.json({ jsonrpc: "2.0", id, result: await arbitrum.request({ method, params }) });
  });
}

function bookingSettings() {
  vi.stubEnv("BOOKING_CHAIN_ID", "421614");
  vi.stubEnv("BOOKING_ADDRESS", BOOKING);
  vi.stubEnv("ARBITRUM_RPC_URL", RPC);
  vi.stubEnv("BOOKING_FROM_BLOCK", String(FROM_BLOCK));
}

beforeEach(() => {
  stubNetwork();
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.stubEnv("CHAIN_MODE", "mock");
  vi.stubEnv("BOOKING_MODE", "live");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://upstash.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
  vi.stubEnv("ALLOWED_QR_OR_WALLETS", SELLER);
  vi.stubEnv("PUBLIC_API_URL", undefined);
  for (const name of [
    "TREASURY_ADDRESS",
    "TREASURY_CHAIN_ID",
    "OPERATOR_KEY",
    "OPTIMISM_RPC_URL",
    "QUOTE_SIGNER_KEY",
  ]) {
    vi.stubEnv(name, undefined);
  }
  bookingSettings();
});

afterEach(() => {
  for (const name of Object.keys(globalThis)) {
    if (name.startsWith("ethcm")) delete (globalThis as Record<string, unknown>)[name];
  }
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function book(): Promise<Hex> {
  const res = await postBooking(
    new Request("http://test/api/booking", {
      method: "POST",
      body: JSON.stringify({
        itemRef: "Tour",
        seller: SELLER,
        amountUsdc: "1.00",
        serviceTime: Math.floor(Date.now() / 1000) + 3600,
      }),
    }),
    undefined,
  );
  expect(res.status).toBe(200);
  return ((await res.json()) as BookingResponse).bookingId;
}

const status = (id: Hex) =>
  getStatus(new Request(`http://test/api/booking/${id}`), { params: Promise.resolve({ id }) });

describe("GET /api/booking/:id with BOOKING_MODE=live", () => {
  it("shows the contract's status with no Quick Pay setting", async () => {
    const id = await book();
    arbitrum.state.bookings.set(id, { status: ACCEPTED, logs: [TX_HASH] });

    const res = await status(id);

    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual({ status: "accepted", txHashes: [TX_HASH] });
  });

  it("fails alone when Quick Pay is live and no booking setting is there", async () => {
    vi.stubEnv("CHAIN_MODE", "live");
    vi.stubEnv("BOOKING_MODE", undefined);
    vi.stubEnv("TREASURY_ADDRESS", BOOKING);
    vi.stubEnv("OPERATOR_KEY", generatePrivateKey());
    vi.stubEnv("OPTIMISM_RPC_URL", RPC);
    for (const name of ["BOOKING_CHAIN_ID", "BOOKING_ADDRESS", "BOOKING_FROM_BLOCK"]) {
      vi.stubEnv(name, undefined);
    }
    vi.stubEnv("ARBITRUM_RPC_URL", undefined);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(getChain().treasury).toMatchObject({ chainId: 10, contract: BOOKING });
    const id = await book();
    const res = await status(id);

    expect(await res.json()).toMatchObject({ error: { code: "CHAIN_ERROR" } });
    expect(logged.mock.calls.join()).toContain("BOOKING_ADDRESS");
  });

  it("reads the mock when BOOKING_MODE is mock and Quick Pay is live", async () => {
    vi.stubEnv("CHAIN_MODE", "live");
    vi.stubEnv("BOOKING_MODE", "mock");
    vi.stubEnv("TREASURY_ADDRESS", BOOKING);
    vi.stubEnv("OPERATOR_KEY", generatePrivateKey());
    vi.stubEnv("OPTIMISM_RPC_URL", RPC);

    const res = await status(await book());

    expect(await res.json()).toStrictEqual({ status: "none", txHashes: [] });
    expect(arbitrum.state.requests).toEqual([]);
  });

  it.each<[number, Partial<OnChain>, object]>([
    [DISPUTED, {}, { status: "disputed", disputeId: "0" }],
    [RULED, {}, { status: "ruled", disputeId: "0", ruling: 0 }],
    [RULED, { disputeId: 225n, ruling: 3n }, { status: "ruled", disputeId: "225", ruling: 3 }],
  ])("answers status %i without the terms hash (case %#)", async (value, fields, body) => {
    const id = await book();
    arbitrum.state.bookings.set(id, { status: value, ...fields });

    const res = await status(id);

    expect(await res.json()).toStrictEqual({ ...body, txHashes: [] });
  });

  it("is CHAIN_ERROR, never none, when the RPC is down, and logs no URL", async () => {
    const id = await book();
    arbitrum.state.failing.add("*");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await status(id);

    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: { code: "CHAIN_ERROR" } });
    expect(logged.mock.calls.join()).not.toContain("rpc.invalid");
  });
});

const ID: Hex = `0x${"1d".repeat(32)}`;
const CHAIN_ERROR = { code: "CHAIN_ERROR" };

/** The client alone, with no retries so a failure does not wait. */
const client = () =>
  createLiveBooking({ transport: custom({ request: arbitrum.request }, { retryCount: 0 }) });

/** The booking as the client reads it, when the contract holds `onChain`. */
async function read(onChain: OnChain) {
  arbitrum.state.bookings.set(ID, onChain);
  return client().getBooking(ID);
}

const requested = (method: string) => arbitrum.state.requests.filter((r) => r.method === method);

describe("getBooking", () => {
  it.each(
    ["none", "offered", "accepted", "released", "disputed", "ruled", "refunded"].entries().toArray(),
  )("reads status %i as %s", async (value, name) => {
    await expect(read({ status: value })).resolves.toMatchObject({ status: name });
  });

  it("gives the terms hash, which is zero for no booking", async () => {
    await expect(read({ status: ACCEPTED })).resolves.toMatchObject({ termsHash: TERMS_HASH });
    await expect(client().getBooking(`0x${"2e".repeat(32)}`)).resolves.toStrictEqual({
      status: "none",
      termsHash: zeroHash,
      txHashes: [],
    });
  });

  it("gives dispute id 0 and no ruling while disputed", async () => {
    await expect(read({ status: DISPUTED, ruling: 2n })).resolves.toStrictEqual({
      status: "disputed",
      disputeId: 0n,
      termsHash: TERMS_HASH,
      txHashes: [],
    });
  });

  it("gives dispute id 0 and ruling 0 once ruled", async () => {
    await expect(read({ status: RULED })).resolves.toStrictEqual({
      status: "ruled",
      disputeId: 0n,
      ruling: 0,
      termsHash: TERMS_HASH,
      txHashes: [],
    });
  });

  it.each([0, 1, 2, 3, 6])("gives neither for status %i", async (value) => {
    const booking = await read({ status: value, disputeId: 7n, ruling: 2n });
    expect(booking).not.toHaveProperty("disputeId");
    expect(booking).not.toHaveProperty("ruling");
  });

  it.each<[string, OnChain]>([
    ["an unknown status", { status: 7 }],
    ["an unknown ruling", { status: RULED, ruling: 4n }],
  ])("is CHAIN_ERROR for %s", async (_name, onChain) => {
    await expect(read(onChain)).rejects.toMatchObject(CHAIN_ERROR);
  });

  it.each<[string, () => void]>([
    ["the RPC is on another chain", () => (arbitrum.state.chainId = 42161)],
    ["the RPC is down", () => arbitrum.state.failing.add("*")],
    ["the address has no code", () => (arbitrum.state.deployed = false)],
    ["only the booking read fails", () => arbitrum.state.failing.add("eth_call")],
  ])("is CHAIN_ERROR when %s", async (_name, breakIt) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    breakIt();
    await expect(read({ status: ACCEPTED })).rejects.toMatchObject(CHAIN_ERROR);
  });

  it.each<[string, () => void, () => void]>([
    [
      "another chain",
      () => (arbitrum.state.chainId = 42161),
      () => (arbitrum.state.chainId = 421614),
    ],
    [
      "no answer",
      () => arbitrum.state.failing.add("eth_chainId"),
      () => arbitrum.state.failing.clear(),
    ],
  ])("asks for the chain id again after %s, and once it matches no more", async (_n, bad, good) => {
    const booking = client();
    bad();
    await expect(booking.getBooking(ID)).rejects.toMatchObject(CHAIN_ERROR);
    expect(requested("eth_call")).toEqual([]);

    good();
    arbitrum.state.requests.length = 0;
    await booking.getBooking(ID);
    await booking.getBooking(ID);
    expect(requested("eth_chainId")).toHaveLength(1);
  });

  it("still shows the status when only the logs fail, and logs that without the URL", async () => {
    arbitrum.state.failing.add("eth_getLogs");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(read({ status: ACCEPTED, logs: [TX_HASH] })).resolves.toMatchObject({
      status: "accepted",
      txHashes: [],
    });

    expect(logged).toHaveBeenCalledTimes(1);
    const line = String(logged.mock.calls[0]);
    expect(line).toContain("[url]");
    expect(line).not.toContain("rpc.invalid");
    expect(line).not.toContain("secret-key");
  });

  it("asks for this booking's logs from BOOKING_FROM_BLOCK, oldest first", async () => {
    const later: Hex = `0x${"a2".repeat(32)}`;
    const booking = await read({ status: ACCEPTED, logs: [TX_HASH, later] });

    expect(booking.txHashes).toEqual([TX_HASH, later]);
    const [topic] = encodeEventTopics({ abi: BOOKING_ABI, eventName: "BookingStatusChanged" });
    expect(requested("eth_getLogs")[0]!.params).toEqual([
      { address: BOOKING, topics: [topic, ID], fromBlock: toHex(FROM_BLOCK), toBlock: "latest" },
    ]);
  });
});

describe("arbitrationCost", () => {
  const EXTRA_DATA = encodeAbiParameters(parseAbiParameters("uint256, uint256, uint256"), [8n, 3n, 1n]);
  const abi = parseAbi(["function arbitrationCost(bytes extraData) view returns (uint256)"]);

  it.each([421614, 42161] as const)("asks KlerosCore on chain %i", async (chainId) => {
    vi.stubEnv("BOOKING_CHAIN_ID", String(chainId));
    arbitrum.state.chainId = chainId;

    await expect(client().arbitrationCost(EXTRA_DATA)).resolves.toBe(COST);

    const [call] = requested("eth_call")[0]!.params as [{ to: Hex; data: Hex }];
    expect(getAddress(call.to)).toBe(KLEROS[chainId]);
    expect(decodeFunctionData({ abi, data: call.data }).args).toEqual([EXTRA_DATA]);
  });

  it.each<[string, () => void]>([
    ["the call fails", () => arbitrum.state.failing.add("eth_call")],
    ["the RPC is on another chain", () => (arbitrum.state.chainId = 42161)],
  ])("is CHAIN_ERROR when %s", async (_name, breakIt) => {
    breakIt();
    await expect(client().arbitrationCost(EXTRA_DATA)).rejects.toMatchObject(CHAIN_ERROR);
  });
});

describe("settings", () => {
  it("is on Arbitrum One unless BOOKING_CHAIN_ID says Sepolia", () => {
    expect(createLiveBooking()).toMatchObject({ chainId: 421614, contract: BOOKING });
    vi.stubEnv("BOOKING_CHAIN_ID", undefined);
    expect(createLiveBooking().chainId).toBe(42161);
  });

  it.each(["BOOKING_ADDRESS", "ARBITRUM_RPC_URL", "BOOKING_FROM_BLOCK"])("needs %s", (name) => {
    vi.stubEnv(name, "");
    expect(() => createLiveBooking()).toThrow(`${name} is required`);
  });

  // The whole message is compared, so none of it can come from the value.
  const chainId = "BOOKING_CHAIN_ID must be 42161 or 421614";
  const contract = "BOOKING_ADDRESS is not a valid contract address";
  const fromBlock = "BOOKING_FROM_BLOCK must be a positive whole number";

  it.each([
    ["BOOKING_CHAIN_ID", "1", chainId],
    ["BOOKING_ADDRESS", "0xnope", contract],
    ["BOOKING_ADDRESS", zeroAddress, contract],
    ["ARBITRUM_RPC_URL", "wss://secret.invalid", "ARBITRUM_RPC_URL is not an http(s) URL"],
    ["BOOKING_FROM_BLOCK", "0", fromBlock],
    ["BOOKING_FROM_BLOCK", "-1", fromBlock],
    ["BOOKING_FROM_BLOCK", "1.5", fromBlock],
    ["BOOKING_FROM_BLOCK", "0x10", fromBlock],
  ])("refuses %s=%j without repeating it", (name, value, message) => {
    vi.stubEnv(name, value);
    expect(() => createLiveBooking()).toThrow(expect.objectContaining({ message }));
  });
});
