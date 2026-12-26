import type { Hex } from "@ethcm/api";
import { RATE_SATANG_PER_USDC } from "../config.ts";
import { requestQuote } from "../live/api.ts";
import { checkQuote } from "../live/quote.ts";
import { satangToUsdcMicro } from "../money.ts";
import { demoPayload } from "../qr.ts";
import { usdcText } from "./story.ts";
import type { Price, Wire } from "./types.ts";

export type PriceAnswer = { price: Price; wire?: Omit<Wire, "id"> };

// Nobody can spend from it, so a quote made for it is harmless.
const PAYER: Hex = "0x000000000000000000000000000000000000dEaD";
const REUSE_MS = 60_000;

const cache = new Map<bigint, { at: number; price: Promise<Price> }>();

const sample = (satang: bigint): Price => ({
  satang,
  usdc: satangToUsdcMicro(satang),
  thbPerUsdc: `${RATE_SATANG_PER_USDC / 100n}.${String(RATE_SATANG_PER_USDC % 100n).padStart(2, "0")}`,
  real: false,
});

/** Never rejects. `wire` is there only for the call that made the request. */
export async function getPrice(satang: bigint): Promise<PriceAnswer> {
  const api = process.env.NEXT_PUBLIC_API_URL;
  if (!api) return { price: sample(satang) };
  const hit = cache.get(satang);
  if (hit && Date.now() - hit.at < REUSE_MS) return { price: await hit.price };

  const started = Date.now();
  let wire: Omit<Wire, "id"> | undefined;
  const note = (ok: boolean, detail: string) => {
    let host = api;
    try { host = new URL(api).host; } catch {}
    wire = { name: "POST /api/quote", host, ms: Date.now() - started, detail, ok, at: Date.now() };
  };
  const price = (async (): Promise<Price> => {
    try {
      const response = await requestQuote({ qrPayload: demoPayload(satang), payer: PAYER });
      const quote = checkQuote(response, { payer: PAYER, satang, now: Date.now() });
      note(true, usdcText(quote.tokenAmount));
      return { satang, usdc: quote.tokenAmount, thbPerUsdc: quote.rate.thbPerUsdc, real: true, expiry: Number(quote.expiry) };
    } catch (error) {
      note(false, error instanceof Error ? error.message : "failed");
      return sample(satang);
    }
  })();
  cache.set(satang, { at: started, price });
  const answer = await price;
  return { price: answer, wire };
}
