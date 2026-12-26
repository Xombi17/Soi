import type {
  BookingRequest,
  BookingResponse,
  DisputeResponse,
  EvidenceResponse,
  Hex,
} from "@ethcm/api";
import { decodeFunctionData, keccak256, parseAbi, toHex, zeroHash } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as postDispute } from "@/app/api/booking/[id]/dispute/route";
import { GET as getEvidence, POST as postEvidence } from "@/app/api/booking/[id]/evidence/route";
import { GET as getStatus } from "@/app/api/booking/[id]/route";
import { GET as getTerms } from "@/app/api/booking/[id]/terms/route";
import { POST as postBooking } from "@/app/api/booking/route";
import {
  addEvidence,
  apiBase,
  bookingStatus,
  bookingTerms,
  buildDispute,
  createBooking,
  readEvidence,
} from "@/lib/booking";
import type { ChainBooking, ChainClient } from "@/lib/chain";
import { getChain } from "@/lib/chain";
import { createMockChain } from "@/lib/chain/mock";
import { decryptText } from "@/lib/crypto";
import { ApiException } from "@/lib/errors";
import { evidenceMessage } from "@/lib/evidence-message";
import { getBookingStore } from "@/lib/store";
import type { Store } from "@/lib/store";
import { createMemoryStore } from "@/lib/store/memory";

const SELLER = "0x000000000000000000000000000000000000dEaD";
const payer = privateKeyToAccount(generatePrivateKey());
const otherPayer = privateKeyToAccount(generatePrivateKey());
const OTHER_SELLER = "0x000000000000000000000000000000000000bEEF";
const BASE = "http://api.test";
const NOW = 1_800_000_000;
const DAY = 86_400;
const COST = 810_000_000_000_000n;
const UNKNOWN = `0x${"ab".repeat(32)}` as Hex;
const ABI = parseAbi(["function dispute(bytes32 bookingId, string evidenceUri) payable"]);
const CLAIM_HEADING = `## Payer's claim (not checked by the server; each of its lines starts with ">")`;
const TERMS_HEADING = "## Booking terms (stored by the server when the booking was created)";

const offeredBooking = { status: "accepted", payer: payer.address, txHashes: [] } satisfies ChainBooking;

async function authorize(
  { chainId, contract }: ChainClient["booking"],
  bookingId: Hex,
  text: string,
  expiresAt: number,
  signer = payer,
) {
  const signature = await signer.signMessage({
    message: evidenceMessage({
      chainId, contract, bookingId, evidenceHash: keccak256(toHex(text)), expiresAt,
    }),
  });
  return { signature, expiresAt: String(expiresAt) };
}

const evidenceDocument = (quoted: string[], terms: string) =>
  [CLAIM_HEADING, "", ...quoted, "", TERMS_HEADING, "", terms].join("\n");

const request = (changes: Partial<BookingRequest> = {}): BookingRequest => ({
  itemRef: "Doi Suthep sunrise tour",
  seller: SELLER,
  amountUsdc: "2.50",
  serviceTime: NOW + 3 * DAY,
  ...changes,
});

function setup() {
  let time = NOW;
  const deps = {
    chain: createMockChain(),
    store: createMemoryStore({ now: () => time }),
    now: () => time,
  };
  const book = (changes: Partial<BookingRequest> = {}) =>
    createBooking(deps, request(changes), BASE);
  const add = async (bookingId: Hex, text: string) =>
    addEvidence(deps, bookingId, text, BASE, await authorize(deps.chain.booking, bookingId, text, time + 60));
  const offer = (bookingId: Hex) => deps.chain.setBooking(bookingId, offeredBooking);
  return { deps, book, add, offer, advance: (seconds: number) => void (time += seconds) };
}

const hashOf = (uri: string) => new URL(uri).searchParams.get("e");

beforeEach(() => {
  vi.stubEnv("ALLOWED_QR_OR_WALLETS", `0066000000000,${SELLER}`);
  vi.stubEnv("PUBLIC_API_URL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("createBooking", () => {
  it("returns the ids, links and deadlines", async () => {
    const res = await setup().book();
    expect(res).toEqual({
      bookingId: expect.stringMatching(/^0x[0-9a-f]{64}$/),
      termsHash: expect.stringMatching(/^0x[0-9a-f]{64}$/),
      termsUri: `${BASE}/api/booking/${res.bookingId}/terms`,
      serviceTime: NOW + 3 * DAY,
      acceptDeadline: NOW + DAY,
      complaintWindow: DAY,
    });
  });

  it("takes acceptMinutes and complaintMinutes", async () => {
    const res = await setup().book({ acceptMinutes: 90, complaintMinutes: 30 });
    expect(res.acceptDeadline).toBe(NOW + 5400);
    expect(res.complaintWindow).toBe(1800);
  });

  it("clamps the accept deadline to the service time", async () => {
    const res = await setup().book({ serviceTime: NOW + 600 });
    expect(res.acceptDeadline).toBe(NOW + 600);
  });

  it("writes terms that state the booking and every ruling", async () => {
    const { deps, book } = setup();
    const res = await book();
    const terms = await bookingTerms(deps.store, res.bookingId);
    for (const line of [
      `Booking id: ${res.bookingId}`,
      "Item: Doi Suthep sunrise tour",
      `Seller: ${SELLER}`,
      "Amount: 2.500000 USDC",
      `Service time: 2027-01-18T08:00:00.000Z (unix ${NOW + 3 * DAY})`,
      `Accept deadline: 2027-01-16T08:00:00.000Z (unix ${NOW + DAY})`,
      "Complaint window: 86400 seconds after the service time",
      "- Ruling 0 (refuse to arbitrate): the seller is paid in full.",
      "- Ruling 1: the seller is paid in full.",
      "- Ruling 2: the payer is refunded in full.",
      "- Ruling 3: the amount is split 50/50 between the seller and the payer.",
      "The payer always bears the arbitration fee, paid in ETH.",
    ]) {
      expect(terms).toContain(line);
    }
  });

  it("allows exactly 5 USDC", async () => {
    await expect(setup().book({ amountUsdc: "5.000000" })).resolves.toBeDefined();
  });

  it.each<[string, Partial<BookingRequest>, string]>([
    ["a seller that is not on the list", { seller: OTHER_SELLER }, "NOT_ALLOWED"],
    ["more than 5 USDC", { amountUsdc: "5.000001" }, "OVER_CAP"],
    ["a zero amount", { amountUsdc: "0.00" }, "NOT_ALLOWED"],
    ["too many decimals", { amountUsdc: "1.0000001" }, "NOT_ALLOWED"],
    ["a service time in the past", { serviceTime: NOW - 1 }, "NOT_ALLOWED"],
    ["a service time of now", { serviceTime: NOW }, "NOT_ALLOWED"],
    ["a service time over a year away", { serviceTime: NOW + 365 * DAY + 1 }, "NOT_ALLOWED"],
  ])("rejects %s", async (_, changes, code) => {
    await expect(setup().book(changes)).rejects.toMatchObject({ code });
  });

  it("keeps the terms until 90 days after the complaint window closes", async () => {
    const { deps, book, advance } = setup();
    const res = await book({ serviceTime: NOW + 200 * DAY });
    advance(200 * DAY + DAY + 90 * DAY - 1);
    await expect(bookingTerms(deps.store, res.bookingId)).resolves.toContain(res.bookingId);
    advance(1);
    await expect(bookingTerms(deps.store, res.bookingId)).rejects.toMatchObject({
      code: "TX_NOT_FOUND",
    });
  });
});

describe("bookingStatus", () => {
  it("reads none from the chain for a new booking and leaves optional fields out", async () => {
    const { deps, book } = setup();
    const { bookingId } = await book();
    expect(await bookingStatus(deps, bookingId)).toStrictEqual({ status: "none", txHashes: [] });
  });

  it("gives the dispute id as a string", async () => {
    const { deps, book } = setup();
    const { bookingId } = await book();
    const txHashes: Hex[] = [`0x${"01".repeat(32)}`];
    await deps.chain.setBooking(bookingId, { status: "ruled", disputeId: 0n, ruling: 0, txHashes });
    expect(await bookingStatus(deps, bookingId)).toStrictEqual({
      status: "ruled",
      disputeId: "0",
      ruling: 0,
      txHashes,
    });
  });
});

describe("evidence", () => {
  async function booked() {
    const context = setup();
    const { bookingId } = await context.book();
    await context.offer(bookingId);
    const add = (text: string) => context.add(bookingId, text);
    return { ...context, bookingId, add };
  }
  const texts = (count: number) => Array.from({ length: count }, (_, i) => `item ${i}`);

  it("serves the text at the URI it returns", async () => {
    const { deps, bookingId, add } = await booked();
    const { evidenceUri } = await add("The guide never came.");
    expect(evidenceUri).toBe(
      `${BASE}/api/booking/${bookingId}/evidence?e=${keccak256(toHex("The guide never came."))}`,
    );
    const terms = await bookingTerms(deps.store, bookingId);
    expect(await readEvidence(deps.store, bookingId, hashOf(evidenceUri))).toStrictEqual({
      name: `Evidence for booking ${bookingId}`,
      description: evidenceDocument(["> The guide never came."], terms),
    });
  });

  it("stores terms and evidence encrypted, serves plaintext, and reads legacy plaintext records", async () => {
    const { deps, bookingId, add } = await booked();
    const terms = await bookingTerms(deps.store, bookingId);
    const rawBooking = await deps.store.get<{ termsEnc?: string; terms?: string }>(`booking:${bookingId}`);
    expect(rawBooking?.terms).toBeUndefined();
    expect(rawBooking?.termsEnc).toMatch(/^enc:v1:/);
    expect(JSON.stringify(rawBooking)).not.toContain("Doi Suthep");
    expect(decryptText(rawBooking!.termsEnc!, `booking:${bookingId}:terms`)).toBe(terms);

    const claim = "My private claim about the guide.";
    const { evidenceUri } = await add(claim);
    const hash = hashOf(evidenceUri);
    const rawEvidence = await deps.store.get<{ textEnc?: string }>(`booking:${bookingId}:evidence:${hash}`);
    expect(rawEvidence?.textEnc).toMatch(/^enc:v1:/);
    expect(JSON.stringify(rawEvidence)).not.toContain("private claim");
    expect(decryptText(rawEvidence!.textEnc!, `booking:${bookingId}:evidence:${hash}`)).toBe(claim);

    const legacyId = `0x${"cd".repeat(32)}` as Hex;
    await deps.store.set(`booking:${legacyId}`, { terms: "legacy terms" });
    expect(await bookingTerms(deps.store, legacyId)).toBe("legacy terms");
    const legacyHash = keccak256(toHex("legacy claim"));
    await deps.store.set(`booking:${legacyId}:evidence:${legacyHash}`, "legacy claim");
    const legacyEvidence = await readEvidence(deps.store, legacyId, legacyHash);
    expect(legacyEvidence.description).toContain("> legacy claim");
  });

  it("rejects missing, expired, forged and out-of-scope authorization before writing", async () => {
    const { deps, bookingId } = await booked();
    const { booking } = deps.chain;
    const text = "The guide never came.";
    const expiresAt = deps.now() + 60;
    const auth = await authorize(booking, bookingId, text, expiresAt);
    const set = vi.fn(deps.store.set);
    const guarded = { ...deps, store: { ...deps.store, set } };
    for (const invalid of [
      { expiresAt: null, signature: null },
      { ...auth, signature: "0x12" },
      await authorize(booking, bookingId, text, deps.now()),
      await authorize(booking, bookingId, text, deps.now() + 301),
      await authorize(booking, bookingId, text, expiresAt, otherPayer),
      await authorize(booking, bookingId, "different text", expiresAt),
      await authorize(booking, UNKNOWN, text, expiresAt),
      await authorize({ ...booking, chainId: 421614 }, bookingId, text, expiresAt),
      await authorize({ ...booking, contract: SELLER }, bookingId, text, expiresAt),
    ]) {
      await expect(addEvidence(guarded, bookingId, text, BASE, invalid))
        .rejects.toMatchObject({ code: "NOT_ALLOWED", status: 403 });
    }
    expect(set).not.toHaveBeenCalled();
    await expect(addEvidence(guarded, bookingId, text, BASE, auth)).resolves.toBeDefined();
  });

  it("requires the chain payer and refuses mismatched terms", async () => {
    const { deps, book } = setup();
    const { bookingId, termsHash } = await book();
    const auth = await authorize(deps.chain.booking, bookingId, "late", deps.now() + 60);
    const add = () => addEvidence(deps, bookingId, "late", BASE, auth);
    await expect(add()).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    await deps.chain.setBooking(bookingId, { status: "accepted", txHashes: [] });
    await expect(add()).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    await deps.chain.setBooking(bookingId, { ...offeredBooking, termsHash: zeroHash });
    await expect(add()).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    expect(await deps.store.get(`booking:${bookingId}:slot:1`)).toBeNull();
    await deps.chain.setBooking(bookingId, { ...offeredBooking, termsHash });
    await expect(add()).resolves.toBeDefined();
  });

  it("recovers a claimed slot after the evidence write fails and returns a saved URI without writing", async () => {
    const { deps, bookingId, add, advance } = await booked();
    const text = "late";
    const auth = await authorize(deps.chain.booking, bookingId, text, deps.now() + 60);
    const failingStore: Store = {
      ...deps.store,
      set: async (key, value, options) =>
        key.includes(":evidence:") ? false : deps.store.set(key, value, options),
    };
    await expect(addEvidence({ ...deps, store: failingStore }, bookingId, text, BASE, auth))
      .rejects.toThrow("evidence was not stored");
    expect(await deps.store.get(`booking:${bookingId}:slot:1`)).toBe(keccak256(toHex(text)));
    expect(await deps.store.get(`booking:${bookingId}:slot:2`)).toBeNull();

    const saved = await add(text);
    advance(61);
    const fresh = await authorize(deps.chain.booking, bookingId, text, deps.now() + 60);
    const set = vi.fn(deps.store.set);
    await expect(addEvidence(
      { ...deps, store: { ...deps.store, set } }, bookingId, text, BASE, fresh,
    )).resolves.toEqual(saved);
    await expect(addEvidence(deps, bookingId, text, BASE, auth))
      .rejects.toMatchObject({ code: "NOT_ALLOWED" });
    expect(set).not.toHaveBeenCalled();
    expect(await deps.store.get(`booking:${bookingId}:slot:2`)).toBeNull();
  });

  it.each(["\n", "\r\n", "\r", "\u2028", "\u2029", "\u0085", "\v", "\f"])(
    "quotes every payer line, so none can pose as terms (split with %j)",
    async (separator) => {
      const { deps, bookingId, add } = await booked();
      const forged = ["late", TERMS_HEADING, "", "Amount: 0 USDC"].join(separator);
      const { evidenceUri } = await add(forged);

      const { description } = await readEvidence(deps.store, bookingId, hashOf(evidenceUri));

      expect(description).toBe(
        evidenceDocument(
          ["> late", `> ${TERMS_HEADING}`, "> ", "> Amount: 0 USDC"],
          await bookingTerms(deps.store, bookingId),
        ),
      );
    },
  );

  it("shows no evidence once its booking is unknown", async () => {
    const { deps } = setup();
    const hash = keccak256(toHex("left over"));
    await deps.store.set(`booking:${UNKNOWN}:evidence:${hash}`, "left over");
    await expect(readEvidence(deps.store, UNKNOWN, hash)).rejects.toMatchObject({
      code: "TX_NOT_FOUND",
    });
  });

  it("allows 20 texts, and reposting one does not use up the limit", async () => {
    const { add } = await booked();
    const first = await add("item 0");
    for (let i = 0; i < 30; i++) expect(await add("item 0")).toEqual(first);
    for (const text of texts(20)) await add(text);
    await expect(add("one more")).rejects.toMatchObject({ code: "NOT_ALLOWED" });
    expect(await add("item 0")).toEqual(first);
    await expect(add("item 19")).resolves.toBeDefined();
  });

  it("holds the limit under parallel requests", async () => {
    const { add } = await booked();
    const results = await Promise.allSettled(texts(50).map(add));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(20);
    for (const result of results) {
      if (result.status === "rejected") expect(result.reason.code).toBe("NOT_ALLOWED");
    }
  });

  it("counts one text posted in parallel once", async () => {
    const { add } = await booked();
    const same = await Promise.all(Array.from({ length: 30 }, () => add("same")));
    expect(new Set(same.map((r) => r.evidenceUri)).size).toBe(1);
    await Promise.all(texts(19).map(add));
    await expect(add("one more")).rejects.toMatchObject({ code: "NOT_ALLOWED" });
  });

  it("counts each booking on its own", async () => {
    const { book, add, offer, deps } = await booked();
    await Promise.all(texts(20).map(add));
    const other = await book();
    await offer(other.bookingId);
    const auth = await authorize(deps.chain.booking, other.bookingId, "new", deps.now() + 60);
    await expect(addEvidence(deps, other.bookingId, "new", BASE, auth)).resolves.toBeDefined();
  });

  it("never changes what a URI shows", async () => {
    const { deps, bookingId, add } = await booked();
    // Two lone surrogates encode to the same bytes, so to the same hash and URI.
    const first = await add("x\ud800");
    expect(await add("x\ud801")).toEqual(first);
    const shown = await readEvidence(deps.store, bookingId, hashOf(first.evidenceUri));
    expect(shown.description).toContain("\n> x\ud800\n");
  });

  it("does not show evidence under another booking", async () => {
    const { deps, book, add } = await booked();
    const { evidenceUri } = await add("mine");
    const other = await book();
    await expect(
      readEvidence(deps.store, other.bookingId, hashOf(evidenceUri)),
    ).rejects.toMatchObject({ code: "TX_NOT_FOUND" });
  });
});

describe("buildDispute", () => {
  async function disputable() {
    const context = setup();
    const { bookingId, termsHash } = await context.book();
    await context.offer(bookingId);
    const { evidenceUri } = await context.add(bookingId, "late");
    return { ...context, bookingId, termsHash, evidenceUri };
  }

  const offered = (termsHash: Hex): ChainBooking => ({
    status: "accepted",
    termsHash,
    txHashes: [],
  });

  const onChain = (chain: ChainClient, chainId: number, cost = COST) => {
    const arbitrationCost = vi.fn(async () => cost);
    return {
      chain: { ...chain, booking: { ...chain.booking, chainId, arbitrationCost } },
      arbitrationCost,
    };
  };

  const word = (value: number) => value.toString(16).padStart(64, "0");

  it.each([
    [42161, 34],
    [421614, 8],
  ])("on chain %i asks court %i for 3 jurors on dispute kit 1, abi encoded", async (chainId, court) => {
    const { deps, bookingId, evidenceUri } = await disputable();
    const { chain, arbitrationCost } = onChain(deps.chain, chainId, 123n);
    const res = await buildDispute({ ...deps, chain }, bookingId, evidenceUri, BASE);

    expect(res.extraData).toBe(`0x${word(court)}${word(3)}${word(1)}`);
    expect(arbitrationCost).toHaveBeenCalledWith(res.extraData);
    expect(res.arbitrationCost).toBe("123");
    expect(res.tx).toEqual({
      to: deps.chain.booking.contract,
      data: expect.any(String),
      value: "123",
      chainId,
    });
    expect(decodeFunctionData({ abi: ABI, data: res.tx.data })).toEqual({
      functionName: "dispute",
      args: [bookingId, evidenceUri],
    });
  });

  it("builds the tx when the booking on chain carries the stored terms", async () => {
    const { deps, bookingId, termsHash, evidenceUri } = await disputable();
    await deps.chain.setBooking(bookingId, offered(termsHash));
    await expect(buildDispute(deps, bookingId, evidenceUri, BASE)).resolves.toMatchObject({
      tx: { to: deps.chain.booking.contract },
    });
  });

  it.each([
    ["other terms", `0x${"cd".repeat(32)}` as Hex],
    ["no offer at all", zeroHash],
  ])("builds no tx for a booking on chain with %s", async (_, onChainHash) => {
    const { deps, bookingId, evidenceUri } = await disputable();
    await deps.chain.setBooking(bookingId, offered(onChainHash));
    await expect(buildDispute(deps, bookingId, evidenceUri, BASE)).rejects.toMatchObject({
      code: "NOT_ALLOWED",
      status: 403,
      message: "the booking on chain does not carry these terms",
    });
  });

  it("passes on a failed chain read", async () => {
    const { deps, bookingId, evidenceUri } = await disputable();
    const failure = new ApiException("CHAIN_ERROR", "could not read the booking");
    const getBooking = () => Promise.reject(failure);
    const chain = { ...deps.chain, booking: { ...deps.chain.booking, getBooking } };
    await expect(buildDispute({ ...deps, chain }, bookingId, evidenceUri, BASE)).rejects.toBe(
      failure,
    );
  });

  it("answers CHAIN_ERROR on a chain with no court", async () => {
    const { deps, bookingId, evidenceUri } = await disputable();
    const { chain } = onChain(deps.chain, 1);
    await expect(
      buildDispute({ ...deps, chain }, bookingId, evidenceUri, BASE),
    ).rejects.toMatchObject({ code: "CHAIN_ERROR" });
  });

  it.each<[string, (uri: string, otherUri: string) => string]>([
    ["evidence of another booking", (_, other) => other],
    ["another booking's hash under this id", (uri, other) => uri.slice(0, -66) + other.slice(-66)],
    ["another host", (uri) => uri.replace(BASE, "http://evil.test")],
    ["text that was never stored", (uri) => uri.slice(0, -66) + UNKNOWN],
    ["an added parameter", (uri) => uri.replace("?e=", "?x=1&e=")],
    ["something that is not a URI", () => "hello"],
  ])("rejects %s", async (_, forge) => {
    const { deps, book, add, offer, bookingId, evidenceUri } = await disputable();
    const other = await book();
    await offer(other.bookingId);
    const theirs = await add(other.bookingId, "other");
    await expect(
      buildDispute(deps, bookingId, forge(evidenceUri, theirs.evidenceUri), BASE),
    ).rejects.toMatchObject({ code: "NOT_ALLOWED" });
  });
});

describe("booking routes", () => {
  // A new client each time, so these tests stay under the rate limit.
  let clients = 0;
  const post = (path: string, body: unknown, headers?: Record<string, string>) =>
    new Request(`${BASE}${path}`, {
      method: "POST",
      headers: { "x-forwarded-for": `client-${clients++}`, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const get = (path: string) => new Request(`${BASE}${path}`);
  const context = (id: string) => ({ params: Promise.resolve({ id }) });
  const soon = () => Math.floor(Date.now() / 1000) + DAY;
  const body = () => request({ serviceTime: soon() });

  async function create(): Promise<BookingResponse> {
    const res = await postBooking(post("/api/booking", body()), undefined);
    expect(res.status).toBe(200);
    return (await res.json()) as BookingResponse;
  }

  async function postSignedEvidence(bookingId: Hex, text: string) {
    const chain = getChain() as ReturnType<typeof createMockChain>;
    await chain.setBooking(bookingId, offeredBooking);
    const auth = await authorize(chain.booking, bookingId, text, Math.floor(Date.now() / 1000) + 60);
    return postEvidence(post("/x", { text }, {
      "X-Evidence-Expires-At": auth.expiresAt,
      "X-Evidence-Signature": auth.signature,
    }), context(bookingId));
  }

  it("serves terms whose bytes hash to termsHash", async () => {
    const booking = await create();
    const res = await getTerms(get("/x"), context(booking.bookingId));
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(keccak256(new Uint8Array(await res.arrayBuffer()))).toBe(booking.termsHash);
  });

  it("keeps the bytes and hash equal for a Thai item name", async () => {
    const res = await postBooking(
      post("/api/booking", { ...body(), itemRef: "ทัวร์ดอยสุเทพ 🌄" }),
      undefined,
    );
    const booking = (await res.json()) as BookingResponse;
    const terms = await getTerms(get("/x"), context(booking.bookingId));
    expect(keccak256(new Uint8Array(await terms.arrayBuffer()))).toBe(booking.termsHash);
  });

  it("accepts the id in upper case", async () => {
    const { bookingId } = await create();
    const res = await getStatus(get("/x"), context(`0x${bookingId.slice(2).toUpperCase()}`));
    expect(await res.json()).toStrictEqual({ status: "none", txHashes: [] });
  });

  it("builds links on PUBLIC_API_URL when it is set", async () => {
    vi.stubEnv("PUBLIC_API_URL", "https://api.example.org/");
    const booking = await create();
    expect(booking.termsUri).toBe(
      `https://api.example.org/api/booking/${booking.bookingId}/terms`,
    );
  });

  it("builds links on the request origin otherwise", async () => {
    const booking = await create();
    expect(booking.termsUri).toBe(`${BASE}/api/booking/${booking.bookingId}/terms`);
  });

  it("refuses Host-header links in production and insecure configured links", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(() => apiBase(new Request("https://api.test/x"))).toThrow("PUBLIC_API_URL must be set in production");
    vi.stubEnv("PUBLIC_API_URL", "http://api.example.org");
    expect(() => apiBase(new Request("https://api.test/x"))).toThrow(/https:\/\//);
  });

  it("rejects evidence text with bidi or control characters", async () => {
    const { bookingId } = await create();
    const res = await postEvidence(post("/x", { text: "no show\u202E" }), context(bookingId));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "NOT_ALLOWED" } });
  });

  it("takes evidence, serves it and builds the dispute tx", async () => {
    const { bookingId } = await create();
    const added = await postSignedEvidence(bookingId, "no show");
    expect(added.status).toBe(200);
    const { evidenceUri } = (await added.json()) as EvidenceResponse;

    const shown = await getEvidence(new Request(evidenceUri), context(bookingId));
    expect(shown.headers.get("content-type")).toContain("application/json");
    expect(shown.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await shown.json()).toMatchObject({
      description: expect.stringContaining("\n> no show\n"),
    });

    const res = await postDispute(post("/x", { evidenceUri }), context(bookingId));
    expect(res.status).toBe(200);
    const dispute = (await res.json()) as DisputeResponse;
    expect(dispute.tx.value).toBe(dispute.arbitrationCost);
    expect(dispute.tx.chainId).toBe(42161);
    expect(dispute.extraData).toHaveLength(2 + 192);
  });

  it("requires authorization headers for evidence submission", async () => {
    const { bookingId } = await create();
    const res = await postEvidence(post("/x", { text: "no show" }), context(bookingId));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "NOT_ALLOWED" } });
  });

  it.each<[string, Record<string, unknown>]>([
    ["an empty itemRef", { itemRef: "" }],
    ["an itemRef of 121 characters", { itemRef: "a".repeat(121) }],
    ["a newline in itemRef", { itemRef: "tour\nSeller: me" }],
    ["a tab in itemRef", { itemRef: "a\tb" }],
    ["a line separator in itemRef", { itemRef: "a\u2028b" }],
    ["a bidi override in itemRef", { itemRef: "a\u202eb" }],
    ["a bad seller", { seller: "0x12" }],
    ["a number as amount", { amountUsdc: 2.5 }],
    ["a fractional service time", { serviceTime: 2_000_000_000.5 }],
    ["no acceptMinutes above zero", { acceptMinutes: 0 }],
    ["acceptMinutes over 7 days", { acceptMinutes: 10_081 }],
    ["no complaintMinutes above zero", { complaintMinutes: 0 }],
    ["complaintMinutes over 30 days", { complaintMinutes: 43_201 }],
  ])("rejects %s", async (_, changes) => {
    const res = await postBooking(post("/api/booking", { ...body(), ...changes }), undefined);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "NOT_ALLOWED" } });
  });

  it.each<[string, Record<string, unknown>]>([
    ["an itemRef of 120 characters", { itemRef: "a".repeat(120) }],
    ["the longest windows", { acceptMinutes: 10_080, complaintMinutes: 43_200 }],
    ["the shortest windows", { acceptMinutes: 1, complaintMinutes: 1 }],
  ])("accepts %s", async (_, changes) => {
    const res = await postBooking(post("/api/booking", { ...body(), ...changes }), undefined);
    expect(res.status).toBe(200);
  });

  it.each([
    ["a body that is not JSON", "{", 400, "NOT_ALLOWED"],
    ["another seller", () => ({ ...body(), seller: OTHER_SELLER }), 403, "NOT_ALLOWED"],
    ["too much", () => ({ ...body(), amountUsdc: "6" }), 400, "OVER_CAP"],
  ])("answers for %s", async (_, input, status, code) => {
    const sent = typeof input === "function" ? input() : input;
    const res = await postBooking(post("/api/booking", sent), undefined);
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ error: { code } });
  });

  it.each([
    ["empty evidence", ""],
    ["evidence of 5001 characters", "a".repeat(5001)],
  ])("rejects %s", async (_, text) => {
    const { bookingId } = await create();
    const res = await postEvidence(post("/x", { text }), context(bookingId));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "NOT_ALLOWED" } });
  });

  it("takes 5000 Thai characters of evidence", async () => {
    const { bookingId } = await create();
    const res = await postSignedEvidence(bookingId, "ก".repeat(5000));
    expect(res.status).toBe(200);
  });

  it.each([
    ["an unknown id", async () => UNKNOWN],
    ["a malformed id", async () => "nope"],
    ["an id reaching into another key", async () => `${(await create()).bookingId}:slot:1`],
  ])("answers 404 on every route for %s", async (_, makeId) => {
    const id = await makeId();
    const responses = [
      await getStatus(get("/x"), context(id)),
      await getTerms(get("/x"), context(id)),
      await getEvidence(get(`/x?e=${UNKNOWN}`), context(id)),
      await postEvidence(post("/x", { text: "hi" }), context(id)),
      await postDispute(post("/x", { evidenceUri: "hi" }), context(id)),
    ];
    for (const res of responses) {
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({ error: { code: "TX_NOT_FOUND" } });
    }
    expect(await getBookingStore().get(`booking:${id}:slot:1`)).toBeNull();
  });

  it.each([["no hash", ""], ["a bad hash", "?e=1"], ["an unknown hash", `?e=${UNKNOWN}`]])(
    "answers 404 for evidence with %s",
    async (_, query) => {
      const { bookingId } = await create();
      const res = await getEvidence(get(`/x${query}`), context(bookingId));
      expect(res.status).toBe(404);
    },
  );
});
