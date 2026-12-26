import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBookings, parseOrders } from "./events.ts";
import { bookingLog, id, payLog } from "./fixtures.test.ts";

test("orders keep their steps in chain order, whatever order the logs arrive in", () => {
  const [order] = parseOrders([payLog.refunded(1, 12), payLog.processing(1, 11), payLog.paid(1, 10)]);
  assert.deepEqual(order.history.map((e) => e.status), [1, 2, 4]);
  assert.deepEqual([order.satang, order.usdc], [2000n, 600_000n]);
});

test("a dispute belongs to the booking filed in the same transaction", () => {
  const records = parseBookings([
    bookingLog.status(1, 1, 10), bookingLog.status(2, 1, 11), bookingLog.status(1, 2, 20), bookingLog.status(2, 2, 21),
    bookingLog.status(1, 4, 30), bookingLog.request(261, 30), bookingLog.status(2, 4, 31), bookingLog.request(262, 31),
  ]);
  assert.equal(records.find((r) => r.bookingId === id(1))?.disputeId, 261n);
  assert.equal(records.find((r) => r.bookingId === id(2))?.disputeId, 262n);
});

test("unknown statuses, unknown logs, removed logs and repeats are ignored", () => {
  const junk = { ...bookingLog.status(9, 1, 1), topics: [id(5)] };
  const [record] = parseBookings([
    junk, bookingLog.status(1, 1, 10), bookingLog.status(1, 99, 11), bookingLog.status(1, 2, 20),
    bookingLog.status(1, 2, 21), { ...bookingLog.status(1, 3, 30), removed: true },
  ]);
  assert.deepEqual(record.history.map((e) => e.status), [1, 2]);
  assert.deepEqual(parseOrders([payLog.settled(1, 10)]), []);
});
