import { RATE_SATANG_PER_USDC } from "../config.ts";
import { request } from "../live/api.ts";
import { checkPreview, type Preview } from "../live/quote.ts";
import { satangToUsdcMicro } from "../money.ts";
import { demoPayload } from "../qr.ts";
import { usdcText } from "./story.ts";
import type { Price, Wire } from "./types.ts";

export type PriceAnswer = { price: Price; wire?: Omit<Wire, "id"> };

const REUSE_MS = 60_000;
const TIMEOUT_MS = 20_000;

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
    wire = { name: "POST /api/quote/preview", host, ms: Date.now() - started, detail, ok, at: Date.now() };
  };
  const price = (async (): Promise<Price> => {
    try {
      // A preview, not a quote: a quote needs a login, and visitors have none.
      const { total, rate } = checkPreview(await request<Preview>("/api/quote/preview", { qrPayload: demoPayload(satang) }, TIMEOUT_MS), satang);
      note(true, usdcText(total));
      return { satang, usdc: total, thbPerUsdc: rate.thbPerUsdc, real: true };
    } catch (error) {
      note(false, error instanceof Error ? error.message : "failed");
      return sample(satang);
    }
  })();
  cache.set(satang, { at: started, price });
  const answer = await price;
  return { price: answer, wire };
}
