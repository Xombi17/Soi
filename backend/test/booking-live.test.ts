// The live booking client against a fake Arbitrum: no network and no real keys.
import { writeFile } from "node:fs/promises";
import { isAbsolute } from "node:path";

import type { BookingResponse, Hex } from "@ethcm/api";
import {
  custom,
  decodeFunctionData,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionResult,
  getAddress,
  keccak256,
  parseAbi,
  parseAbiParameters,
  stringToBytes,
  toEventSelector,
  toHex,
  zeroAddress,
  zeroHash,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getStatus } from "@/app/api/booking/[id]/route";
import { POST as postDispute } from "@/app/api/booking/[id]/dispute/route";
import { GET as getEvidence, POST as postEvidence } from "@/app/api/booking/[id]/evidence/route";
import { POST as postBooking } from "@/app/api/booking/route";
import { getChain } from "@/lib/chain";
import { BOOKING_ABI } from "@/lib/chain/booking-abi";
import { createLiveBooking } from "@/lib/chain/booking-live";
import { evidenceMessage } from "@/lib/evidence-message";

import { bookingReply } from "../../agent/test/tourist-concierge.fixture.mjs";
import { createFakeUpstash } from "./fake-upstash";

const RPC = "https://rpc.invalid";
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
const RULED_TOPIC = toEventSelector("Ruled(bytes32,uint256,uint256,uint256)");

type RulingLog = {
  ruling: bigint;
  payerPaid: bigint;
  sellerPaid: bigint;
  address?: Hex;
  bookingId?: Hex;
  transactionHash?: Hex | null;
  blockHash?: Hex | null;
  blockNumber?: Hex | null;
  removed?: boolean;
};

type OnChain = {
  status: number;
  payer?: Hex;
  termsHash?: Hex;
  amount?: bigint;
  disputeId?: bigint;
  ruling?: bigint;
  logs?: Hex[];
  rulingLogs?: RulingLog[];
};

function fakeArbitrum() {
  const state = {
    chainId: 421614,
    bookings: new Map<string, OnChain>(),
    /** false makes BOOKING an address with no contract. */
    deployed: true,
    /** Methods that fail as an unreachable RPC does; "*" is all of them. */
    failing: new Set<string>(),
    rulingLogsUnavailable: false,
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
        found?.payer ?? (found ? SELLER : zeroAddress),
        found ? SELLER : zeroAddress,
        found?.amount ?? 0n,
        0n,
        0n,
        0n,
        found?.termsHash ?? (found ? TERMS_HASH : zeroHash),
        found?.disputeId ?? 0n,
        found?.ruling ?? 0n,
        found?.status ?? 0,
      ],
    });
  }

  function logs(filter: { address: Hex; topics: Hex[] }) {
    const id = filter.topics[1]!;
    const found = state.bookings.get(id);
    if (filter.topics[0] === RULED_TOPIC) {
      if (state.rulingLogsUnavailable) throw new Error(`could not fetch ${RPC}/secret-key`);
      return (found?.rulingLogs ?? []).map((log, i) => ({
        address: log.address ?? filter.address,
        topics: [RULED_TOPIC, log.bookingId ?? id],
        data: encodeAbiParameters(parseAbiParameters("uint256, uint256, uint256"), [
          log.ruling, log.sellerPaid, log.payerPaid,
        ]),
        blockHash: log.blockHash === undefined ? TERMS_HASH : log.blockHash,
        blockNumber: log.blockNumber === undefined ? toHex(FROM_BLOCK + i) : log.blockNumber,
        transactionHash: log.transactionHash === undefined ? TX_HASH : log.transactionHash,
        transactionIndex: "0x0",
        logIndex: toHex(i),
        removed: log.removed ?? false,
      }));
    }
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
  vi.stubEnv("AUTH_REQUIRED", "off");
  vi.stubEnv("APP_CHECK", "off");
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

async function createTerms(amountUsdc = "1.00"): Promise<BookingResponse> {
  const res = await postBooking(
    new Request("http://test/api/booking", {
      method: "POST",
      body: JSON.stringify({
        itemRef: "Tour",
        seller: SELLER,
        amountUsdc,
        serviceTime: Math.floor(Date.now() / 1000) + 3600,
      }),
    }),
    undefined,
  );
  expect(res.status).toBe(200);
  return (await res.json()) as BookingResponse;
}

async function book(): Promise<Hex> {
  return (await createTerms()).bookingId;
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

  it.each([
    [0n, 0n, 1_000_001n, "0.000000", "1.000001"],
    [1n, 0n, 1_000_001n, "0.000000", "1.000001"],
    [2n, 1_000_001n, 0n, "1.000001", "0.000000"],
    [3n, 500_001n, 500_000n, "0.500001", "0.500000"],
  ] as const)("returns the mined payout for ruling %s", async (ruling, payerPaid, sellerPaid, payer, seller) => {
    const id = await book();
    arbitrum.state.bookings.set(id, {
      status: RULED,
      amount: 1_000_001n,
      ruling,
      logs: [TX_HASH],
      rulingLogs: [{ ruling, payerPaid, sellerPaid }],
    });
    const res = await status(id);
    expect(res.status).toBe(200);
    expect(await res.json()).toStrictEqual({
      status: "ruled",
      disputeId: "0",
      ruling: Number(ruling),
      rulingPayout: { payerPaidUsdc: payer, sellerPaidUsdc: seller, txHash: TX_HASH },
      txHashes: [TX_HASH],
    });
    expect(requested("eth_getLogs").at(-1)?.params).toEqual([
      { address: BOOKING, topics: [RULED_TOPIC, id], fromBlock: toHex(FROM_BLOCK), toBlock: "latest" },
    ]);
  });

  it("keeps the disputed status without looking up payout logs", async () => {
    const id = await book();
    arbitrum.state.bookings.set(id, {
      status: DISPUTED,
      rulingLogs: [{ ruling: 0n, payerPaid: 0n, sellerPaid: 1n }],
    });
    const res = await status(id);
    expect(await res.json()).toStrictEqual({ status: "disputed", disputeId: "0", txHashes: [] });
    expect(requested("eth_getLogs")).toHaveLength(1);
  });

  it.each<[string, Partial<RulingLog>]>([
    ["another booking", { bookingId: TERMS_HASH }],
    ["another contract", { address: SELLER }],
    ["a different ruling", { ruling: 2n }],
    ["amounts that do not sum to escrow", { payerPaid: 1n }],
    ["a pending block", { blockNumber: null, blockHash: null }],
    ["an earlier deployment block", { blockNumber: toHex(FROM_BLOCK - 1) }],
    ["a missing transaction hash", { transactionHash: null }],
    ["a malformed transaction hash", { transactionHash: "0x12" }],
    ["a zero transaction hash", { transactionHash: zeroHash }],
    ["a removed log", { removed: true }],
  ])("omits the payout for %s", async (_, override) => {
    const id = await book();
    arbitrum.state.bookings.set(id, {
      status: RULED,
      ruling: 1n,
      amount: 1_000_000n,
      logs: [TX_HASH],
      rulingLogs: [{ ruling: 1n, payerPaid: 0n, sellerPaid: 1_000_000n, ...override }],
    });
    expect(await (await status(id)).json()).toStrictEqual({
      status: "ruled", disputeId: "0", ruling: 1, txHashes: [TX_HASH],
    });
  });

  it.each(["duplicate logs", "failed log RPC"])("keeps the getter ruling with %s", async (failure) => {
    const id = await book();
    const log = { ruling: 3n, payerPaid: 500_000n, sellerPaid: 500_000n };
    arbitrum.state.bookings.set(id, {
      status: RULED,
      ruling: 3n,
      amount: 1_000_000n,
      logs: [TX_HASH],
      rulingLogs: [log, { ...log, transactionHash: TERMS_HASH }],
    });
    arbitrum.state.rulingLogsUnavailable = failure === "failed log RPC";
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await (await status(id)).json()).toStrictEqual({
      status: "ruled", disputeId: "0", ruling: 3, txHashes: [TX_HASH],
    });
    expect(logged.mock.calls.join()).not.toContain("secret-key");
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

it("takes a signed claim through dispute preparation, ruling reconciliation and the Telegram reply", async () => {
  const { bookingId, termsHash } = await createTerms("1.000001");
  const payer = privateKeyToAccount(generatePrivateKey());
  const offered: OnChain = { status: ACCEPTED, amount: 1_000_001n, payer: payer.address, termsHash };
  arbitrum.state.bookings.set(bookingId, offered);

  const text = "The booking was accepted, but the service did not take place.";
  const expiresAt = Math.floor(Date.now() / 1000) + 120;
  const evidenceHash = keccak256(stringToBytes(text));
  const chainId = arbitrum.state.chainId;
  const message = evidenceMessage({
    chainId,
    contract: BOOKING,
    bookingId,
    evidenceHash,
    expiresAt,
  });
  const headers = {
    "Content-Type": "application/json",
    "X-Evidence-Expires-At": String(expiresAt),
    "X-Evidence-Signature": await payer.signMessage({ message }),
  };
  const context = { params: Promise.resolve({ id: bookingId }) };
  const endpoint = `http://test/api/booking/${bookingId}`;
  const evidenceEndpoint = `${endpoint}/evidence`;
  const requestBody = { text };
  const sendEvidence = (body = requestBody, requestHeaders = headers) =>
    postEvidence(new Request(evidenceEndpoint, {
      method: "POST", body: JSON.stringify(body), headers: requestHeaders,
    }), context);
  const otherWallet = privateKeyToAccount(generatePrivateKey());
  const wrongSigner = await sendEvidence(requestBody, {
    ...headers, "X-Evidence-Signature": await otherWallet.signMessage({ message }),
  });
  const modifiedText = await sendEvidence({ text: `${text} Altered.` });
  for (const res of [wrongSigner, modifiedText]) {
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "NOT_ALLOWED" } });
  }
  const accepted = await sendEvidence();
  expect(accepted.status).toBe(200);
  const { evidenceUri } = await accepted.json();
  const retried = await sendEvidence();
  expect(retried.status).toBe(200);
  expect(await retried.json()).toEqual({ evidenceUri });
  const evidence = await getEvidence(new Request(evidenceUri), context);
  expect(evidence.status).toBe(200);
  expect(await evidence.json()).toMatchObject({ description: expect.stringContaining(`> ${text}`) });

  const dispute = await postDispute(new Request(`${endpoint}/dispute`, {
    method: "POST", body: JSON.stringify({ evidenceUri }),
  }), context);
  expect(dispute.status).toBe(200);
  const { arbitrationCost, tx } = await dispute.json();
  expect(arbitrationCost).toBe(COST.toString());
  expect(tx).toMatchObject({ chainId: 421614, to: BOOKING, value: COST.toString() });
  expect(decodeFunctionData({ abi: BOOKING_ABI, data: tx.data })).toEqual({
    functionName: "dispute", args: [bookingId, evidenceUri],
  });

  arbitrum.state.bookings.set(bookingId, { ...offered, status: DISPUTED, disputeId: 42n });
  expect(await (await status(bookingId)).json()).toEqual({
    status: "disputed", disputeId: "42", txHashes: [],
  });

  arbitrum.state.bookings.set(bookingId, {
    ...offered,
    status: RULED,
    disputeId: 42n,
    ruling: 3n,
    logs: [TX_HASH],
    rulingLogs: [{ ruling: 3n, sellerPaid: 500_000n, payerPaid: 500_001n }],
  });
  const ruled = await status(bookingId);
  expect(ruled.status).toBe(200);
  expect(bookingReply(await ruled.json(), bookingId)).toBe([
    `Protected Booking ${bookingId}`,
    "Status: ruled",
    "Dispute ID: 42",
    "Ruling: 3",
    "Buyer payout: 0.500001 USDC",
    "Seller payout: 0.500000 USDC",
    `Ruling transaction: ${TX_HASH}`,
  ].join("\n"));

  const fixtureFile = process.env.SOI_EVIDENCE_FIXTURE_OUT;
  if (fixtureFile) {
    if (!isAbsolute(fixtureFile)) throw new Error("SOI_EVIDENCE_FIXTURE_OUT must be an absolute path");
    const fixture = {
      version: 1,
      environment: "Local fixture with fake Arbitrum and Redis",
      booking: { bookingId, termsHash, chainId, contract: BOOKING, payer: payer.address },
      authorization: { evidenceHash, expiresAt, message },
      request: {
        method: "POST",
        path: new URL(evidenceEndpoint).pathname,
        headers,
        body: requestBody,
      },
      responses: {
        initial: { status: accepted.status, evidenceUri },
        retry: { status: retried.status, evidenceUri },
        publicRead: { status: evidence.status, evidenceUri },
        wrongSigner: { status: wrongSigner.status },
        modifiedText: { status: modifiedText.status },
      },
    };
    await writeFile(fixtureFile, `${JSON.stringify(fixture, null, 2)}\n`, { flag: "wx" });
  }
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
    await expect(read({ status: ACCEPTED })).resolves.toMatchObject({ payer: SELLER });
    await expect(client().getBooking(`0x${"2e".repeat(32)}`)).resolves.toStrictEqual({
      status: "none",
      termsHash: zeroHash,
      txHashes: [],
    });
  });

  it("reads the payer for authorization without scanning logs", async () => {
    arbitrum.state.bookings.set(ID, { status: RULED, logs: [TX_HASH] });
    await expect(client().getBooking(ID, { includeTxHashes: false })).resolves.toMatchObject({
      payer: SELLER,
      txHashes: [],
    });
    expect(requested("eth_getLogs")).toEqual([]);
  });

  it("gives dispute id 0 and no ruling while disputed", async () => {
    await expect(read({ status: DISPUTED, ruling: 2n })).resolves.toStrictEqual({
      status: "disputed",
      disputeId: 0n,
      payer: SELLER,
      termsHash: TERMS_HASH,
      txHashes: [],
    });
  });

  it("gives dispute id 0 and ruling 0 once ruled", async () => {
    await expect(read({ status: RULED })).resolves.toStrictEqual({
      status: "ruled",
      disputeId: 0n,
      ruling: 0,
      payer: SELLER,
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
    ["ARBITRUM_RPC_URL", "wss://secret.invalid", "ARBITRUM_RPC_URL must be an https:// URL (http:// is allowed only for localhost)"],
    ["ARBITRUM_RPC_URL", "http://rpc.invalid", "ARBITRUM_RPC_URL must be an https:// URL (http:// is allowed only for localhost)"],
    ["BOOKING_FROM_BLOCK", "0", fromBlock],
    ["BOOKING_FROM_BLOCK", "-1", fromBlock],
    ["BOOKING_FROM_BLOCK", "1.5", fromBlock],
    ["BOOKING_FROM_BLOCK", "0x10", fromBlock],
  ])("refuses %s=%j without repeating it", (name, value, message) => {
    vi.stubEnv(name, value);
    expect(() => createLiveBooking()).toThrow(expect.objectContaining({ message }));
  });
});
