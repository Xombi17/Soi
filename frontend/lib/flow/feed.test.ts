import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeFunctionResult, parseAbi } from "viem";
import { BOOKING_ABI } from "../live/booking/abi.ts";
import type { RawLog } from "./events.ts";
import { FEEDS, openFeed, type SocketLike } from "./feed.ts";
import { bookingLog, id, OTHER, payLog, PAYER } from "./fixtures.test.ts";
import type { Feed, FlowId } from "./types.ts";

const COURT = parseAbi([
  "function disputes(uint256) view returns (uint96 courtID, address arbitrated, uint8 period, bool ruled, uint256 lastPeriodChange)",
  "function currentRuling(uint256) view returns (uint256 ruling, bool tied, bool overridden)",
]);

const flushPromises = async () => {
  for (let i = 0; i < 80; i++) await new Promise((done) => setImmediate(done));
};

function world(flow: FlowId = "pay") {
  const chain = FEEDS[flow];
  const start = Number(chain.deployBlock);
  const w = {
    start, head: start + 100, logs: [] as RawLog[], httpDead: false, socketDead: false, period: 0,
    ranges: [] as [number, number][], methods: [] as string[], sockets: [] as FakeSocket[], feed: undefined as unknown as Feed,
    published: 0, hidden: false, balance: 100_000n, balanceDead: false, balanceReads: 0, busiest: 0, changed: () => {},
  };
  let now = 0;
  let timerId = 0;
  const flying = new Map<string, number>();
  const timers = new Map<number, { at: number; run: () => void }>();

  class FakeSocket implements SocketLike {
    onopen: SocketLike["onopen"] = null;
    onmessage: SocketLike["onmessage"] = null;
    onerror: SocketLike["onerror"] = null;
    onclose: SocketLike["onclose"] = null;
    closed = false;
    constructor() {
      w.sockets.push(this);
      queueMicrotask(() => (w.socketDead ? this.onerror?.({}) : this.onopen?.({})));
    }
    send(data: string) {
      const { id: request } = JSON.parse(data);
      queueMicrotask(() => this.say({ id: request, result: `0xsub${request}` }));
    }
    close() { this.closed = true; }
    say(message: unknown) { this.onmessage?.({ data: JSON.stringify(message) }); }
    push(result: unknown) { this.say({ method: "eth_subscription", params: { result } }); }
  }

  const answer = (method: string, params: any[]) => {
    w.methods.push(method);
    if (method === "eth_blockNumber") return `0x${w.head.toString(16)}`;
    if (method === "eth_getBlockByNumber") return { timestamp: "0x6f" };
    if (method === "eth_getLogs") {
      const [from, to] = [Number(params[0].fromBlock), Number(params[0].toBlock)];
      w.ranges.push([from, to]);
      return w.logs.filter((l) => Number(l.blockNumber) >= from && Number(l.blockNumber) <= to);
    }
    const data = params[0].data as string;
    // balanceOf(address)
    if (data.startsWith("0x70a08231")) {
      w.balanceReads++;
      return w.balanceDead ? null : `0x${w.balance.toString(16).padStart(64, "0")}`;
    }
    if (params[0].to.toLowerCase() === "0xe8442307d36e9bf6ab27f1a009f95ce8e11c3479") {
      return data.startsWith("0x564a565d")
        ? encodeFunctionResult({ abi: COURT, functionName: "disputes", result: [8n, OTHER, w.period, false, 1n] })
        : encodeFunctionResult({ abi: COURT, functionName: "currentRuling", result: [1n, false, false] });
    }
    return encodeFunctionResult({ abi: BOOKING_ABI, functionName: "bookings", result: [PAYER, OTHER, 1_000_000n, 1n, 1n, 1n, id(1), 9n, 0n, 4] });
  };

  const close = () =>
    openFeed(flow, (feed) => { w.feed = feed; w.published++; }, {
      fetch: async (_url, init) => {
        if (w.httpDead) throw new Error("unreachable");
        const { method, params } = JSON.parse(String(init.body));
        const running = (flying.get(_url) ?? 0) + 1;
        flying.set(_url, running);
        w.busiest = Math.max(w.busiest, running);
        await new Promise((done) => setImmediate(done));
        flying.set(_url, flying.get(_url)! - 1);
        return { ok: true, status: 200, json: async () => ({ result: answer(method, params) }) };
      },
      socket: () => new FakeSocket(),
      setTimeout: (run, ms) => { timers.set(++timerId, { at: now + ms, run }); return timerId; },
      clearTimeout: (timer) => timers.delete(timer as number),
      now: () => now,
      visibility: { hidden: () => w.hidden, subscribe: (changed) => ((w.changed = changed), () => {}) },
    });

  /** Runs the fake clock, one due timer at a time. */
  async function pass(ms: number) {
    const end = now + ms;
    for (;;) {
      await flushPromises();
      const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]);
      now = next[1].at;
      next[1].run();
    }
    now = end;
    await flushPromises();
  }
  const socket = () => w.sockets.at(-1)!;
  const newHead = async (number: number) => { socket().push({ number: `0x${number.toString(16)}` }); await pass(200); };
  return Object.assign(w, { close, pass, socket, newHead, timers });
}

const steps = (feed: Feed, n = 0) => feed.stories[n]?.steps.map((s) => s.id).join(" ");

test("history, then a socket log is fresh once; the HTTP copy counts once and a removed log goes", async () => {
  const w = world();
  w.logs = [payLog.paid(1, w.start + 5)];
  const close = w.close();
  await w.pass(200);
  await w.newHead(w.start + 101);
  assert.equal(w.feed.state, "live");
  assert.equal(steps(w.feed), "quote paid");
  assert.equal(w.feed.stories[0].steps[1].at, 111);
  assert.equal(w.feed.fresh, undefined);

  const processing = payLog.processing(1, w.start + 101);
  w.socket().push(processing);
  await w.pass(200);
  assert.deepEqual(w.feed.fresh, { key: id(1), step: 2 });
  assert.equal(w.feed.blocks.find((b) => b.number === BigInt(w.start + 101))?.ours, true);
  const seen = w.feed.fresh;

  w.logs.push(processing);
  w.head += 30;
  await w.pass(10_000);
  await w.newHead(w.start + 140);
  await w.pass(25_000);
  w.socket().push({ number: "0x1" });
  await w.pass(26_000);
  assert.equal(steps(w.feed), "quote paid processing");
  assert.equal(w.feed.fresh, seen);

  w.logs.pop();
  w.socket().push({ ...processing, removed: true });
  await w.pass(200);
  assert.equal(steps(w.feed), "quote paid");
  close();
});

test("a long history is read in parts within the limit, with no gap", async () => {
  for (const flow of ["pay", "book"] as const) {
    const w = world(flow);
    const limit = Number(FEEDS[flow].range);
    w.head = w.start + limit * 5 + 123;
    const close = w.close();
    await w.pass(200);
    const full = w.ranges.slice(0, 6).sort((a, b) => a[0] - b[0]);
    assert.equal(full[0][0], w.start);
    assert.equal(full.at(-1)![1], w.head);
    for (const [from, to] of w.ranges) assert.ok(to - from < limit);
    full.forEach(([from], i) => i && assert.equal(from, full[i - 1][1] + 1));
    close();
  }
});

test("socket down means polling, then live again, and nothing is missed", async () => {
  const w = world();
  const close = w.close();
  await w.pass(200);
  await w.newHead(w.start + 101);
  w.socketDead = true;
  w.socket().onclose?.({});
  await w.pass(200);
  assert.equal(w.feed.state, "polling");

  w.logs = [payLog.paid(1, w.start + 150)];
  w.head = w.start + 200;
  await w.pass(5_500);
  assert.equal(w.feed.state, "polling");
  assert.equal(steps(w.feed), "quote paid");
  assert.deepEqual(w.feed.fresh, { key: id(1), step: 1 });

  w.socketDead = false;
  await w.pass(31_000);
  await w.newHead(w.start + 300);
  assert.equal(w.feed.state, "live");
  assert.ok(w.feed.blocks.length <= 60);
  close();
});

test("never reachable is down; reachable once and then not is stale", async () => {
  const w = world();
  w.socketDead = w.httpDead = true;
  const close = w.close();
  await w.pass(200);
  assert.equal(w.feed.state, "down");
  w.httpDead = false;
  w.logs = [payLog.paid(1, w.start + 1)];
  await w.pass(6_000);
  assert.equal(w.feed.state, "polling");
  w.httpDead = true;
  await w.pass(6_000);
  assert.equal(w.feed.state, "stale");
  assert.equal(steps(w.feed), "quote paid");
  close();
});

test("a dispute follows the court", async () => {
  const w = world("book");
  w.logs = [bookingLog.status(1, 1, w.start + 1), bookingLog.status(1, 2, w.start + 2), bookingLog.status(1, 4, w.start + 3), bookingLog.request(9, w.start + 3)];
  const close = w.close();
  await w.pass(200);
  assert.equal(steps(w.feed), "offered accepted disputed");
  assert.ok(w.feed.wires.some((x) => x.name === "currentRuling(9)") || w.feed.wires.some((x) => x.name === "eth_getBlockByNumber"));
  w.period = 2;
  await w.pass(20_200);
  assert.equal(steps(w.feed), "offered accepted disputed voting");
  assert.deepEqual(w.feed.fresh, { key: id(1), step: 3 });
  close();
});

test("hidden pauses, visible resumes, closing stops all work", async () => {
  const w = world();
  const close = w.close();
  await w.pass(200);
  w.hidden = true;
  w.changed();
  await w.pass(31_000);
  assert.equal(w.socket().closed, true);
  const asked = w.methods.length;
  await w.pass(200_000);
  assert.equal(w.methods.length, asked);
  w.hidden = false;
  w.changed();
  await w.pass(200);
  assert.ok(w.methods.length > asked);
  close();
  const after = [w.methods.length, w.published, w.sockets.length];
  assert.equal(w.timers.size, 0);
  await w.pass(200_000);
  assert.deepEqual([w.methods.length, w.published, w.sockets.length], after);
});

test("the strip starts full, and the head, the balance and the wires say when", async () => {
  const w = world();
  w.logs = [payLog.paid(1, w.start + 90)];
  const close = w.close();
  await w.pass(400);
  assert.deepEqual([w.feed.blocks.length, w.feed.blocks[0].number, w.feed.head], [60, BigInt(w.head - 59), BigInt(w.head)]);
  assert.deepEqual(w.feed.blocks.filter((b) => b.ours).map((b) => b.number), [BigInt(w.start + 90)]);
  const first = w.feed.headAt!;
  assert.equal(w.feed.inContract, 100_000n);
  await w.newHead(w.start + 101);
  assert.ok(w.feed.headAt! > first);
  assert.equal(w.feed.blocks.length, 60);

  const reads = w.balanceReads;
  w.balance = 700_000n;
  w.socket().push(payLog.paid(2, w.start + 101));
  await w.pass(200);
  assert.equal(w.balanceReads, reads + 1);
  assert.equal(w.feed.inContract, 700_000n);
  const wire = w.feed.wires.find((x) => x.name === "balanceOf(contract)")!;
  assert.deepEqual([wire.detail, wire.ok], ["0.70 USDC", true]);
  assert.ok(wire.at > 0 && w.feed.wires.length <= 6);

  w.balanceDead = true;
  await w.pass(15_000);
  assert.equal(w.feed.inContract, 700_000n);
  assert.ok(w.feed.wires.some((x) => x.name === "balanceOf(contract)" && !x.ok));
  close();
});

test("a host never has more than four requests at once", async () => {
  const w = world();
  w.head = w.start + Number(FEEDS.pay.range) * 20;
  w.logs = Array.from({ length: 9 }, (_, i) => payLog.paid(i + 1, w.start + i * 10));
  const close = w.close();
  await w.pass(2_000);
  assert.equal(w.busiest, 4);
  assert.equal(w.feed.stories.length, 9);
  assert.equal(w.feed.stories.filter((s) => s.steps[1].at !== undefined).length, 6);
  close();
});
