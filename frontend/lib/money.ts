import { FEE_BPS, LIVE_RATE_SATANG_PER_USDC, MAX_USDC_MICRO, RATE_SATANG_PER_USDC } from "./config.ts";

/** Rounds up, so the treasury never receives less than the quoted baht. */
export function satangToUsdcMicro(satang: bigint, rate = RATE_SATANG_PER_USDC): bigint {
  return (satang * 1_000_000n + rate - 1n) / rate;
}

/** The price shown on the landing page. Live adds the fee to the rate and rounds up once, as the backend does. */
export function samplePrice(satang: bigint, live: boolean): bigint {
  if (!live) return satangToUsdcMicro(satang);
  const per = LIVE_RATE_SATANG_PER_USDC * 10_000n;
  return (satang * 1_000_000n * (10_000n + FEE_BPS) + per - 1n) / per;
}

export const MAX_SATANG = (MAX_USDC_MICRO * RATE_SATANG_PER_USDC) / 1_000_000n;

export function parseBaht(input: string): bigint | null {
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(input.trim().replace(/,/g, ""));
  if (!m) return null;
  const v = BigInt(m[1]) * 100n + BigInt((m[2] ?? "").padEnd(2, "0"));
  return v > 0n ? v : null;
}

export function baht(satang: bigint, trim = false): string {
  const whole = (satang / 100n).toLocaleString("en-US");
  const cents = (satang % 100n).toString().padStart(2, "0");
  return trim && cents === "00" ? whole : `${whole}.${cents}`;
}

/** Two decimals, rounded up like the charge. */
export function usdc(micro: bigint): string {
  const cents = (micro + 9_999n) / 10_000n;
  return `${(cents / 100n).toLocaleString("en-US")}.${(cents % 100n).toString().padStart(2, "0")}`;
}
