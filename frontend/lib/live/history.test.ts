import assert from "node:assert/strict";
import test from "node:test";
import { dayHeading, dayKey, inPeriod, matches, ofKind, paymentEntry, spending, timeOfDay } from "./history.ts";
import type { Payment } from "./payments.ts";

const hex = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as const;
const who = `0x${"a".repeat(40)}` as const;
const now = Date.parse("2026-12-26T12:00:00+07:00");
const at = (iso: string) => Date.parse(`${iso}+07:00`);
const payment = (over: Partial<Payment> = {}): Payment => ({
  orderId: hex(1), payer: who, satang: 6000n, usdc: 1_778_041n, rate: "33.88", maskedId: "****1234",
  expiry: 1_800_000_000n, createdAt: now, status: "settled",
  receipt: { ref: "DEMO-0007", thb: "60.00", usdc: "1.778041", rate: "33.88", txHash: hex(2), transRefHash: hex(3) },
  ...over,
});
test("payments: words, state and where each row opens", () => {
  assert.equal(paymentEntry(payment()).state, "done");
  assert.equal(paymentEntry(payment()).href, `/receipt?order=${hex(1)}`);
  for (const [status, state] of [["quoted", "open"], ["paid", "open"], ["processing", "open"], ["refunded", "refunded"], ["expired", "failed"]] as const) {
    const e = paymentEntry(payment({ status, receipt: undefined }));
    assert.equal(e.state, state, status);
    assert.equal(e.href, `/pay?order=${hex(1)}`, status);
  }
  assert.equal(paymentEntry(payment({ status: "expired" })).status, "Price ran out");
});

test("days turn over at midnight in Bangkok", () => {
  assert.equal(dayKey(at("2026-12-26T00:00:00")), "2026-12-26");
  assert.equal(dayKey(at("2026-12-25T23:59:59")), "2026-12-25");
  assert.equal(dayHeading(at("2026-12-26T00:01:00"), now), "Today");
  assert.equal(dayHeading(at("2026-12-25T23:59:00"), now), "Yesterday");
  assert.equal(dayHeading(at("2026-12-19T09:00:00"), now), "Sat, 19 Dec 2026");
  assert.equal(timeOfDay(at("2026-12-26T00:05:00")), "00:05");
});

test("periods: seven days with today, and the calendar month", () => {
  assert.ok(inPeriod(at("2026-12-20T00:00:00"), "week", now));
  assert.ok(!inPeriod(at("2026-12-19T23:59:59"), "week", now));
  assert.ok(inPeriod(at("2026-12-01T00:00:00"), "month", now));
  assert.ok(!inPeriod(at("2026-11-30T23:59:59"), "month", now));
  assert.ok(inPeriod(0, "all", now));
});

test("search needs every word, in any case", () => {
  const e = paymentEntry(payment({ satang: 100_000n }));
  for (const q of ["", "quick CONFIRMED", "1000", "1000.00", "฿1,000", "1.78", "demo-0007", "1234", "26 dec", hex(1).slice(-8)]) {
    assert.ok(matches(e, q), q);
  }
  for (const q of ["refunded", "quick refunded", "999", "000001"]) assert.equal(matches(e, q), q === "000001", q);
});

test("kinds", () => {
  const paid = paymentEntry(payment());
  const back = paymentEntry(payment({ status: "refunded" }));
  assert.deepEqual([paid, back].map((e) => ofKind(e, "refunds")), [false, true]);
  assert.ok(ofKind(paid, "all") && ofKind(back, "all"));
});

test("spending counts only settled payments, in whole units", () => {
  const sum = spending([
    payment(), payment({ satang: 6001n }), payment({ status: "refunded" }), payment({ status: "processing" }), payment({ status: "expired" }),
  ]);
  assert.deepEqual([sum.satang, sum.usdc, sum.count, sum.average], [12_001n, 3_556_082n, 2, 6001n]);
  assert.deepEqual(sum.refunded, { count: 1, usdc: 1_778_041n });
  assert.equal(sum.fees, 2n * spending([payment()]).fees!);
  assert.ok(spending([payment()]).fees! > 0n);
});

test("a fee that cannot be worked out is left out, never guessed", () => {
  assert.equal(spending([payment(), payment({ receipt: undefined })]).fees, undefined);
  assert.equal(spending([payment({ receipt: { ...payment().receipt!, usdc: "9" } }), payment()]).fees, undefined);
  assert.deepEqual(spending([]), { satang: 0n, usdc: 0n, count: 0, average: undefined, fees: 0n, refunded: { count: 0, usdc: 0n } });
});
