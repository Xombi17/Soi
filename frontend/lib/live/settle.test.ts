import test from "node:test";
import assert from "node:assert/strict";
import type { Receipt, SettleResponse } from "@ethcm/api";
import { ApiFailure } from "./api.ts";
import { refundState, settleUntilDone, slowAt, type SettleOptions } from "./settle.ts";

const hash = `0x${"1".repeat(64)}` as const;
const receipt: Receipt = { ref: "DEMO-0001", thb: "20.00", usdc: "0.592739", rate: "33.87", txHash: hash, transRefHash: hash };

/** Answers in order, repeating the last; the clock moves only while sleeping. */
function run(answers: (SettleResponse | Error)[], over: Partial<SettleOptions> = {}) {
  let time = 0;
  let calls = 0;
  const sleeps: number[] = [];
  const statuses: string[] = [];
  const outcome = settleUntilDone({
    orderId: hash, txHash: hash,
    settle: async () => {
      const answer = answers[Math.min(calls++, answers.length - 1)];
      if (answer instanceof Error) throw answer;
      return answer;
    },
    sleep: async (ms) => { sleeps.push(ms); time += ms; },
    now: () => time,
    onStatus: (s) => statuses.push(s),
    ...over,
  });
  return { outcome, sleeps, statuses, calls: () => calls };
}

test("asks again until the receipt is there", async () => {
  const r = run([
    { status: "paid" },
    new ApiFailure("BUSY", ""),
    new ApiFailure("OFFLINE", ""),
    new ApiFailure("TX_NOT_FOUND", ""),
    new ApiFailure("CHAIN_ERROR", ""),
    { status: "processing" },
    { status: "settled" },
    { status: "settled", receipt },
  ]);
  assert.deepEqual(await r.outcome, { status: "settled", receipt });
  assert.deepEqual(r.sleeps, [5000, 15000, 5000, 5000, 5000, 5000, 5000]);
  assert.deepEqual(r.statuses, ["paid", "processing", "settled", "settled"]);
});

test("ends as refunded, expired or stuck", async () => {
  assert.equal((await run([{ status: "refunded" }]).outcome).status, "refunded");
  assert.equal((await run([new ApiFailure("QUOTE_EXPIRED", "")]).outcome).status, "expired");
  assert.equal((await run([new ApiFailure("BAD_QR", "")]).outcome).status, "stuck");
  assert.equal((await run([new TypeError("boom")]).outcome).status, "stuck");
  const slow = run([{ status: "processing" }]);
  assert.equal((await slow.outcome).status, "stuck");
  assert.equal(slow.sleeps.reduce((a, b) => a + b), 240_000);
});

test("an abort ends a wait or a request early", async () => {
  const inSleep = new AbortController();
  const a = run([{ status: "paid" }], {
    signal: inSleep.signal,
    sleep: () => { inSleep.abort(); return new Promise<void>(() => {}); },
  });
  assert.equal((await a.outcome).status, "aborted");

  const inRequest = new AbortController();
  const b = run([], { signal: inRequest.signal, settle: () => new Promise<SettleResponse>(() => {}) });
  inRequest.abort();
  assert.equal((await b.outcome).status, "aborted");

  const before = run([{ status: "paid" }], { signal: AbortSignal.abort() });
  assert.equal((await before.outcome).status, "aborted");
  assert.equal(before.calls(), 0);
});

test("the payer's refund follows spec 3.1", () => {
  const order = { status: 1, refundableAt: 100n, processingAt: 200n };
  assert.deepEqual(refundState(order, 99_999, 600n), { kind: "wait", at: 100_000 });
  assert.deepEqual(refundState(order, 100_000, 600n), { kind: "ready" });
  const processing = { ...order, status: 2 };
  assert.deepEqual(refundState(processing, 800_000, 600n), { kind: "wait", at: 801_000 });
  assert.deepEqual(refundState(processing, 801_000, 600n), { kind: "ready" });
  for (const status of [0, 3, 4]) assert.deepEqual(refundState({ ...order, status }, 1e12, 600n), { kind: "never" });
});

test("settling is slow 75 seconds after the payment was mined", () => {
  assert.equal(slowAt(500_000), 575_000);
  // After a reload the block is older than the sighting.
  assert.equal(slowAt(500_000, 400_000), 475_000);
  // A device clock behind the chain must not push it further out.
  assert.equal(slowAt(500_000, 900_000), 575_000);
});
