import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import type { Hex } from "@ethcm/api";
import { USDC_ABI } from "../live/abi.ts";
import { CHAIN_ID, DEPLOY_BLOCK, TREASURY_ADDRESS, USDC_ADDRESS } from "../live/chain.ts";
import { BOOKING_ABI } from "../live/booking/abi.ts";
import { BOOKING_ADDRESS, BOOKING_CHAIN_ID, BOOKING_DEPLOY_BLOCK, BOOKING_USDC_ADDRESS, COURT_ADDRESS } from "../live/booking/chain.ts";
import { BOOKING, parseBookings, parseOrders, type BookingRecord, type RawLog } from "./events.ts";
import { storyOfBooking, storyOfOrder, usdcText, type Court } from "./story.ts";
import type { Feed, FeedState, FlowId, Story, Wire } from "./types.ts";

export const FEEDS = {
  pay: {
    chainId: CHAIN_ID, address: TREASURY_ADDRESS, usdc: USDC_ADDRESS, deployBlock: DEPLOY_BLOCK,
    ws: "wss://optimism-sepolia-rpc.publicnode.com",
    http: ["https://sepolia.optimism.io", "https://optimism-sepolia-rpc.publicnode.com"],
    // sepolia.optimism.io refuses more than 10,000 blocks in one log query.
    range: 9_000n,
    // About ten minutes of blocks.
    overlap: 300n,
  },
  book: {
    chainId: BOOKING_CHAIN_ID, address: BOOKING_ADDRESS, usdc: BOOKING_USDC_ADDRESS, deployBlock: BOOKING_DEPLOY_BLOCK,
    ws: "wss://arbitrum-sepolia-rpc.publicnode.com",
    http: ["https://sepolia-rollup.arbitrum.io/rpc", "https://arbitrum-sepolia-rpc.publicnode.com"],
    // publicnode refuses more than 50,000.
    range: 45_000n,
    overlap: 2_400n,
  },
} as const;

const KLEROS_ABI = parseAbi([
  "function disputes(uint256) view returns (uint96 courtID, address arbitrated, uint8 period, bool ruled, uint256 lastPeriodChange)",
  "function currentRuling(uint256) view returns (uint256 ruling, bool tied, bool overridden)",
]);

const BACKOFF = [1_000, 2_000, 5_000, 10_000, 30_000];
const POLL_MS = 5_000;
const REREAD_MS = 60_000;
const COURT_MS = 20_000;
const BALANCE_MS = 15_000;
const SILENT_MS = 30_000;
const HIDDEN_MS = 30_000;
const PUBLISH_MS = 125;
const TIMEOUT_MS = 10_000;
const MAX_BLOCKS = 60;
const MAX_WIRES = 6;
const TIMED_STORIES = 6;
const PARALLEL = 4;
const COOL_MS = 300_000;

export type SocketLike = {
  send(data: string): void;
  close(): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: unknown) => void) | null;
};

export type FeedDeps = {
  fetch?: (url: string, init: RequestInit) => Promise<Pick<Response, "ok" | "status" | "json">>;
  socket?: (url: string) => SocketLike;
  setTimeout?: (run: () => void, ms: number) => unknown;
  clearTimeout?: (timer: unknown) => void;
  now?: () => number;
  visibility?: { hidden(): boolean; subscribe(changed: () => void): () => void };
};

const DEFAULTS: Required<FeedDeps> = {
  fetch: (url, init) => fetch(url, init),
  socket: (url) => new WebSocket(url) as unknown as SocketLike,
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
  visibility: {
    hidden: () => typeof document !== "undefined" && document.hidden,
    subscribe(changed) {
      if (typeof document === "undefined") return () => {};
      document.addEventListener("visibilitychange", changed);
      return () => document.removeEventListener("visibilitychange", changed);
    },
  },
};

const hex = (value: bigint) => `0x${value.toString(16)}`;
const hostOf = (url: string) => new URL(url).host;
const max = (a: bigint, b: bigint) => (a > b ? a : b);
const short = (id: string) => `${id.slice(0, 6)}…`;

export function openFeed(flow: FlowId, onChange: (feed: Feed) => void, deps: FeedDeps = {}): () => void {
  const io = { ...DEFAULTS, ...deps };
  const chain = FEEDS[flow];

  const logs = new Map<string, RawLog>();
  const amounts = new Map<Hex, { amount: bigint; disputeId: bigint }>();
  const courts = new Map<Hex, Court>();
  const times = new Map<bigint, number>();
  const busy = new Set<string>();
  // A host that just failed, a rate limit mostly, is asked last for a while.
  const failedAt = new Map<string, number>();
  // Transactions and court steps that arrived while the page was open and are not yet shown.
  const newTx = new Set<Hex>();
  const newSteps = new Set<string>();

  let stories: Story[] = [];
  let wires: Wire[] = [];
  let heads: bigint[] = [];
  let headAt: number | undefined;
  let inContract: bigint | undefined;
  let balancing = false;
  let balanceAgain = false;
  let ours = new Set<bigint>();
  let fresh: Feed["fresh"];
  let lastOk: number | undefined;
  let lastRead: bigint | undefined;
  let loaded = false;
  let dirty = false;
  let httpOk: boolean | undefined;
  let worked = false;
  let wireId = 0;

  let closed = false;
  let paused = false;
  // Bumped on pause and close, so that nothing started before does any more work.
  let generation = 0;
  let socket: SocketLike | undefined;
  let delivering = false;
  let socketFailed = false;
  let attempts = 0;
  let syncing = false;
  let again = false;
  let lastFlush = -Infinity;
  const timers: Partial<Record<"sync" | "court" | "reconnect" | "silent" | "publish" | "hidden" | "balance", unknown>> = {};
  const requests = new Set<AbortController>();
  // A burst is what gets a public host to answer 429, so each takes only a few requests at once.
  const inFlight = new Map<string, number>();
  const queued = new Map<string, (() => void)[]>();

  async function takeSlot(url: string) {
    const running = inFlight.get(url) ?? 0;
    if (running < PARALLEL) inFlight.set(url, running + 1);
    else await new Promise<void>((go) => queued.set(url, [...(queued.get(url) ?? []), go]));
  }
  /** Hands the slot straight to the next in line. */
  function freeSlot(url: string) {
    const next = queued.get(url)?.shift();
    if (next) next();
    else inFlight.set(url, inFlight.get(url)! - 1);
  }

  async function pooled<T>(items: readonly T[], run: (item: T) => Promise<void>) {
    const g = generation;
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, async () => {
      while (next < items.length && g === generation) await run(items[next++]);
    }));
  }

  function after(name: keyof typeof timers, ms: number, run: () => void) {
    cancel(name);
    timers[name] = io.setTimeout(() => {
      delete timers[name];
      run();
    }, ms);
  }
  function cancel(name: keyof typeof timers) {
    if (timers[name] !== undefined) io.clearTimeout(timers[name]);
    delete timers[name];
  }

  const state = (): FeedState => {
    if (delivering) return "live";
    if (httpOk === false) return worked ? "stale" : "down";
    return httpOk && socketFailed ? "polling" : "connecting";
  };

  function rebuild() {
    dirty = false;
    const all = [...logs.values()];
    ours = new Set(all.map((log) => BigInt(log.blockNumber)));
    if (!loaded) return;
    stories =
      flow === "pay"
        ? parseOrders(all).map((record) => storyOfOrder(record, times))
        : parseBookings(all).flatMap((record) => {
            const known = amounts.get(record.bookingId);
            return known ? [storyOfBooking({ ...record, amount: known.amount }, courts.get(record.bookingId), times)] : [];
          });
    let found: Feed["fresh"];
    for (const story of stories) {
      story.steps.forEach((step, index) => {
        const court = `${story.key}:${step.id}`;
        if (!(step.tx && newTx.has(step.tx)) && !newSteps.has(court)) return;
        newSteps.delete(court);
        if (!found) found = { key: story.key, step: index };
      });
      for (const step of story.steps) if (step.tx) newTx.delete(step.tx);
    }
    if (found) fresh = found;
  }

  function flush() {
    if (closed) return;
    lastFlush = io.now();
    if (dirty) rebuild();
    onChange({
      state: state(),
      head: heads.at(-1),
      headAt, inContract,
      blocks: heads.map((number) => ({ number, ours: ours.has(number) })),
      stories, wires, fresh, lastOk,
    });
  }
  function publish() {
    if (closed || timers.publish !== undefined) return;
    after("publish", Math.max(0, lastFlush + PUBLISH_MS - io.now()), flush);
  }

  function wire(name: string, url: string, started: number, ok: boolean, detail?: string) {
    wires = [...wires, { id: ++wireId, name, host: hostOf(url), ms: Math.round(io.now() - started), detail, ok, at: io.now() }].slice(-MAX_WIRES);
    publish();
  }

  function addHead(number: bigint) {
    const last = heads.at(-1);
    if (last !== undefined && number <= last) return;
    // The strip starts full: the blocks before the first one seen are just as real.
    heads = last === undefined
      ? Array.from({ length: MAX_BLOCKS }, (_, i) => number - BigInt(MAX_BLOCKS - 1 - i))
      : [...heads, number].slice(-MAX_BLOCKS);
    headAt = io.now();
  }

  /** Whether an event appeared or disappeared. */
  function merge(incoming: readonly RawLog[]) {
    let changed = false;
    for (const log of incoming) {
      const key = `${log.transactionHash}-${Number(log.logIndex)}`;
      const known = logs.get(key);
      if (log.removed) {
        if (!known) continue;
        logs.delete(key);
        newTx.delete(log.transactionHash);
        changed = true;
      } else {
        if (known && known.blockNumber === log.blockNumber) continue;
        logs.set(key, log);
        if (loaded && !known) newTx.add(log.transactionHash);
        changed ||= !known;
      }
      dirty = true;
    }
    return changed;
  }

  async function rpc<T>(url: string, method: string, params: unknown[], name = method, detail?: (result: T) => string): Promise<T> {
    const g = generation;
    await takeSlot(url);
    if (g !== generation) {
      freeSlot(url);
      throw new Error("closed");
    }
    const controller = new AbortController();
    const timer = io.setTimeout(() => controller.abort(), TIMEOUT_MS);
    requests.add(controller);
    const started = io.now();
    try {
      const response = await io.fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { result?: T; error?: unknown };
      if (body.error || body.result === undefined || body.result === null) throw new Error("refused");
      if (g !== generation) throw new Error("closed");
      lastOk = io.now();
      wire(name, url, started, true, detail?.(body.result));
      return body.result;
    } catch (error) {
      if (g === generation) wire(name, url, started, false, controller.signal.aborted ? "no answer" : error instanceof Error ? error.message : "failed");
      throw error;
    } finally {
      io.clearTimeout(timer);
      requests.delete(controller);
      freeSlot(url);
    }
  }

  /** The whole job is retried on the next host, so one snapshot comes from one host. */
  async function onHost<T>(job: (url: string) => Promise<T>): Promise<T> {
    const g = generation;
    let failure: unknown;
    const cooling = (url: string) => Number(io.now() - (failedAt.get(url) ?? -Infinity) < COOL_MS);
    for (const url of [...chain.http].sort((a, b) => cooling(a) - cooling(b))) {
      if (g !== generation) break;
      try {
        return await job(url);
      } catch (error) {
        failure = error;
        if (g === generation) failedAt.set(url, io.now());
      }
    }
    throw failure ?? new Error("closed");
  }

  async function readLogs() {
    const g = generation;
    const read = await onHost(async (url) => {
      const head = BigInt(await rpc<Hex>(url, "eth_blockNumber", []));
      if (!delivering) addHead(head);
      let from = chain.deployBlock;
      if (lastRead !== undefined) from = max(from, (lastRead < head ? lastRead : head) - chain.overlap);
      const ranges: [bigint, bigint][] = [];
      for (let first = from; first <= head; first += chain.range) {
        const last = first + chain.range - 1n;
        ranges.push([first, last < head ? last : head]);
      }
      const found: RawLog[] = [];
      let failed = false;
      await pooled(ranges, async ([first, last]) => {
        if (failed) return;
        const get = () => rpc<RawLog[]>(url, "eth_getLogs", [{ address: chain.address, fromBlock: hex(first), toBlock: hex(last) }],
          "eth_getLogs", (result) => `${result.length} events`);
        try {
          // A long history is many requests: one hiccup must not restart all of them.
          found.push(...(await get().catch((error: Error) => {
            if (g !== generation || error.message === "HTTP 429") throw error;
            return get();
          })));
        } catch (error) {
          failed = true;
          throw error;
        }
      });
      return { head, found };
    });
    if (g !== generation) return;
    // At the start the balance is read anyway.
    if (merge(read.found) && loaded) void readBalance();
    lastRead = lastRead === undefined ? read.head : max(lastRead, read.head);
  }

  async function readOnce(key: string, job: () => Promise<void>) {
    if (busy.has(key)) return;
    busy.add(key);
    try {
      await job();
    } catch {
      // Already on the wire strip; the next pass asks again.
    } finally {
      busy.delete(key);
    }
  }

  const call = (to: Hex, data: Hex, name: string, detail?: (result: Hex) => string) =>
    onHost((url) => rpc<Hex>(url, "eth_call", [{ to, data }, "latest"], name, detail));

  async function readBalance(): Promise<void> {
    // An event during a read may not be in its answer.
    if (balancing) {
      balanceAgain = true;
      return;
    }
    balancing = true;
    const g = generation;
    try {
      const data = encodeFunctionData({ abi: USDC_ABI, functionName: "balanceOf", args: [chain.address] });
      const result = await call(chain.usdc, data, "balanceOf(contract)", (r) => usdcText(BigInt(r)));
      if (g === generation) inContract = BigInt(result);
      publish();
    } catch {
      // The last value stays.
    } finally {
      if (g === generation) {
        balancing = false;
        if (balanceAgain) {
          balanceAgain = false;
          void readBalance();
        }
      }
    }
  }
  function balanceLoop() {
    after("balance", BALANCE_MS, () => {
      void readBalance();
      balanceLoop();
    });
  }

  const readAmounts = (records: BookingRecord[]) =>
    pooled(records.filter((r) => !amounts.has(r.bookingId)), ({ bookingId }) =>
      readOnce(bookingId, async () => {
        const data = await call(BOOKING_ADDRESS, encodeFunctionData({ abi: BOOKING_ABI, functionName: "bookings", args: [bookingId] }), `bookings(${short(bookingId)})`);
        const result = decodeFunctionResult({ abi: BOOKING_ABI, functionName: "bookings", data });
        // Status None: this host has not seen the offer yet.
        if (result[9] === 0) return;
        amounts.set(bookingId, { amount: result[2], disputeId: result[7] });
        dirty = true;
      }));

  const readCourts = (records: BookingRecord[]) =>
    pooled(records.filter((r) => r.history.at(-1)!.status === BOOKING.Disputed), (record) =>
      readOnce(`court ${record.bookingId}`, async () => {
        const id = record.disputeId ?? amounts.get(record.bookingId)?.disputeId;
        if (id === undefined) return;
        const args = [id] as const;
        const [dispute, ruling] = await Promise.all([
          call(COURT_ADDRESS, encodeFunctionData({ abi: KLEROS_ABI, functionName: "disputes", args }), `disputes(${id})`),
          call(COURT_ADDRESS, encodeFunctionData({ abi: KLEROS_ABI, functionName: "currentRuling", args }), `currentRuling(${id})`),
        ]);
        const [, , period, ruled] = decodeFunctionResult({ abi: KLEROS_ABI, functionName: "disputes", data: dispute });
        const [current, tied] = decodeFunctionResult({ abi: KLEROS_ABI, functionName: "currentRuling", data: ruling });
        const before = courts.get(record.bookingId);
        if (before) {
          if (before.period < 1 && period >= 1) newSteps.add(`${record.bookingId}:voting`);
          if (before.period < 3 && period >= 3) newSteps.add(`${record.bookingId}:appeal`);
        }
        courts.set(record.bookingId, { period, ruled, ruling: Number(current), tied });
        dirty = true;
      }));

  async function readTimes() {
    const wanted = new Set<bigint>();
    const blockOf = new Map([...logs.values()].map((log) => [log.transactionHash, BigInt(log.blockNumber)]));
    for (const story of stories.slice(0, TIMED_STORIES))
      for (const step of story.steps) {
        const block = step.tx && blockOf.get(step.tx);
        if (block !== undefined && !times.has(block)) wanted.add(block);
      }
    await pooled([...wanted], (block) =>
      readOnce(`time ${block}`, async () => {
        const { timestamp } = await onHost((url) => rpc<{ timestamp: Hex }>(url, "eth_getBlockByNumber", [hex(block), false]));
        times.set(block, Number(timestamp));
        dirty = true;
      }));
  }

  async function enrich() {
    const g = generation;
    if (flow === "book") {
      const records = parseBookings([...logs.values()]);
      await readAmounts(records);
      if (g !== generation) return;
      // Only disputes not read yet: the court loop does the refreshing.
      await readCourts(records.filter((r) => !courts.has(r.bookingId)));
    }
    if (g !== generation) return;
    publish();
  }

  async function details() {
    if (!loaded) return;
    const g = generation;
    await enrich();
    if (g !== generation) return;
    if (dirty) rebuild();
    await readTimes();
    publish();
  }

  async function sync() {
    if (syncing) {
      again = true;
      return;
    }
    syncing = true;
    cancel("sync");
    const g = generation;
    try {
      await readLogs();
      if (g !== generation) return;
      httpOk = true;
      worked = true;
      if (!loaded) {
        await enrich();
        if (g !== generation) return;
        loaded = true;
        dirty = true;
      }
      publish();
      void details();
    } catch {
      if (g !== generation) return;
      httpOk = false;
      publish();
    } finally {
      if (g === generation) {
        syncing = false;
        if (again) {
          again = false;
          void sync();
        } else schedule();
      }
    }
  }
  const schedule = () => after("sync", delivering && loaded ? REREAD_MS : POLL_MS, () => void sync());

  function courtLoop() {
    after("court", COURT_MS, () => {
      if (loaded) void readCourts(parseBookings([...logs.values()])).then(publish);
      courtLoop();
    });
  }

  function dropSocket() {
    const old = socket;
    if (!old) return;
    socket = undefined;
    old.onopen = old.onmessage = old.onerror = old.onclose = null;
    try { old.close(); } catch {}
    cancel("silent");
  }

  function connect() {
    const g = generation;
    const started = io.now();
    const names = ["eth_subscribe newHeads", "eth_subscribe logs"];
    const waiting = new Set([1, 2]);

    const fail = () => {
      if (g !== generation) return;
      for (const id of waiting) wire(names[id - 1], chain.ws, started, false, "refused");
      dropSocket();
      socketFailed = true;
      const wasDelivering = delivering;
      delivering = false;
      after("reconnect", BACKOFF[Math.min(attempts++, BACKOFF.length - 1)], connect);
      if (wasDelivering && !syncing) schedule();
      publish();
    };
    const listen = () => after("silent", SILENT_MS, fail);

    let ws: SocketLike;
    try {
      ws = io.socket(chain.ws);
    } catch {
      fail();
      return;
    }
    socket = ws;
    listen();
    ws.onerror = ws.onclose = fail;
    ws.onopen = () => {
      const send = (id: number, params: unknown[]) => ws.send(JSON.stringify({ jsonrpc: "2.0", id, method: "eth_subscribe", params }));
      send(1, ["newHeads"]);
      send(2, ["logs", { address: chain.address }]);
    };
    ws.onmessage = ({ data }) => {
      let message: { id?: number; result?: unknown; error?: unknown; method?: string; params?: { result?: unknown } };
      try {
        message = JSON.parse(String(data));
      } catch {
        return;
      }
      listen();
      if (message.id !== undefined && waiting.has(message.id)) {
        if (message.error || !message.result) return fail();
        waiting.delete(message.id);
        wire(names[message.id - 1], chain.ws, started, true, "accepted");
        // Whatever happened while nothing was listening.
        if (!waiting.size) void sync();
        return;
      }
      const result = message.method === "eth_subscription" ? (message.params?.result as Partial<RawLog & { number: Hex }>) : undefined;
      if (!result) return;
      lastOk = io.now();
      if (result.topics) {
        if (merge([result as RawLog])) void readBalance();
        void details();
      } else if (result.number) {
        addHead(BigInt(result.number));
        if (!delivering) {
          delivering = true;
          worked = true;
          attempts = 0;
          if (!syncing) schedule();
        }
      }
      publish();
    };
  }

  function start() {
    paused = false;
    syncing = again = balancing = balanceAgain = false;
    busy.clear();
    connect();
    void sync();
    void readBalance();
    balanceLoop();
    if (flow === "book") courtLoop();
  }

  function stop() {
    generation++;
    dropSocket();
    delivering = false;
    for (const name of ["sync", "court", "reconnect", "silent", "publish", "balance"] as const) cancel(name);
    for (const request of requests) request.abort();
    requests.clear();
  }

  const unsubscribe = io.visibility.subscribe(() => {
    if (closed) return;
    if (io.visibility.hidden()) {
      if (!paused)
        after("hidden", HIDDEN_MS, () => {
          paused = true;
          stop();
        });
    } else {
      cancel("hidden");
      if (paused) start();
    }
  });

  flush();
  start();

  return () => {
    if (closed) return;
    closed = true;
    stop();
    cancel("hidden");
    unsubscribe();
  };
}
