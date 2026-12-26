import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  CHAINS,
  disputeNow,
  latestSentence,
  loadQuickPay,
  parseBookingLogs,
  parseQuickPayLogs,
  usdcText,
} from "./flow-core.mjs";

const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

const quick = CHAINS.quickPay;
const booking = CHAINS.booking;
const id = (n) => "0x" + n.toString(16).padStart(64, "0");
const data = (...values) => "0x" + values.map((v) => BigInt(v).toString(16).padStart(64, "0")).join("");
const log = (topics, payload, block, index = 0) => ({
  topics,
  data: payload,
  blockNumber: "0x" + block.toString(16),
  logIndex: "0x" + index.toString(16),
  transactionHash: id(block * 100 + index),
});
const paid = (order, block) => log([quick.topics.payment, id(order), id(7)], data(1, 350, 100000, 2000), block);
const processing = (order, block) => log([quick.topics.processing, id(order)], data(5), block);
const refunded = (order, block) => log([quick.topics.refunded, id(order)], data(100000, 7), block);
const status = (ref, value, block, index = 0) => log([booking.topics.status, id(ref)], data(value), block, index);

test("Quick Pay tells a refund from paid apart from one from processing", () => {
  const fromPaid = parseQuickPayLogs(quick, [paid(1, 10), refunded(1, 11)]);
  assert.equal(fromPaid.transitions.refundFromPaid, true);
  assert.equal(fromPaid.transitions.refundFromProcessing, false);
  assert.equal(fromPaid.statusCounts[4], 1);

  const fromProcessing = parseQuickPayLogs(quick, [refunded(2, 12), processing(2, 11), paid(2, 10)]);
  assert.equal(fromProcessing.transitions.refundFromPaid, false);
  assert.equal(fromProcessing.transitions.refundFromProcessing, true);
  assert.deepEqual(fromProcessing.orders[0].history.map((step) => step.status), [1, 2, 4]);
});

test("Booking logs link the dispute and the ruling to their booking", () => {
  const filed = status(1, 4, 30);
  const request = { ...log([booking.topics.dispute, id(7), id(261)], data(216), 30, 1), transactionHash: filed.transactionHash };
  const parsed = parseBookingLogs(booking, [
    status(1, 1, 10),
    status(1, 2, 20),
    filed,
    request,
    status(1, 5, 40),
    { ...log([booking.topics.ruled, id(1)], data(2, 0, 100000), 40, 1), transactionHash: id(4000) },
  ]);
  const [item] = parsed.bookings;
  assert.equal(parsed.disputes[0].bookingId, id(1));
  assert.equal(item.disputeId, 261);
  assert.equal(item.ruledTxHash, id(4000));
  assert.deepEqual(item.history.map((step) => step.status), [1, 2, 4, 5]);
  assert.deepEqual([item.status, item.sellerPaid, item.payerPaid], [5, 0n, 100000n]);
});

test("an unknown status does not throw", () => {
  const parsed = parseBookingLogs(booking, [status(1, 99, 10)]);
  assert.equal(parsed.bookings[0].status, 99);
});

test("what a dispute means now", () => {
  const court = { period: 3, ruled: false, ruling: 1, tied: false };
  assert.equal(disputeNow({ ...court, period: 0 }), "Waiting for evidence");
  assert.equal(disputeNow({ ...court, period: 1 }), "Jurors are voting");
  assert.equal(disputeNow(court), "Seller would be paid, can be appealed");
  assert.equal(disputeNow({ ...court, ruling: 2, period: 4 }), "Payer would be refunded, not executed yet");
  assert.equal(disputeNow({ ...court, ruling: 0 }), "No jury decision so far, seller would be paid, can be appealed");
  assert.equal(disputeNow({ ...court, tied: true }), "Tied, can be appealed");
  assert.equal(disputeNow({ ...court, ruled: true, ruling: 0 }), "No jury decision, seller was paid");
  assert.equal(disputeNow({ ...court, ruled: true }), "Seller was paid");
  assert.equal(disputeNow(null, { status: 4, ruling: null }), "Status unavailable");
});

test("the latest sentence covers every status", () => {
  const order = (status) => ({ status, thbSatang: 2000n, tokenAmount: 592739n });
  assert.deepEqual([1, 2, 3, 4, 9].map((status) => latestSentence("quickPay", order(status))), [
    "20 baht, paid with 0.59 USDC. Waiting for the payout.",
    "20 baht, paid with 0.59 USDC. Payout has started.",
    "20 baht, paid with 0.59 USDC. Settled.",
    "0.59 USDC went back to the payer.",
    "20 baht, paid with 0.59 USDC. State unknown.",
  ]);

  const item = (status, extra) => ({ status, amount: 100000n, disputeId: null, ruling: null, ...extra });
  const say = (status, extra, court) => latestSentence("booking", item(status, extra), court);
  assert.equal(say(1), "0.10 USDC booking. Waiting for the seller to accept.");
  assert.equal(say(2), "0.10 USDC booking. The seller accepted it.");
  assert.equal(say(3), "0.10 USDC booking. The seller was paid.");
  assert.equal(say(4, { disputeId: 262 }, { period: 0, ruled: false }), "0.10 USDC booking. In dispute 262: waiting for evidence.");
  assert.equal(say(4, { disputeId: 262 }, null), "0.10 USDC booking. In dispute 262.");
  assert.equal(say(5, { disputeId: 260, ruling: 1 }), "0.10 USDC booking. Jurors decided in dispute 260: the seller was paid.");
  assert.equal(say(5, { disputeId: 260, ruling: 0 }), "0.10 USDC booking. No jury decision in dispute 260: the seller was paid.");
  assert.equal(say(5, { disputeId: 260, ruling: 2 }), "0.10 USDC booking. Jurors decided in dispute 260: the payer was refunded.");
  assert.equal(say(6), "0.10 USDC booking. The payer got it back.");
  assert.equal(say(9), "0.10 USDC booking. State unknown.");
});

test("a small amount is never shown as nothing", () => {
  assert.equal(usdcText(1n), "less than 0.01 USDC");
  assert.equal(usdcText(0n), "0.00 USDC");
  assert.equal(usdcText(5000000n), "5.00 USDC");
});

// chainLogs is read on every call, so a test can change the chain between polls.
function stubRpc(world) {
  globalThis.fetch = async (url, options) => {
    const { method, params } = JSON.parse(options.body);
    world.calls.push({ url, method, params });
    if (world.dead.has(url)) throw new Error("unreachable");
    let result = data(0);
    if (method === "eth_blockNumber") result = "0x" + world.head.toString(16);
    if (method === "eth_getLogs") {
      const [from, to] = [Number(params[0].fromBlock), Number(params[0].toBlock)];
      result = world.logs.filter((l) => Number(l.blockNumber) >= from && Number(l.blockNumber) <= to);
    }
    return { ok: true, text: async () => JSON.stringify({ result }) };
  };
}

const start = quick.deployBlock;
const world = (logs) => ({ head: start + 1000, logs, dead: new Set(), calls: [] });

test("polling refetches the overlap, drops reorged logs and adds new ones once", async () => {
  const chain = world([paid(1, start + 1), paid(2, start + 990)]);
  stubRpc(chain);
  const first = await loadQuickPay(quick);
  assert.equal(first.orders.length, 2);

  chain.head += 10;
  // paid(4) was inside the overlap but not served the first time, as from a lagging node.
  chain.logs = [paid(1, start + 1), paid(4, start + 800), paid(3, start + 995), processing(1, start + 1005)];
  chain.calls.length = 0;
  const next = await loadQuickPay(quick, first);
  const ranges = chain.calls.filter((call) => call.method === "eth_getLogs");
  assert.equal(ranges.length, 1);
  assert.equal(Number(ranges[0].params[0].fromBlock), start + 1000 - quick.overlapBlocks);
  assert.deepEqual(next.orders.map((order) => order.orderId), [id(1), id(3), id(4)]);

  const again = await loadQuickPay(quick, next);
  assert.equal(again.orders.filter((order) => order.orderId === id(4)).length, 1);
  assert.equal(again.orders.find((order) => order.orderId === id(4)).history.length, 1);
});

test("Refresh and a five minute old snapshot load everything", async () => {
  const chain = world([paid(1, start + 1)]);
  stubRpc(chain);
  const first = await loadQuickPay(quick);
  const fromBlocks = () => chain.calls.filter((call) => call.method === "eth_getLogs").map((call) => Number(call.params[0].fromBlock));

  chain.calls.length = 0;
  await loadQuickPay(quick, first, { full: true });
  assert.deepEqual(fromBlocks(), [start]);

  chain.calls.length = 0;
  await loadQuickPay(quick, { ...first, fullAt: Date.now() - 5 * 60 * 1000 });
  assert.deepEqual(fromBlocks(), [start]);
});

test("a long history is read in parts the RPC accepts, with no gap and no block twice", async () => {
  const chain = world([paid(1, start), processing(1, start + quick.logRange - 1), paid(2, start + quick.logRange), paid(3, start + 25_000)]);
  chain.head = start + 25_000;
  stubRpc(chain);
  const loaded = await loadQuickPay();
  assert.equal(loaded.orders.length, 3);
  const ranges = chain.calls.filter((call) => call.method === "eth_getLogs").map(({ params }) => [Number(params[0].fromBlock), Number(params[0].toBlock)]);
  assert.equal(ranges[0][0], start);
  assert.equal(ranges.at(-1)[1], chain.head);
  for (const [i, [from, to]] of ranges.entries()) {
    assert.ok(to - from < 10_000);
    if (i) assert.equal(from, ranges[i - 1][1] + 1);
  }
});

test("an inconsistent overlap triggers a full load", async () => {
  const chain = world([paid(1, start + 1)]);
  stubRpc(chain);
  const first = await loadQuickPay(quick);
  chain.logs = [paid(2, start + 2), processing(2, start + 1000)];
  const next = await loadQuickPay(quick, { ...first, logs: [] });
  assert.equal(next.orders[0].history[0].status, 1);
});

test("a failing RPC falls back to the backup for the whole load", async () => {
  const chain = world([paid(1, start + 1)]);
  chain.dead.add(quick.rpcs[0]);
  stubRpc(chain);
  const snapshot = await loadQuickPay(quick);
  assert.equal(snapshot.rpcUrl, quick.rpcs[1]);
  assert.equal(snapshot.backup, true);
  assert.equal(snapshot.orders.length, 1);

  chain.dead.add(quick.rpcs[1]);
  await assert.rejects(loadQuickPay(quick, snapshot), /unreachable/);
});
