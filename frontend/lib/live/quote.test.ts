import test from "node:test";
import assert from "node:assert/strict";
import type { QuoteResponse } from "@ethcm/api";
import { allowanceFor, checkPreview, checkQuote, payArgs, receiptFee, secondsLeft, showRate } from "./quote.ts";

const payer = `0x${"Ab".repeat(20)}` as const;
const now = 1_000_000_000;
const response = (over: Partial<QuoteResponse["quote"]> = {}): QuoteResponse => ({
  quote: {
    orderId: `0x${"1".repeat(64)}`, payer, qrCommitment: `0x${"2".repeat(64)}`,
    thbSatang: "2000", tokenAmount: "592739", expiry: String(now / 1000 + 120), ...over,
  },
  merchant: { maskedId: "****0000" },
  rate: { thbPerUsdc: "33.8766765", source: "test", spreadBps: 40 },
  signature: "0xabcd",
});
const check = (over?: Partial<QuoteResponse["quote"]>) =>
  checkQuote(response(over), { payer: payer.toLowerCase() as `0x${string}`, satang: 2000n, now });

test("receipt fee uses the rounded difference and only displays for a matching total", () => {
  const settled = { thb: "1.00", usdc: "0.029637", rate: "33.8766765" };
  assert.equal(receiptFee(settled), "0.000118");
  assert.equal(receiptFee({ ...settled, usdc: "0.029636" }), undefined);
  assert.equal(receiptFee({ ...settled, rate: "0.00" }), undefined);
});

test("a good quote comes back with bigints", () => {
  const q = check();
  assert.equal(q.tokenAmount, 592739n);
  assert.equal(q.thbSatang, 2000n);
  assert.equal(secondsLeft(q.expiry, now), 120);
  assert.equal(payArgs(q)[0].expiry, q.expiry);
  assert.equal(check({ tokenAmount: "5000000" }).tokenAmount, 5_000_000n);
});

test("a quote that does not fit the request is refused", () => {
  for (const over of [
    { payer: `0x${"c".repeat(40)}` as const },
    { thbSatang: "2001" },
    { tokenAmount: "0" },
    { tokenAmount: "5000001" },
    { tokenAmount: "1.5" },
    { expiry: String(now / 1000) },
  ])
    assert.throws(() => check(over), JSON.stringify(over));
});

test("the allowance is 2% more, rounded up, at most 5 USDC", () => {
  assert.equal(allowanceFor(100n), 102n);
  assert.equal(allowanceFor(592739n), 604594n);
  assert.equal(allowanceFor(4_999_999n), 5_000_000n);
});

test("the rate rounds by integers", () => {
  assert.equal(showRate("33.8766765"), "33.88");
  assert.equal(showRate("33.875"), "33.88");
  assert.equal(showRate("33.999"), "34.00");
  assert.equal(showRate("32"), "32.00");
});

test("previews work without a payer and never authorize an oversized or external payment", () => {
  const preview = { thbSatang: "2000", tokenAmount: "592739", feeMicro: "2362", rate: response().rate, eligible: false };
  const checked = checkPreview(preview, 2000n);
  assert.equal(checked.eligible, false);
  assert.equal(checked.total - checked.fee, 590377n);
  assert.equal(checkPreview({ ...preview, eligible: true }, 2000n).eligible, true);
  assert.equal(checkPreview({ ...preview, eligible: true, tokenAmount: "5000001" }, 2000n).eligible, false);
  assert.throws(() => checkPreview(preview, 1000n));
  assert.throws(() => checkPreview({ ...preview, feeMicro: "-1" }, 2000n));
});
