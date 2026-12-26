import assert from "node:assert/strict";
import { test } from "node:test";
import { parseOrders } from "./events.ts";
import { id, payLog } from "./fixtures.test.ts";

test("orders keep their steps in chain order, whatever order the logs arrive in", () => {
  const [order] = parseOrders([payLog.refunded(1, 12), payLog.processing(1, 11), payLog.paid(1, 10)]);
  assert.deepEqual(order.history.map((e) => e.status), [1, 2, 4]);
  assert.deepEqual([order.satang, order.usdc], [2000n, 600_000n]);
});

test("unknown logs, removed logs and repeats are ignored", () => {
  const junk = { ...payLog.paid(9, 1), topics: [id(5)] };
  const [order] = parseOrders([junk, payLog.paid(1, 10), payLog.processing(1, 11), payLog.processing(1, 12), { ...payLog.settled(1, 13), removed: true }]);
  assert.deepEqual(order.history.map((e) => e.status), [1, 2]);
  assert.deepEqual(parseOrders([payLog.settled(1, 10)]), []);
});
