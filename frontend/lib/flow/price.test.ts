import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { getPrice } from "./price.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.NEXT_PUBLIC_API_URL;
});

test("without an API the sample price is used and nothing is requested", async () => {
  globalThis.fetch = () => assert.fail("no request expected");
  const { price, wire } = await getPrice(6000n);
  assert.deepEqual([price.usdc, price.thbPerUsdc, price.real, wire], [1_851_852n, "32.40", false, undefined]);
});

test("a failing API falls back to the sample price and says so on the wire", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.test";
  globalThis.fetch = async () => { throw new Error("offline"); };
  const { price, wire } = await getPrice(7000n);
  assert.equal(price.real, false);
  assert.deepEqual([wire?.name, wire?.host, wire?.ok], ["POST /api/quote", "api.test", false]);
});

test("a real quote is asked for once and shared", async () => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.test";
  let requests = 0;
  const expiry = Math.floor(Date.now() / 1000) + 120;
  const word = `0x${"a".repeat(64)}`;
  globalThis.fetch = async (_url, init) => {
    requests++;
    const { payer } = JSON.parse(String(init?.body));
    return Response.json({
      quote: { orderId: word, payer, qrCommitment: word, thbSatang: "8000", tokenAmount: "2400000", expiry: String(expiry) },
      merchant: { maskedId: "x" }, rate: { thbPerUsdc: "33.33" }, signature: "0x12",
    });
  };
  const [first, second] = await Promise.all([getPrice(8000n), getPrice(8000n)]);
  const third = await getPrice(8000n);
  assert.equal(requests, 1);
  assert.deepEqual(first.price, { satang: 8000n, usdc: 2_400_000n, thbPerUsdc: "33.33", real: true, expiry });
  assert.deepEqual([second.price, third.price], [first.price, first.price]);
  assert.deepEqual([first.wire?.ok, second.wire, third.wire], [true, undefined, undefined]);
  assert.ok(Math.abs(Date.now() - first.wire!.at) < 5_000);
});
