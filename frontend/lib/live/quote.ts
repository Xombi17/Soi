import type { Hex, QuoteResponse, Receipt } from "@ethcm/api";
import { formatUnits, parseUnits } from "viem";
import { MAX_USDC_MICRO } from "../config.ts";

export type CheckedQuote = {
  orderId: Hex;
  payer: Hex;
  qrCommitment: Hex;
  thbSatang: bigint;
  tokenAmount: bigint;
  /** Unix seconds. */
  expiry: bigint;
  signature: Hex;
  maskedId: string;
  rate: QuoteResponse["rate"];
};

/** A payment sent with less than this left would likely be mined too late. */
export const MIN_PAY_SECONDS = 15;
/** Below this after the approval, ask for a new price. */
export const REQUOTE_SECONDS = 60;

const isBytes32 = (v: unknown): v is Hex => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);
const isDecimal = (v: unknown): v is string => typeof v === "string" && /^\d{1,30}$/.test(v);

function need(ok: boolean, problem: string): asserts ok {
  if (!ok) throw new Error(`Bad quote: ${problem}`);
}

/** Whole seconds until the quote runs out; `now` is in milliseconds. */
export const secondsLeft = (expiry: bigint, now: number) => Number(expiry) - Math.ceil(now / 1000);

export type Preview = {
  thbSatang: string;
  tokenAmount: string;
  feeMicro: string;
  rate: QuoteResponse["rate"];
  eligible: boolean;
};

export function checkPreview(value: Preview, satang: bigint) {
  need(value?.thbSatang === satang.toString() && satang > 0n, "preview amount");
  need(isDecimal(value.tokenAmount) && isDecimal(value.feeMicro), "preview units");
  const total = BigInt(value.tokenAmount);
  const fee = BigInt(value.feeMicro);
  need(total > 0n && fee < total, "preview fee");
  need(typeof value.rate?.thbPerUsdc === "string" && /^\d+(\.\d+)?$/.test(value.rate.thbPerUsdc)
    && value.rate.spreadBps === 40, "preview rate");
  return { total, fee, rate: value.rate, eligible: value.eligible === true && total <= MAX_USDC_MICRO };
}

export function receiptFee({ thb, usdc, rate }: Pick<Receipt, "thb" | "usdc" | "rate">): string | undefined {
  if (!/^\d{1,30}(\.\d{1,2})?$/.test(thb) || !/^\d{1,30}(\.\d{1,6})?$/.test(usdc)
    || !/^\d{1,30}(\.\d{1,8})?$/.test(rate)) return;
  const satang = parseUnits(thb, 2);
  const total = parseUnits(usdc, 6);
  const rateUnits = parseUnits(rate, 8);
  if (satang === 0n || rateUnits === 0n) return;
  // Match backend usdcForSatang, which rounds both the total and pre-fee amount up.
  const numerator = satang * 1_000_000_000_000n;
  const denominator = rateUnits * 10_000n;
  const expectedTotal = (numerator * 10_040n + denominator - 1n) / denominator;
  if (total !== expectedTotal) return;
  const beforeFee = (numerator + rateUnits - 1n) / rateUnits;
  return formatUnits(total - beforeFee, 6);
}

export function checkQuote(
  response: QuoteResponse,
  { payer, satang, now }: { payer: Hex; satang: bigint; now: number },
): CheckedQuote {
  const { quote, merchant, rate, signature } = response ?? {};
  need(isBytes32(quote?.orderId) && isBytes32(quote.qrCommitment), "ids");
  need(typeof signature === "string" && /^0x[0-9a-fA-F]+$/.test(signature), "signature");
  need(typeof merchant?.maskedId === "string" && typeof rate?.thbPerUsdc === "string", "details");
  need(typeof quote.payer === "string" && quote.payer.toLowerCase() === payer.toLowerCase(), "another payer");
  need(isDecimal(quote.thbSatang) && BigInt(quote.thbSatang) === satang, "another baht amount");
  need(isDecimal(quote.tokenAmount), "USDC amount");
  const tokenAmount = BigInt(quote.tokenAmount);
  need(tokenAmount >= 1n && tokenAmount <= MAX_USDC_MICRO, "USDC out of range");
  need(isDecimal(quote.expiry) && Number(quote.expiry) * 1000 > now, "expired");
  return {
    orderId: quote.orderId,
    payer: quote.payer,
    qrCommitment: quote.qrCommitment,
    thbSatang: satang,
    tokenAmount,
    expiry: BigInt(quote.expiry),
    signature,
    maskedId: merchant.maskedId,
    rate,
  };
}

// An all-zero permit: the contract then uses the allowance.
const ZERO = `0x${"0".repeat(64)}` as const;
export const NO_PERMIT = { deadline: 0n, v: 0, r: ZERO, s: ZERO } as const;

/** The arguments of `payPromptPay`. */
export function payArgs({ orderId, payer, qrCommitment, thbSatang, tokenAmount, expiry, signature }: CheckedQuote) {
  return [{ orderId, payer, qrCommitment, thbSatang, tokenAmount, expiry }, signature, NO_PERMIT] as const;
}

/** 2% above the price, so a new price after the approval is still covered. */
export function allowanceFor(tokenAmount: bigint): bigint {
  const padded = (tokenAmount * 102n + 99n) / 100n;
  return padded < MAX_USDC_MICRO ? padded : MAX_USDC_MICRO;
}

/** A decimal rate to two places, rounding half up. Anything else comes back unchanged. */
export function showRate(rate: string): string {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(rate);
  if (!m) return rate;
  const decimals = (m[2] ?? "").padEnd(3, "0");
  const hundredths = BigInt(m[1]) * 100n + BigInt(decimals.slice(0, 2)) + (decimals[2] >= "5" ? 1n : 0n);
  return `${hundredths / 100n}.${(hundredths % 100n).toString().padStart(2, "0")}`;
}
