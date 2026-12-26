// Spec 3.2 and 3.3. The server writes the terms and builds the dispute tx. Money moves only
// through txs the users send themselves, and booking status is read from the chain.
import { randomBytes } from "node:crypto";

import type {
  BookingRequest,
  BookingResponse,
  BookingStatusResponse,
  DisputeResponse,
  EvidenceResponse,
  Hex,
} from "@ethcm/api";
import {
  encodeAbiParameters,
  encodeFunctionData,
  keccak256,
  parseAbiParameters,
  stringToBytes,
  toHex,
  verifyMessage,
  zeroAddress,
} from "viem";

import { isAllowedSeller } from "@/lib/allowlist";
import type { ChainClient } from "@/lib/chain";
import { BOOKING_ABI } from "@/lib/chain/booking-abi";
import { decryptText, encryptText } from "@/lib/crypto";
import { ApiException } from "@/lib/errors";
import { evidenceMessage } from "@/lib/evidence-message";
import { bytes32 } from "@/lib/http";
import { formatDecimal, parseDecimal } from "@/lib/money";
import type { Store } from "@/lib/store";
import { isSecureUrl } from "@/lib/url";

const MAX_AMOUNT = 5_000_000n;
const DAY_SECONDS = 24 * 60 * 60;
const MAX_SERVICE_AHEAD_SECONDS = 365 * DAY_SECONDS;
const DEFAULT_MINUTES = 24 * 60;
export const RETENTION_SECONDS = 90 * DAY_SECONDS;
const MAX_EVIDENCE = 20;
const EVIDENCE_AUTH_SECONDS = 300;
const JURORS = 3n;
/** The classic kit. With court and jurors it is what the contract itself sends KlerosCore. */
const DISPUTE_KIT = 1n;
/** Kleros court per chain: Agentic Commerce on Arbitrum One, its testnet copy on Sepolia. */
const COURTS: Record<number, bigint> = { 42161: 34n, 421614: 8n };

export type BookingDeps = {
  chain: ChainClient;
  store: Store;
  /** Unix seconds. */
  now: () => number;
};

/** `terms` is the legacy plaintext shape; new writes store `termsEnc`. */
type StoredBooking = { termsEnc?: string; terms?: string };
/** `textEnc` is the encrypted shape; legacy records are plaintext strings. */
type StoredEvidence = { textEnc?: string };

const bookingKey = (id: Hex) => `booking:${id}`;
const evidenceKey = (id: Hex, hash: Hex) => `${bookingKey(id)}:evidence:${hash}`;
const slotKey = (id: Hex, slot: number) => `${bookingKey(id)}:slot:${slot}`;
const termsContext = (id: Hex) => `booking:${id}:terms`;
const evidenceContext = (id: Hex, hash: Hex) => `booking:${id}:evidence:${hash}`;

function decryptTerms(id: Hex, booking: StoredBooking): string {
  if (booking.termsEnc) return decryptText(booking.termsEnc, termsContext(id));
  if (typeof booking.terms === "string") return booking.terms;
  throw new ApiException("TX_NOT_FOUND", "unknown booking");
}

async function readEvidenceText(store: Store, id: Hex, hash: Hex): Promise<string | null> {
  const stored = await store.get<string | StoredEvidence>(evidenceKey(id, hash));
  if (stored === null) return null;
  if (typeof stored === "string") return stored; // legacy plaintext record
  if (stored && typeof stored === "object" && typeof stored.textEnc === "string") {
    return decryptText(stored.textEnc, evidenceContext(id, hash));
  }
  throw new Error("invalid stored evidence");
}

/**
 * The origin that terms and evidence links are built on. Production must name it, so a request's
 * Host header can never choose where a juror link (or an on-chain evidence URI) points.
 */
export function apiBase(req: Request): string {
  const configured = process.env.PUBLIC_API_URL?.trim();
  if (configured) {
    if (!isSecureUrl(configured)) throw new Error("PUBLIC_API_URL must be an https:// URL");
    return configured.replace(/\/+$/, "");
  }
  if (process.env.VERCEL_ENV === "production") throw new Error("PUBLIC_API_URL must be set in production");
  return new URL(req.url).origin.replace(/\/+$/, "");
}

const bookingUrl = (base: string, id: Hex) => `${base}/api/booking/${id}`;
const evidenceUrl = (base: string, id: Hex, hash: Hex) =>
  `${bookingUrl(base, id)}/evidence?e=${hash}`;

export async function loadBooking(
  store: Store,
  bookingId: string,
): Promise<{ id: Hex; terms: string }> {
  // Checked here because the id becomes part of a store key.
  const id = bytes32.safeParse(bookingId);
  const booking = id.success ? await store.get<StoredBooking>(bookingKey(id.data)) : null;
  if (!id.success || !booking) throw new ApiException("TX_NOT_FOUND", "unknown booking");
  return { id: id.data, terms: decryptTerms(id.data, booking) };
}

function invalid(message: string): never {
  throw new ApiException("NOT_ALLOWED", message, 400);
}

const timestamp = (seconds: number) =>
  `${new Date(seconds * 1000).toISOString()} (unix ${seconds})`;

export function writeTerms(fields: {
  bookingId: Hex;
  itemRef: string;
  seller: Hex;
  amount: bigint;
  serviceTime: number;
  acceptDeadline: number;
  complaintWindow: number;
}): string {
  return [
    "Protected booking terms",
    "",
    `Booking id: ${fields.bookingId}`,
    `Item: ${fields.itemRef}`,
    `Seller: ${fields.seller}`,
    `Amount: ${formatDecimal(fields.amount, 6)} USDC`,
    `Service time: ${timestamp(fields.serviceTime)}`,
    `Accept deadline: ${timestamp(fields.acceptDeadline)}`,
    `Complaint window: ${fields.complaintWindow} seconds after the service time`,
    "",
    "The seller must accept by the accept deadline. If the seller has not, the payer can cancel after it and take the money back.",
    "After acceptance the payer can release the money to the seller at any time. If no dispute is filed within the complaint window, anyone can release it to the seller.",
    "Only the payer can file a dispute, after acceptance and no later than the end of the complaint window.",
    "",
    "A dispute is decided by a Kleros court. Its ruling moves the money:",
    "- Ruling 0 (refuse to arbitrate): the seller is paid in full.",
    "- Ruling 1: the seller is paid in full.",
    "- Ruling 2: the payer is refunded in full.",
    "- Ruling 3: the amount is split 50/50 between the seller and the payer.",
    "",
    "The payer always bears the arbitration fee, paid in ETH. It is not reimbursed, whatever the ruling.",
    "",
  ].join("\n");
}

export async function createBooking(
  { store, now }: Pick<BookingDeps, "store" | "now">,
  input: BookingRequest,
  base: string,
): Promise<BookingResponse> {
  const { itemRef, seller, serviceTime } = input;
  if (!isAllowedSeller(seller)) {
    throw new ApiException("NOT_ALLOWED", "this seller is not on the demo allowlist");
  }
  const amount = parseDecimal(input.amountUsdc, 6) ?? invalid("invalid USDC amount");
  if (amount === 0n) invalid("amount must be above zero");
  if (amount > MAX_AMOUNT) {
    throw new ApiException("OVER_CAP", "amount is above the 5 USDC limit");
  }

  const current = now();
  if (serviceTime <= current) invalid("serviceTime must be in the future");
  if (serviceTime > current + MAX_SERVICE_AHEAD_SECONDS) {
    invalid("serviceTime must be within a year");
  }
  // The contract requires acceptDeadline <= serviceTime.
  const acceptDeadline = Math.min(
    current + (input.acceptMinutes ?? DEFAULT_MINUTES) * 60,
    serviceTime,
  );
  const complaintWindow = (input.complaintMinutes ?? DEFAULT_MINUTES) * 60;

  const bookingId = toHex(randomBytes(32));
  const terms = writeTerms({
    bookingId,
    itemRef,
    seller,
    amount,
    serviceTime,
    acceptDeadline,
    complaintWindow,
  });
  // Counted from the end of the complaint window: jurors need the terms after it.
  await store.set(bookingKey(bookingId), { termsEnc: encryptText(terms, termsContext(bookingId)) } satisfies StoredBooking, {
    ex: serviceTime + complaintWindow - current + RETENTION_SECONDS,
  });

  return {
    bookingId,
    termsHash: keccak256(stringToBytes(terms)),
    termsUri: `${bookingUrl(base, bookingId)}/terms`,
    serviceTime,
    acceptDeadline,
    complaintWindow,
  };
}

export async function bookingStatus(
  { chain, store }: Pick<BookingDeps, "chain" | "store">,
  bookingId: string,
): Promise<BookingStatusResponse> {
  const { id } = await loadBooking(store, bookingId);
  const { status, disputeId, ruling, rulingPayout, txHashes } = await chain.booking.getBooking(id);
  return {
    status,
    ...(disputeId !== undefined && { disputeId: disputeId.toString() }),
    ...(ruling !== undefined && { ruling: ruling as BookingStatusResponse["ruling"] }),
    ...(status === "ruled" && rulingPayout !== undefined && {
      rulingPayout: {
        payerPaidUsdc: formatDecimal(rulingPayout.payerPaid, 6),
        sellerPaidUsdc: formatDecimal(rulingPayout.sellerPaid, 6),
        txHash: rulingPayout.txHash,
      },
    }),
    txHashes,
  };
}

export async function bookingTerms(store: Store, bookingId: string): Promise<string> {
  return (await loadBooking(store, bookingId)).terms;
}

// A booking has MAX_EVIDENCE slots, each claimed once with SET NX, so parallel requests cannot
// pass the limit. Every request tries them in the same order, so one text never takes two.
async function claimSlot(store: Store, id: Hex, hash: Hex): Promise<void> {
  for (let slot = 1; slot <= MAX_EVIDENCE; slot++) {
    const key = slotKey(id, slot);
    await store.set(key, hash, { nx: true, ex: RETENTION_SECONDS });
    if ((await store.get<Hex>(key)) === hash) return;
  }
  throw new ApiException("NOT_ALLOWED", "this booking has the most evidence allowed");
}

export async function addEvidence(
  { chain, store, now }: BookingDeps,
  bookingId: string,
  text: string,
  base: string,
  { expiresAt, signature }: { expiresAt: string | null; signature: string | null },
): Promise<EvidenceResponse> {
  const { id, terms } = await loadBooking(store, bookingId);
  const denied = () => new ApiException("NOT_ALLOWED", "evidence needs a valid payer signature");
  if (!expiresAt || !/^[1-9]\d{0,14}$/.test(expiresAt)) throw denied();
  const expiry = Number(expiresAt);
  const current = now();
  if (expiry <= current || expiry > current + EVIDENCE_AUTH_SECONDS) throw denied();
  if (!signature || !/^0x[0-9a-fA-F]{130}$/.test(signature)) throw denied();

  const booking = chain.booking;
  const { status, payer, termsHash } = await booking.getBooking(id, { includeTxHashes: false });
  if (status === "none" || !payer || payer === zeroAddress) throw denied();
  if (termsHash !== undefined && termsHash !== keccak256(stringToBytes(terms))) {
    throw new ApiException("NOT_ALLOWED", "the booking on chain does not carry these terms");
  }

  const hash = keccak256(stringToBytes(text));
  const valid = await verifyMessage({
    address: payer,
    message: evidenceMessage({
      chainId: booking.chainId,
      contract: booking.contract,
      bookingId: id,
      evidenceHash: hash,
      expiresAt: expiry,
    }),
    signature: signature as Hex,
  }).catch(() => false);
  if (!valid || expiry <= now()) throw denied();

  const key = evidenceKey(id, hash);
  const result = { evidenceUri: evidenceUrl(base, id, hash) };
  if ((await store.get<string>(key)) !== null) return result;

  await claimSlot(store, id, hash);
  // NX: what a link already shows must never change.
  await store.set(key, { textEnc: encryptText(text, evidenceContext(id, hash)) } satisfies StoredEvidence, {
    nx: true,
    ex: RETENTION_SECONDS,
  });
  if ((await readEvidenceText(store, id, hash)) === null) throw new Error("evidence was not stored");
  return result;
}

// Every break a reader might honour, so no payer text starts a line without the mark.
const LINE_BREAKS = /\r\n|[\n\r\u2028\u2029\u0085\v\f]/;

// Jurors may not follow links, so the terms are inline. Each payer line is quoted, not only the
// block labelled: payer text could otherwise write its own terms heading.
function evidenceDocument(claim: string, terms: string): string {
  return [
    `## Payer's claim (not checked by the server; each of its lines starts with ">")`,
    "",
    ...claim.split(LINE_BREAKS).map((line) => `> ${line}`),
    "",
    "## Booking terms (stored by the server when the booking was created)",
    "",
    terms,
  ].join("\n");
}

/** `hash` is the `e` query parameter. Kleros evidence shape. */
export async function readEvidence(
  store: Store,
  bookingId: string,
  hash: string | null,
): Promise<{ name: string; description: string }> {
  const { id, terms } = await loadBooking(store, bookingId);
  const wanted = bytes32.safeParse(hash);
  const text = wanted.success ? await readEvidenceText(store, id, wanted.data) : null;
  if (text === null) throw new ApiException("TX_NOT_FOUND", "unknown evidence");
  return { name: `Evidence for booking ${id}`, description: evidenceDocument(text, terms) };
}

/** Builds an unsigned tx. The contract, not this, enforces who may dispute and when. */
export async function buildDispute(
  { chain, store }: Pick<BookingDeps, "chain" | "store">,
  bookingId: string,
  evidenceUri: string,
  base: string,
): Promise<DisputeResponse> {
  const { id, terms } = await loadBooking(store, bookingId);

  // Only the exact URI this server handed out: it goes on chain for jurors to open.
  const hash = bytes32.safeParse(evidenceUri.slice(-66));
  const stored =
    hash.success &&
    evidenceUri === evidenceUrl(base, id, hash.data) &&
    (await store.get<string>(evidenceKey(id, hash.data))) !== null;
  if (!stored) {
    throw new ApiException("NOT_ALLOWED", "evidenceUri is not evidence of this booking", 400);
  }

  // `offer` comes from a wallet, so the booking on chain can carry terms we never stored. The mock
  // has no hash to compare.
  const { termsHash } = await chain.booking.getBooking(id);
  if (termsHash !== undefined && termsHash !== keccak256(stringToBytes(terms))) {
    throw new ApiException("NOT_ALLOWED", "the booking on chain does not carry these terms");
  }

  const { chainId, contract } = chain.booking;
  const court = COURTS[chainId];
  if (court === undefined) {
    throw new ApiException("CHAIN_ERROR", "no Kleros court is set for this chain");
  }
  // encode, never encodePacked: the packed form falls back to court 1.
  const extraData = encodeAbiParameters(parseAbiParameters("uint256, uint256, uint256"), [
    court,
    JURORS,
    DISPUTE_KIT,
  ]);
  const cost = (await chain.booking.arbitrationCost(extraData)).toString();

  return {
    arbitrationCost: cost,
    extraData,
    tx: {
      to: contract,
      data: encodeFunctionData({
        abi: BOOKING_ABI,
        functionName: "dispute",
        args: [id, evidenceUri],
      }),
      value: cost,
      chainId,
    },
  };
}
