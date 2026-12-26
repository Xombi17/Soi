import { parseDecimal } from "@/lib/money";
import { unixNow } from "@/lib/time";

export type Rate = {
  /** Mid-market, before the spread. At most 8 decimals. */
  thbPerUsdc: string;
  source: "coinbase" | "coingecko" | "fallback";
  spreadBps: 40;
};

const SPREAD_BPS = 40;
const RATE_DECIMALS = 8;
const USDC_DECIMALS = 6;
const FALLBACK = "33.80";
// A broken feed must not be able to set a price.
const MIN_RATE = 25n * 10n ** BigInt(RATE_DECIMALS);
const MAX_RATE = 45n * 10n ** BigInt(RATE_DECIMALS);
const TIMEOUT_MS = 2000;
const CACHE_SECONDS = 60;
const STALE_SECONDS = 600;

type Json = Record<string, Record<string, unknown> | undefined> | null;

const SOURCES = [
  {
    source: "coinbase",
    url: "https://api.coinbase.com/v2/prices/USDC-THB/spot",
    pick: (json: Json) => json?.data?.amount,
  },
  {
    source: "coingecko",
    url: "https://api.coingecko.com/api/v3/simple/price?ids=usd-coin&vs_currencies=thb",
    pick: (json: Json) => json?.["usd-coin"]?.thb,
  },
] as const;

/** The value cut to 8 decimals, or null if it is not a plausible THB price. */
function accept(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const match = /^(\d+)(\.\d+)?$/.exec(String(value));
  if (!match) return null;
  const text = match[1]! + (match[2] ?? "").slice(0, RATE_DECIMALS + 1);
  const units = parseDecimal(text, RATE_DECIMALS);
  return units !== null && units >= MIN_RATE && units <= MAX_RATE ? text : null;
}

/** `now` returns unix seconds. */
export function createRateSource({
  fetch: fetchFn = (input, init) => fetch(input, init),
  now = unixNow,
}: { fetch?: typeof fetch; now?: () => number } = {}): () => Promise<Rate> {
  let last: { rate: Rate; at: number } | undefined;

  return async function getRate() {
    if (last && now() - last.at < CACHE_SECONDS) return { ...last.rate };

    for (const { source, url, pick } of SOURCES) {
      try {
        const res = await fetchFn(url, {
          cache: "no-store",
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) continue;
        const thbPerUsdc = accept(pick((await res.json()) as Json));
        if (thbPerUsdc === null) continue;
        last = { rate: { thbPerUsdc, source, spreadBps: SPREAD_BPS }, at: now() };
        return { ...last.rate };
      } catch {
        // Unreachable, slow or not JSON: the next source.
      }
    }

    if (last && now() - last.at <= STALE_SECONDS) return { ...last.rate };
    return { thbPerUsdc: FALLBACK, source: "fallback", spreadBps: SPREAD_BPS };
  };
}

export const getRate = createRateSource();

/** USDC micro-units, rounded up. Pass zero spread for the preview's pre-fee amount. */
export function usdcForSatang(satang: bigint, rate: Rate, spreadBps: 0 | Rate["spreadBps"] = rate.spreadBps): bigint {
  const mid = parseDecimal(rate.thbPerUsdc, RATE_DECIMALS);
  if (mid === null || mid <= 0n) throw new Error("invalid exchange rate");
  const numerator =
    satang *
    10n ** BigInt(RATE_DECIMALS) *
    10n ** BigInt(USDC_DECIMALS) *
    BigInt(10_000 + spreadBps);
  // 100 satang per baht, 10_000 bps per unit.
  const denominator = mid * 100n * 10_000n;
  return (numerator + denominator - 1n) / denominator;
}
