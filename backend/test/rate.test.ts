import { describe, expect, it, vi } from "vitest";

import { createRateSource, type Rate, usdcForSatang } from "@/lib/rate";

const coinbase = (amount: unknown) => () =>
  Response.json({ data: { amount, base: "USDC", currency: "THB" } });
const coingecko = (thb: unknown) => () => Response.json({ "usd-coin": { thb } });
const down = () => {
  throw new TypeError("fetch failed");
};

type Reply = () => Response;

function setup(replies: { coinbase: Reply; coingecko: Reply }) {
  const clock = { t: 1000 };
  const feeds = { ...replies };
  const fetch = vi.fn(async (input: string | URL | Request) =>
    String(input).includes("coinbase") ? feeds.coinbase() : feeds.coingecko(),
  );
  const getRate = createRateSource({ fetch, now: () => clock.t });
  return { clock, feeds, fetch, getRate };
}

const fallback = { thbPerUsdc: "33.80", source: "fallback", spreadBps: 40 };

describe("getRate", () => {
  it("uses Coinbase first, with a timeout", async () => {
    const { getRate, fetch } = setup({
      coinbase: coinbase("33.8766765"),
      coingecko: coingecko(33.83),
    });
    expect(await getRate()).toEqual({
      thbPerUsdc: "33.8766765",
      source: "coinbase",
      spreadBps: 40,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "https://api.coinbase.com/v2/prices/USDC-THB/spot",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it.each([
    ["is unreachable", down],
    ["answers 500", () => new Response("no", { status: 500 })],
    ["answers something other than JSON", () => new Response("<html>")],
    ["answers another shape", () => Response.json({})],
    ["answers null", () => Response.json(null)],
    ["quotes too low", coinbase("24.99999999")],
    ["quotes too high", coinbase("45.1")],
    ["quotes text", coinbase("3.3e1")],
  ])("falls back to CoinGecko when Coinbase %s", async (_, reply) => {
    const { getRate } = setup({ coinbase: reply, coingecko: coingecko(33.83) });
    expect(await getRate()).toEqual({ thbPerUsdc: "33.83", source: "coingecko", spreadBps: 40 });
  });

  it.each([
    ["is unreachable", down],
    ["quotes an implausible price", coingecko(1)],
  ])("uses the fixed rate when CoinGecko also %s", async (_, reply) => {
    const { getRate } = setup({ coinbase: down, coingecko: reply });
    expect(await getRate()).toEqual(fallback);
  });

  it.each(["25", "45"])("accepts the boundary %s", async (amount) => {
    const { getRate } = setup({ coinbase: coinbase(amount), coingecko: down });
    expect((await getRate()).thbPerUsdc).toBe(amount);
  });

  it("cuts a long price to 8 decimals", async () => {
    const { getRate } = setup({ coinbase: coinbase("33.123456789123"), coingecko: down });
    expect((await getRate()).thbPerUsdc).toBe("33.12345678");
  });

  it("caches a good value for 60 seconds", async () => {
    const { getRate, clock, feeds, fetch } = setup({
      coinbase: coinbase("33.5"),
      coingecko: down,
    });
    await getRate();
    feeds.coinbase = coinbase("34");
    clock.t += 59;
    expect((await getRate()).thbPerUsdc).toBe("33.5");
    expect(fetch).toHaveBeenCalledTimes(1);
    clock.t += 1;
    expect((await getRate()).thbPerUsdc).toBe("34");
  });

  it("does not cache the fixed rate", async () => {
    const { getRate, feeds } = setup({ coinbase: down, coingecko: down });
    await getRate();
    feeds.coinbase = coinbase("34");
    expect((await getRate()).source).toBe("coinbase");
  });

  it("reuses the last good value for 10 minutes, then gives it up", async () => {
    const { getRate, clock, feeds } = setup({ coinbase: coinbase("33.5"), coingecko: down });
    const good = await getRate();
    feeds.coinbase = down;
    clock.t += 600;
    expect(await getRate()).toEqual(good);
    clock.t += 1;
    expect(await getRate()).toEqual(fallback);
  });
});

describe("usdcForSatang", () => {
  const rate = (thbPerUsdc: string): Rate => ({ thbPerUsdc, source: "fallback", spreadBps: 40 });

  it("adds the spread and rounds up", () => {
    // 100 THB / 33.80 * 1.004 = 2.970414201... USDC
    expect(usdcForSatang(10_000n, rate("33.80"))).toBe(2_970_415n);
  });

  it("does not round an exact result up", () => {
    // 168 THB / 33.7344 * 1.004 = 5 USDC exactly
    expect(usdcForSatang(16_800n, rate("33.7344"))).toBe(5_000_000n);
  });

  it("stays exact beyond float precision", () => {
    expect(usdcForSatang(3_380_000_000_000_000_000n, rate("33.80"))).toBe(
      1_004_000_000_000_000_000_000n,
    );
  });
});
