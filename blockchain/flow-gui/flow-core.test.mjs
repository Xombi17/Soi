import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  CHAINS,
  disputeStory,
  loadQuickPay,
  parseBookingLogs,
  parseQuickPayLogs,
  rulingWords,
} from "./flow-core.mjs";
import { LAYOUTS, nameAt, tagWidth } from "./map.mjs";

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
  blockHash: id(block),
  blockTimestamp: "0x" + (1000 + block).toString(16),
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
  assert.equal(fromProcessing.orders[0].history[0].timestamp, 1010);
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

test("ruling wording", () => {
  assert.match(rulingWords(0), /no decision by the jurors/);
  assert.equal(rulingWords(1), "pay the seller");
  assert.equal(rulingWords(2), "refund the payer");
  assert.match(rulingWords(3), /split/);
  assert.match(rulingWords(9), /unrecognised/);

  const court = { period: 3, ruled: false, ruling: 1, tied: false };
  assert.match(disputeStory(court, null), /Current ruling, not final: pay the seller\./);
  assert.match(disputeStory({ ...court, tied: true }, null), /not final: tied/);
  assert.doesNotMatch(disputeStory({ ...court, period: 2 }, null), /pay the seller/);
  assert.equal(disputeStory(null, null), "Court status unavailable.");
  assert.match(
    disputeStory({ period: 4, ruled: true, ruling: 0 }, { status: 5, ruling: 0, sellerPaid: 100000n, payerPaid: 0n }),
    /^Final ruling 0, no decision by the jurors: the seller is paid\. Seller received 0\.10 USDC, payer 0\.00 USDC\.$/,
  );
  assert.match(
    disputeStory({ ...court, ruling: 0 }, null),
    /Current ruling 0, not final: no decision by the jurors, which pays the seller\.$/,
  );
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
  assert.equal(next.events.length, 4);

  const again = await loadQuickPay(quick, next);
  assert.equal(again.events.filter((event) => event.orderId === id(4)).length, 1);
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

test("the record id tag touches no line, label, ring or station name", () => {
  const width = tagWidth("0x2f269a");
  const box = (x, y, w, h) => ({ x0: x, y0: y, x1: x + w, y1: y + h });
  const gap = (a, b) => Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);
  for (const [flow, shapes] of Object.entries(LAYOUTS)) {
    for (const [shape, layout] of Object.entries(shapes)) {
      // Six rendered pixels on a 320px phone, where a unit is about 0.9px.
      const clear = shape === "tall" ? 7 : 3;
      const others = [];
      for (const line of layout.edges) {
        for (let i = 1; i < line.points.length; i++) {
          const [[ax, ay], [bx, by]] = [line.points[i - 1], line.points[i]];
          others.push(box(Math.min(ax, bx) - 5, Math.min(ay, by) - 5, Math.abs(ax - bx) + 10, Math.abs(ay - by) + 10));
        }
        const length = line.label.length * 9.6 + 10;
        const [w, h] = line.rotate ? [24, length] : [length, 24];
        others.push(box(line.at[0] - w / 2, line.at[1] - h / 2, w, h));
      }
      for (const station of Object.values(layout.stations)) {
        others.push(box(station.x - 35, station.y - 35, 70, 70));
        const [nx, ny, tx, ty, anchor] = nameAt(station);
        for (const [x, y, w, up, down] of [[nx, ny, station.name.length * 13, 18, 6], [tx, ty, station.note.length * 8.2, 13, 4]]) {
          others.push(box(anchor === "middle" ? x - w / 2 : x, y - up, w, up + down));
        }
      }
      for (const [name, station] of Object.entries(layout.stations)) {
        if (station.hollow) continue;
        const tag = box(station.x + station.tag[0] - width / 2 - 1, station.y + station.tag[1] - 13, width + 2, 26);
        assert.ok(tag.x0 >= 0 && tag.y0 >= 0 && tag.x1 <= layout.size[0] && tag.y1 <= layout.size[1], `${flow} ${shape} ${name} leaves the map`);
        for (const other of others) assert.ok(gap(tag, other) >= clear, `${flow} ${shape} ${name} is ${gap(tag, other).toFixed(1)} from ${JSON.stringify(other)}`);
      }
    }
  }
});

test("an inconsistent overlap triggers a full load", async () => {
  const chain = world([paid(1, start + 1)]);
  stubRpc(chain);
  const first = await loadQuickPay(quick);
  chain.logs = [paid(2, start + 2), processing(2, start + 1000)];
  const next = await loadQuickPay(quick, { ...first, logs: [] });
  assert.equal(next.orders[0].payer !== null, true);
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
