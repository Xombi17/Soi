// The live booking client against a fake Arbitrum: no network and no real keys.
import type { BookingResponse, Hex } from "@ethcm/api";
import {
  decodeFunctionData,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionResult,
  getAddress,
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

import { createFakeUpstash } from "./fake-upstash";

const RPC = "http://rpc.invalid";
const BOOKING = getAddress(`0x${"b0".repeat(20)}`);
const SELLER = "0x000000000000000000000000000000000000dEaD";
const TERMS_HASH: Hex = `0x${"7e".repeat(32)}`;
const FROM_BLOCK = 190_000_000;
const TX_HASH: Hex = `0x${"a1".repeat(32)}`;

const ACCEPTED = 2;

type OnChain = { status: number; disputeId?: bigint; ruling?: bigint; logs?: Hex[] };

function fakeArbitrum() {
  const state = {
    chainId: 421614,
    bookings: new Map<string, OnChain>(),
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
    switch (method) {
      case "eth_chainId":
        return toHex(state.chainId);
      case "eth_call": {
        const [{ data, to }] = params as [{ data: Hex; to: Hex }];
        expect(getAddress(to)).toBe(BOOKING);
        return bookingResult(data);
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
});
