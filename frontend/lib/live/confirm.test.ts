import test from "node:test";
import assert from "node:assert/strict";
import { confirmPayment, type ConfirmOptions } from "./confirm.ts";

const a = `0x${"a".repeat(64)}` as const;
const b = `0x${"b".repeat(64)}` as const;

function run(over: Partial<ConfirmOptions> = {}, txHash: typeof a | null = a) {
  let time = 0;
  const hashes: string[] = [];
  const done = confirmPayment({
    payment: () => ({ txHash: txHash ?? undefined, expiry: 100n }),
    receipt: async (hash) => ({ status: "success", hash }),
    chainStatus: async () => 0,
    find: async () => undefined,
    onHash: (h) => hashes.push(h),
    sleep: async (ms) => { time += ms; },
    now: () => time,
    ...over,
  });
  return { done, hashes, time: () => time };
}

test("a mined payment, also after a speed up", async () => {
  assert.deepEqual(await run().done, { kind: "mined", hash: a });
  const fast = run({ receipt: async () => ({ status: "success", hash: b, replaced: "repriced" }) });
  assert.deepEqual(await fast.done, { kind: "mined", hash: b });
  assert.deepEqual(fast.hashes, [b]);
});

test("a revert or a cancel moved nothing, unless the order exists", async () => {
  assert.deepEqual(await run({ receipt: async (hash) => ({ status: "reverted", hash }) }).done, { kind: "nothing" });
  assert.deepEqual(await run({ receipt: async () => ({ status: "success", hash: b, replaced: "cancelled" }) }).done, { kind: "nothing" });
  // A different transaction took the nonce: the original payment can never mine.
  assert.deepEqual(await run({ receipt: async () => ({ status: "success", hash: b, replaced: "replaced" }) }).done, { kind: "nothing" });
  const twice = run({ receipt: async (hash) => ({ status: "reverted", hash }), chainStatus: async () => 1, find: async () => b });
  assert.deepEqual(await twice.done, { kind: "mined", hash: b });
});

test("without a hash, the chain decides, and only after the expiry says nothing was taken", async () => {
  assert.deepEqual(await run({ chainStatus: async () => 1, find: async () => b }, null).done, { kind: "mined", hash: b });
  assert.deepEqual(await run({ chainStatus: async () => 4 }, null).done, { kind: "refunded" });
  const none = run({}, null);
  assert.deepEqual(await none.done, { kind: "nothing" });
  assert.equal(none.time(), 165_000);
});

test("an unreadable chain is never taken for nothing", async () => {
  const stop = new AbortController();
  let calls = 0;
  const r = run({
    signal: stop.signal,
    receipt: async () => { throw new Error("timeout"); },
    chainStatus: async () => { if (++calls === 100) stop.abort(); throw new Error("down"); },
  });
  assert.deepEqual(await r.done, { kind: "aborted" });
  assert.deepEqual(await run({ payment: () => undefined }).done, { kind: "gone" });
});
