import test from "node:test";
import assert from "node:assert/strict";
import { MIN_ETH, nextStep, type StepInput } from "./step.ts";

const ready: StepInput = {
  busy: false, ready: true, connected: true, rightChain: true, amount: 1_000_000n, readFailed: false,
  fee: 80_000n, feeFailed: false, usdc: 5_000_000n, eth: MIN_ETH, allowed: true,
};
const step = (change: Partial<StepInput>) => nextStep({ ...ready, ...change });

test("each state of the wallet and the amount gives one step", () => {
  assert.equal(step({}), "move");
  assert.equal(step({ allowed: false }), "allow");
  assert.equal(step({ allowed: undefined }), "reading");
  assert.equal(step({ eth: MIN_ETH - 1n }), "gas");
  assert.equal(step({ eth: undefined }), "reading");
  assert.equal(step({ usdc: 999_999n }), "short");
  assert.equal(step({ usdc: 0n }), "short");
  assert.equal(step({ usdc: undefined }), "reading");
  assert.equal(step({ amount: 400_000n }), "change");
  assert.equal(step({ amount: 11_000_000n, usdc: 20_000_000n }), "change");
  assert.equal(step({ amount: 600_000n, fee: 300_000n }), "change");
  assert.equal(step({ fee: undefined }), "reading");
  assert.equal(step({ fee: undefined, feeFailed: true }), "refee");
  assert.equal(step({ readFailed: true }), "reread");
  assert.equal(step({ rightChain: false }), "switch");
  assert.equal(step({ amount: null }), "amount");
  assert.equal(step({ connected: false }), "connect");
  assert.equal(step({ ready: false }), "starting");
  assert.equal(step({ busy: true }), "busy");
});

test("the earlier step wins", () => {
  const wrong: Partial<StepInput>[] = [
    { busy: true }, { ready: false }, { connected: false }, { amount: null }, { rightChain: false },
    { readFailed: true }, { fee: undefined, feeFailed: true }, { usdc: 0n }, { eth: 0n }, { allowed: false },
  ];
  const expected = ["busy", "starting", "connect", "amount", "switch", "reread", "refee", "short", "gas", "allow"];
  // Everything from `i` on is wrong at once.
  wrong.forEach((_, i) => assert.equal(step(Object.assign({}, ...wrong.slice(i).reverse())), expected[i]));
});
