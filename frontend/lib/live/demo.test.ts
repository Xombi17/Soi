import test from "node:test";
import assert from "node:assert/strict";
import { exampleOrder, exampleTx, matchesPayout } from "./demo.ts";

test("the simulated payout must match the order, receipt and hash of the reference", () => {
  const record = { orderId: exampleOrder, simulated: true, ref: "DEMO-0004",
    transRefHash: "0x14ad6b4e7bdea415bd2fae04f9cfed95feae0483d5105ebd95fbfd958476f5be" } as const;
  assert.ok(matchesPayout(exampleOrder, record, record));
  assert.ok(!matchesPayout(exampleTx, record, record));
  assert.ok(!matchesPayout(exampleOrder, record, { ...record, simulated: false }));
  const wrong = { ...record, ref: "DEMO-0005" };
  assert.ok(!matchesPayout(exampleOrder, wrong, wrong));
});
