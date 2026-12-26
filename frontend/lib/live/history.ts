import { parseUnits } from "viem";
import { baht, usdc } from "../money.ts";
import type { Payment, PaymentStatus } from "./payments.ts";
import { receiptFee } from "./quote.ts";

export type State = "done" | "open" | "refunded" | "failed";
export type Entry = {
  id: string; title: string; status: string; state: State;
  /** Milliseconds. */
  at: number;
  satang?: bigint; usdc: bigint; href: string;
  /** Lower case, for search. */
  words: string;
};
export type Period = "week" | "month" | "all";
export type Filter = "all" | "refunds";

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
    id: p.orderId, title, status, state: PAYMENT_STATE[p.status], at: p.createdAt, satang: p.satang, usdc: p.usdc,
    href: p.status === "settled" ? `/receipt?order=${p.orderId}` : `/pay?order=${p.orderId}`,
    words: searchable([
      title, status, ...amountWords(`฿${baht(p.satang)}`), ...amountWords(`${usdc(p.usdc)} USDC`),
      p.receipt?.ref, p.maskedId, p.scannedPromptPay, dateWords(p.createdAt),
    ]),
  };
}

// A few hex digits are inside most ids, so an amount like "60" must not match one.
const MIN_ID_TERM = 6;

export function matches(entry: Pick<Entry, "id" | "words">, query: string): boolean {
  const id = entry.id.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean)
    .every((term) => entry.words.includes(term) || (term.length >= MIN_ID_TERM && id.includes(term)));
}

export const ofKind = (entry: Pick<Entry, "state">, filter: Filter): boolean => filter === "all" || entry.state === "refunded";

export type Spending = {
  satang: bigint; usdc: bigint; count: number; average?: bigint;
  /** Micro-USDC. Undefined when any payment's fee cannot be worked out. */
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
