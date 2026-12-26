import test from "node:test";
import assert from "node:assert/strict";
import { exampleOrder, exampleTx, matchesPayout } from "./demo.ts";

test("the simulated payout must match the order, receipt and hash of the reference", () => {
  const record = { orderId: exampleOrder, simulated: true, ref: "DEMO-0003",
    transRefHash: "0x0a53f30f5f6a0304aefa8d27ee16b64fc1ffda10f9ee37f2a693869a0e6386aa" } as const;
  assert.ok(matchesPayout(exampleOrder, record, record));
  assert.ok(!matchesPayout(exampleTx, record, record));
  assert.ok(!matchesPayout(exampleOrder, record, { ...record, simulated: false }));
  const wrong = { ...record, ref: "DEMO-0004" };
  assert.ok(!matchesPayout(exampleOrder, wrong, wrong));
});
