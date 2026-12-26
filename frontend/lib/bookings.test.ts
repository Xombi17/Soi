import test from "node:test";
import assert from "node:assert/strict";
import {
  accept, acceptMissed, ACCEPT_MS, canReport, cancel, COMPLAINT_MS, dispute, HOUR_MS, isItemId, ITEMS, jumpTo, offer,
  release, reportUntil, rule, shares, statusWords, toLocalInput, tomorrowAtTen, type Booking, type Ruling, type Status,
} from "./bookings.ts";

const NOW = 1_800_000_000_000;
const START = NOW + 48 * HOUR_MS;
const make = (over: Partial<Booking> = {}): Booking => ({ ...offer({ id: "a", itemId: "cooking", amount: 5_000_000n, serviceTime: START }, NOW), ...over });
const accepted = () => accept(make(), NOW);
const disputed = () => dispute(accepted(), "payer", "The class did not happen", NOW);
const every: Record<Status, Booking> = {
  offered: make(), accepted: accepted(), released: release(accepted(), "payer", NOW),
  disputed: disputed(), ruled: rule(disputed(), 1), refunded: cancel(make(), "payer", NOW + ACCEPT_MS + 1),
};
const others = (...allowed: Status[]) => Object.values(every).filter((b) => !allowed.includes(b.status));

test("offer holds the money and sets the deadlines", () => {
  const b = make();
  assert.equal(b.status, "offered");
  assert.equal(b.acceptDeadline, NOW + ACCEPT_MS);
  assert.equal(b.complaintWindow, COMPLAINT_MS);
  assert.equal(shares(b), null);
  const soon = offer({ id: "b", itemId: "tour", amount: 4_000_000n, serviceTime: NOW + HOUR_MS }, NOW);
  assert.equal(soon.acceptDeadline, soon.serviceTime);
});

test("offer rejects bad amounts and past start times", () => {
  for (const amount of [0n, -1n, 5_000_001n]) assert.throws(() => offer({ id: "x", itemId: "cooking", amount, serviceTime: START }, NOW));
  for (const serviceTime of [NOW, NOW - 1, Number.NaN]) assert.throws(() => offer({ id: "x", itemId: "cooking", amount: 1n, serviceTime }, NOW));
});

test("listings stay within the contract cap", () => {
  for (const item of Object.values(ITEMS)) assert.ok(item.amount > 0n && item.amount <= 5_000_000n);
  assert.ok(isItemId("scooter"));
  for (const bad of [null, "", "toString", "boat"]) assert.equal(isItemId(bad), false);
});

test("accept works until the deadline, and only on an offer", () => {
  assert.equal(accept(make(), NOW).status, "accepted");
  assert.equal(accept(make(), NOW + ACCEPT_MS).status, "accepted");
  assert.throws(() => accept(make(), NOW + ACCEPT_MS + 1));
  for (const b of others("offered")) assert.throws(() => accept(b, NOW), b.status);
});

test("cancel is for the payer, after the deadline, on an offer", () => {
  const late = NOW + ACCEPT_MS + 1;
  assert.equal(cancel(make(), "payer", late).status, "refunded");
  assert.throws(() => cancel(make(), "payer", NOW + ACCEPT_MS));
  assert.throws(() => cancel(make(), "other", late));
  for (const b of others("offered")) assert.throws(() => cancel(b, "payer", late), b.status);
});

test("release: payer any time after accept, anyone after the review time", () => {
  assert.equal(release(accepted(), "payer", NOW).status, "released");
  assert.equal(release(accepted(), "payer", START + 10 * COMPLAINT_MS).status, "released");
  assert.throws(() => release(accepted(), "other", reportUntil(accepted())));
  assert.equal(release(accepted(), "other", reportUntil(accepted()) + 1).status, "released");
  for (const b of others("accepted")) for (const actor of ["payer", "other"] as const) assert.throws(() => release(b, actor, reportUntil(b) + 1), b.status);
});

test("dispute is for the payer, on an accepted booking, within the review time", () => {
  const b = dispute(accepted(), "payer", "  It was closed  ", reportUntil(accepted()));
  assert.equal(b.status, "disputed");
  assert.equal(b.evidence, "It was closed");
  assert.throws(() => dispute(accepted(), "payer", "late", reportUntil(accepted()) + 1));
  assert.throws(() => dispute(accepted(), "other", "no", NOW));
  assert.throws(() => dispute(accepted(), "payer", "   ", NOW));
  assert.throws(() => dispute(accepted(), "payer", "x".repeat(501), NOW));
  assert.equal(dispute(accepted(), "payer", "x".repeat(500), NOW).status, "disputed");
  for (const s of others("accepted")) assert.throws(() => dispute(s, "payer", "again", NOW), s.status);
});

test("rule only applies to a dispute", () => {
  for (const r of [0, 1, 2, 3] as const) assert.equal(rule(disputed(), r).status, "ruled");
  assert.throws(() => rule(disputed(), 4 as Ruling));
  for (const b of others("disputed")) assert.throws(() => rule(b, 1), b.status);
});

test("each ruling pays the right side", () => {
  const all = 5_000_000n;
  assert.deepEqual(shares(rule(disputed(), 0)), { payer: 0n, seller: all });
  assert.deepEqual(shares(rule(disputed(), 1)), { payer: 0n, seller: all });
  assert.deepEqual(shares(rule(disputed(), 2)), { payer: all, seller: 0n });
  assert.deepEqual(shares(rule(disputed(), 3)), { payer: 2_500_000n, seller: 2_500_000n });
  assert.deepEqual(shares(every.released), { payer: 0n, seller: all });
  assert.deepEqual(shares(every.refunded), { payer: all, seller: 0n });
});

test("shares always add up to the amount, with the odd unit to the seller", () => {
  for (const amount of [1n, 2n, 3n, 4_999_999n, 5_000_000n]) {
    for (const r of [0, 1, 2, 3] as const) {
      const s = shares(make({ amount, status: "ruled", ruling: r }))!;
      assert.equal(s.payer + s.seller, amount);
    }
    const half = shares(make({ amount, status: "ruled", ruling: 3 }))!;
    assert.equal(half.seller - half.payer, amount % 2n);
  }
});

test("demo clock moves one booking forward and never back", () => {
  const b = make();
  const missed = jumpTo(b, b.acceptDeadline + 1, NOW);
  assert.ok(acceptMissed(missed, NOW));
  assert.equal(statusWords(missed, NOW), "The seller did not answer in time");
  assert.equal(cancel(missed, "payer", NOW).status, "refunded");
  assert.equal(acceptMissed(b, NOW), false);
  assert.equal(jumpTo(missed, NOW, NOW).offset, missed.offset);

  const a = accepted();
  assert.ok(canReport(jumpTo(a, a.serviceTime, NOW), NOW));
  const over = jumpTo(a, reportUntil(a) + 1, NOW);
  assert.equal(canReport(over, NOW), false);
  assert.throws(() => dispute(over, "payer", "late", NOW));
  assert.equal(release(over, "other", NOW).status, "released");
});

test("status is always put in plain words", () => {
  for (const b of Object.values(every)) assert.ok(statusWords(b, NOW).length > 0);
});

test("default start time is tomorrow at 10:00 local", () => {
  const t = tomorrowAtTen(NOW);
  assert.ok(t > NOW);
  assert.match(toLocalInput(t), /^\d{4}-\d{2}-\d{2}T10:00$/);
  assert.equal(new Date(toLocalInput(t)).getTime(), t);
});
