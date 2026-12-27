import type { ActivityBooking, ActivityBridge, ActivityPayment } from "@ethcm/api";
import { parseUnits } from "viem";
import { baht, usdc } from "../money.ts";
import type { StoredBooking } from "./booking/store.ts";
import { chainNow, role, shares, STATUS, statusWords, unoffered, type ChainBooking } from "./booking/view.ts";
import type { Payment, PaymentStatus } from "./payments.ts";
import { receiptFee } from "./quote.ts";
import { formatMoney, type BridgeHistoryItem } from "./tusd-bridge.ts";
import { tokenAt } from "./chain.ts";

export type Kind = "payment" | "booking" | "bridge";
export type State = "done" | "open" | "refunded" | "failed";
export type Entry = {
  id: string; kind: Kind; title: string; status: string; state: State;
  /** Milliseconds. */
  at: number;
  satang?: bigint; usdc: bigint; href: string;
  /** Replaces the tUSD amount in the row, e.g. "0.001 ETH → 1.58 tUSD". */
  amount?: string;
  /** tUSD returned to the payer, when the contract says so. */
  refundUsdc?: bigint;
  /** True when only part of the booking amount was refunded (ruling 3). */
  partial?: boolean;
  /** Lower case, for search. */
  words: string;
};
export type Period = "week" | "month" | "all";
export type Filter = "all" | "payments" | "bookings" | "bridge" | "refunds";

const PAYMENT_WORDS: Record<PaymentStatus, string> = {
  quoted: "Not confirmed yet",
  paid: "Paid, payout not started",
  processing: "Payout in progress",
  settled: "Test payment confirmed",
  refunded: "Refunded to your wallet",
  expired: "Price ran out",
};
const PAYMENT_STATE: Record<PaymentStatus, State> = {
  quoted: "open", paid: "open", processing: "open", settled: "done", refunded: "refunded", expired: "failed",
};

// Receipts show Thailand time, which has no daylight saving.
const BANGKOK_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const local = (at: number) => new Date(at + BANGKOK_MS);
const dayNumber = (at: number) => Math.floor((at + BANGKOK_MS) / DAY_MS);
const dateWords = (at: number) => {
  const d = local(at);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

export const dayKey = (at: number) => local(at).toISOString().slice(0, 10);
export const timeOfDay = (at: number) => local(at).toISOString().slice(11, 16);
export function dayHeading(at: number, now: number): string {
  const ago = dayNumber(now) - dayNumber(at);
  return ago === 0 ? "Today" : ago === 1 ? "Yesterday" : dateWords(at);
}

export function inPeriod(at: number, period: Period, now: number): boolean {
  if (period === "week") return dayNumber(now) - dayNumber(at) < 7;
  if (period === "month") return dayKey(at).slice(0, 7) === dayKey(now).slice(0, 7);
  return true;
}

// Without commas too, so "1000" finds ฿1,000.00.
const amountWords = (text: string) => [text, text.replace(/,/g, "")];
const searchable = (parts: (string | undefined)[]) => parts.filter(Boolean).join(" ").toLowerCase();

export function paymentEntry(p: Payment): Entry {
  const title = "Quick Pay";
  const status = PAYMENT_WORDS[p.status];
  return {
    id: p.orderId, kind: "payment", title, status, state: PAYMENT_STATE[p.status], at: p.createdAt, satang: p.satang, usdc: p.usdc,
    href: p.status === "settled" ? `/receipt?order=${p.orderId}` : `/pay?order=${p.orderId}`,
    words: searchable([
      title, status, ...amountWords(`฿${baht(p.satang)}`), ...amountWords(`${usdc(p.usdc)} ${tokenAt(p.createdAt)}`),
      p.receipt?.ref, p.maskedId, p.scannedPromptPay, dateWords(p.createdAt),
    ]),
  };
}

function bookingState(b: ChainBooking | undefined, now: bigint): State {
  if (!b) return "open";
  if (b.status === STATUS.Released) return "done";
  if (b.status === STATUS.Refunded) return "refunded";
  // 2 is a full refund; 3 returns half, which still belongs under refunds.
  if (b.status === STATUS.Ruled) return b.ruling === 0 || b.ruling === 1 ? "done" : "refunded";
  return b.status === STATUS.None && now > b.acceptDeadline ? "failed" : "open";
}

export function bridgeEntry(item: BridgeHistoryItem): Entry {
  const paid = item.status === "paid";
  const at = item.createdAt * 1000;
  const eth = `${formatMoney(BigInt(item.ethWei), 18, 4)} ETH`;
  const tusd = paid && item.tusdOut ? `${formatMoney(BigInt(item.tusdOut), 6, 2)} tUSD` : undefined;
  const status = paid ? `Received ${tusd ?? "tUSD"}` : "Waiting for the bridged ETH";
  const amount = tusd ? `${eth} → ${tusd}` : eth;
  return {
    id: item.sourceTx, kind: "bridge", title: "Bridge & Convert", status,
    state: paid ? "done" : "open", at, usdc: 0n, amount, href: "/bridge",
    words: searchable([
      "Bridge & Convert", status, ...amountWords(amount), item.sourceTx,
      item.payoutTxHash, item.swapTxHash, dateWords(at),
    ]),
  };
}

/** `chain` is null when the contract has no such booking, undefined while it has not been read. */
export function bookingEntry(
  stored: StoredBooking, chain: ChainBooking | null | undefined, address: string | undefined, now: number, failed = false,
): Entry {
  const at = chainNow(now);
  const b = chain ?? (chain === null ? unoffered(stored) : undefined);
  const base = b ? `${statusWords(b, role(b, address), at)}${failed ? " (may be old)" : ""}` : failed ? "Could not read the status" : "Reading the status";
  const split = b ? shares(b) : null;
  const refunded = b && (b.status === STATUS.Refunded || (b.status === STATUS.Ruled && (b.ruling === 2 || b.ruling === 3)));
  const refundUsdc = refunded && split && split.payer > 0n ? split.payer : undefined;
  const partial = refundUsdc !== undefined && split !== null && split.seller > 0n && split.payer > 0n;
  // A split ruling returns only part of the money; show both halves instead of calling the whole price refunded.
  const status = partial && refundUsdc !== undefined && split
    ? `${base} · ${usdc(refundUsdc)} USDC refunded, ${usdc(split.seller)} USDC to seller`
    : base;
  return {
    id: stored.id, kind: "booking", title: stored.item, status, state: bookingState(b, at), at: stored.createdAt, usdc: stored.amount,
    ...(refundUsdc !== undefined && { refundUsdc }),
    ...(partial && { partial }),
    href: `/bookings/${stored.id}`,
    words: searchable([stored.item, status, ...amountWords(`${usdc(stored.amount)} USDC`), dateWords(stored.createdAt)]),
  };
}

/** Convert a server-backed payment row into the shape the local activity rows already use. */
export function activityPayment(item: ActivityPayment): Payment {
  return {
    orderId: item.id,
    payer: item.payer,
    satang: BigInt(item.thbSatang),
    usdc: BigInt(item.tokenAmount),
    rate: item.thbPerUsdc,
    maskedId: item.maskedId,
    expiry: BigInt(item.expiry),
    createdAt: item.createdAt,
    status: item.status,
    ...(item.receipt && { receipt: item.receipt }),
  };
}

export function activityBooking(item: ActivityBooking): StoredBooking {
  return {
    id: item.id,
    item: item.itemRef,
    seller: item.seller,
    amount: BigInt(item.amount),
    serviceTime: BigInt(item.serviceTime),
    acceptDeadline: BigInt(item.acceptDeadline),
    complaintWindow: BigInt(item.complaintWindow),
    termsHash: item.termsHash,
    createdAt: item.createdAt,
  };
}

export function activityBridge(item: ActivityBridge): BridgeHistoryItem {
  return {
    sourceTx: item.id,
    sender: item.sender,
    ethWei: item.ethWei,
    status: item.status,
    ...(item.tusdOut !== undefined && { tusdOut: item.tusdOut }),
    ...(item.swapTxHash !== undefined && { swapTxHash: item.swapTxHash }),
    ...(item.payoutTxHash !== undefined && { payoutTxHash: item.payoutTxHash }),
    createdAt: Math.floor(item.createdAt / 1000),
    updatedAt: Math.floor(item.updatedAt / 1000),
  };
}

// A few hex digits are inside most ids, so an amount like "60" must not match one.
const MIN_ID_TERM = 6;

export function matches(entry: Pick<Entry, "id" | "words">, query: string): boolean {
  const id = entry.id.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean)
    .every((term) => entry.words.includes(term) || (term.length >= MIN_ID_TERM && id.includes(term)));
}

export function ofKind(entry: Pick<Entry, "kind" | "state">, filter: Filter): boolean {
  if (filter === "all") return true;
  if (filter === "refunds") return entry.state === "refunded";
  if (filter === "bridge") return entry.kind === "bridge";
  return entry.kind === (filter === "payments" ? "payment" : "booking");
}

export type Spending = {
  satang: bigint; usdc: bigint; count: number; average?: bigint;
  /** Micro-tUSD. Undefined when any payment's fee cannot be worked out. */
  fees?: bigint;
  refunded: { count: number; usdc: bigint };
};

function feeOf({ receipt }: Payment): bigint | undefined {
  const fee = receipt && receiptFee(receipt);
  return fee === undefined ? undefined : parseUnits(fee, 6);
}

/** Only settled payments count as spent. */
export function spending(payments: readonly Payment[]): Spending {
  let satang = 0n, total = 0n, count = 0;
  let fees: bigint | undefined = 0n;
  const refunded = { count: 0, usdc: 0n };
  for (const p of payments) {
    if (p.status === "refunded") { refunded.count++; refunded.usdc += p.usdc; }
    if (p.status !== "settled") continue;
    satang += p.satang;
    total += p.usdc;
    count++;
    const fee = feeOf(p);
    fees = fees === undefined || fee === undefined ? undefined : fees + fee;
  }
  const n = BigInt(count);
  return { satang, usdc: total, count, average: count ? (satang + n / 2n) / n : undefined, fees, refunded };
}
