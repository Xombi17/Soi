import { tokenAt } from "./chain.ts";
import assert from "node:assert/strict";
import test from "node:test";
import type { StoredBooking } from "./booking/store.ts";
import { STATUS, type ChainBooking } from "./booking/view.ts";
import { activityBooking, activityBridge, activityPayment, bookingEntry, bridgeEntry, dayHeading, dayKey, inPeriod, matches, ofKind, paymentEntry, spending, timeOfDay } from "./history.ts";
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
const stored: StoredBooking = {
  id: hex(9), item: "Cooking class", seller: who, amount: 3_000_000n, serviceTime: BigInt(now / 1000 + 86_400),
  acceptDeadline: BigInt(now / 1000 + 3600), complaintWindow: 3600n, termsHash: hex(4), createdAt: now,
};
const chain = (status: number, ruling = 0): ChainBooking => ({
  payer: who, seller: `0x${"b".repeat(40)}`, amount: stored.amount, serviceTime: stored.serviceTime,
  acceptDeadline: stored.acceptDeadline, complaintWindow: 3600n, termsHash: hex(4), disputeId: 0n, ruling, status,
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

test("bookings: the contract decides the state", () => {
  const state = (c: ChainBooking | null | undefined, t = now) => bookingEntry(stored, c, who, t).state;
  assert.equal(state(chain(STATUS.Released)), "done");
  for (const ruling of [0, 1]) assert.equal(state(chain(STATUS.Ruled, ruling)), "done");
  // Ruling 2 is a full refund; ruling 3 returns half and still belongs under refunds.
  for (const ruling of [2, 3]) assert.equal(state(chain(STATUS.Ruled, ruling)), "refunded");
  assert.equal(state(chain(STATUS.Refunded)), "refunded");
  assert.equal(state(chain(STATUS.Offered)), "open");
  assert.equal(state(null), "open");
  assert.equal(state(null, now + 7_200_000), "failed");
  assert.equal(state(undefined), "open");
  const e = bookingEntry(stored, chain(STATUS.Offered), who, now);
  assert.deepEqual([e.status, e.href, e.title, e.satang], ["Waiting for the seller", `/bookings/${hex(9)}`, "Cooking class", undefined]);
  assert.equal(bookingEntry(stored, undefined, who, now).status, "Reading the status");
  assert.equal(bookingEntry(stored, undefined, who, now, true).status, "Could not read the status");
  assert.equal(bookingEntry(stored, chain(STATUS.Released), who, now, true).status, "The seller was paid (may be old)");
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
  assert.ok(matches(bookingEntry(stored, chain(STATUS.Released), who, now), "cooking paid 3.00"));
});

test("kinds", () => {
  const paid = paymentEntry(payment());
  const back = bookingEntry(stored, chain(STATUS.Refunded), who, now);
  const bridged = bridgeEntry({
    sourceTx: hex(5), sender: who, ethWei: "1000000000000000", status: "paid", tusdOut: "1577000",
    payoutTxHash: hex(6), createdAt: Math.floor(now / 1000), updatedAt: Math.floor(now / 1000),
  });
  assert.deepEqual([paid, back, bridged].map((e) => ofKind(e, "payments")), [true, false, false]);
  assert.deepEqual([paid, back, bridged].map((e) => ofKind(e, "bookings")), [false, true, false]);
  assert.deepEqual([paid, back, bridged].map((e) => ofKind(e, "bridge")), [false, false, true]);
  assert.deepEqual([paid, back, bridged].map((e) => ofKind(e, "refunds")), [false, true, false]);
  assert.ok(ofKind(paid, "all") && ofKind(back, "all") && ofKind(bridged, "all"));
});

test("bridge rows show both sides of the conversion", () => {
  const paid = bridgeEntry({
    sourceTx: hex(5), sender: who, ethWei: "1000000000000000", status: "paid", tusdOut: "1577000",
    payoutTxHash: hex(6), createdAt: Math.floor(now / 1000), updatedAt: Math.floor(now / 1000),
  });
  assert.equal(paid.amount, "0.001 ETH → 1.58 tUSD");
  assert.equal(paid.status, "Received 1.58 tUSD");
  assert.equal(paid.state, "done");
  assert.equal(paid.href, "/bridge");
  assert.ok(matches(paid, "bridge 1.58"));
  assert.ok(matches(paid, hex(5).slice(-8)));
  const pending = bridgeEntry({
    sourceTx: hex(7), sender: who, ethWei: "200000000000000", status: "pending",
    createdAt: Math.floor(now / 1000), updatedAt: Math.floor(now / 1000),
  });
  assert.equal(pending.amount, "0.0002 ETH");
  assert.equal(pending.status, "Waiting for the bridged ETH");
  assert.equal(pending.state, "open");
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

test("split rulings show the refunded and seller halves", () => {
  const split = bookingEntry(stored, chain(STATUS.Ruled, 3), who, now);
  assert.equal(split.state, "refunded");
  assert.equal(split.partial, true);
  assert.equal(split.refundUsdc, 1_500_000n);
  assert.match(split.status, /1\.50 USDC refunded, 1\.50 USDC to seller/);
  assert.ok(matches(split, "1.50 refunded"));

  const full = bookingEntry(stored, chain(STATUS.Ruled, 2), who, now);
  assert.equal(full.state, "refunded");
  assert.equal(full.partial, undefined);
  assert.equal(full.refundUsdc, 3_000_000n);
  assert.doesNotMatch(full.status, /to seller/);

  const sellerWins = bookingEntry(stored, chain(STATUS.Ruled, 1), who, now);
  assert.equal(sellerWins.state, "done");
  assert.equal(sellerWins.refundUsdc, undefined);
});

test("server-backed rows convert to the same entries as local rows", () => {
  const payment = activityPayment({
    kind: "payment", id: hex(1), createdAt: now, payer: who, maskedId: "****1234",
    thbSatang: "6000", tokenAmount: "1778041", thbPerUsdc: "33.88", expiry: "1800000000", status: "settled",
    receipt: { ref: "DEMO-0007", thb: "60.00", usdc: "1.778041", rate: "33.88", txHash: hex(2), transRefHash: hex(3) },
  });
  assert.equal(paymentEntry(payment).status, "Test payment confirmed");
  assert.equal(paymentEntry(payment).at, now);

  const booking = activityBooking({
    kind: "booking", id: hex(9), createdAt: now, itemRef: "Cooking class", seller: who, amount: "3000000",
    serviceTime: String(now / 1000 + 86_400), acceptDeadline: String(now / 1000 + 3600), complaintWindow: "3600",
    termsHash: hex(4),
  });
  const entry = bookingEntry(booking, chain(STATUS.Ruled, 3), who, now);
  assert.equal(entry.title, "Cooking class");
  assert.equal(entry.href, `/bookings/${hex(9)}`);
  assert.equal(entry.partial, true);

  const bridge = activityBridge({
    kind: "bridge", id: hex(5), createdAt: now, updatedAt: now, sender: who, ethWei: "1000000000000000",
    status: "paid", tusdOut: "1577000", payoutTxHash: hex(6),
  });
  assert.equal(bridgeEntry(bridge).amount, "0.001 ETH → 1.58 tUSD");
});

test("a payment keeps the token it was made in", () => {
  assert.equal(tokenAt(Date.UTC(2026, 11, 26, 15, 38)), "USDC");
  assert.equal(tokenAt(Date.UTC(2026, 11, 27, 1)), "tUSD");
});
