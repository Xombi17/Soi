import test from "node:test";
import assert from "node:assert/strict";
import { encodeEventTopics, pad, toFunctionSelector } from "viem";
import { amountProblem, feeFor, MAX_AMOUNT, MIN_AMOUNT, parseUsdc, stillCovers } from "./amounts.ts";
import { approveCall, BRIDGE_ABI, receiveCall, sendCall } from "./calls.ts";
import { checkFee, checkStatus, fetchFee, fetchStatus, type CircleStatus } from "./circle.ts";
import { findSend, MAX_CHUNKS } from "./recover.ts";
import { FORWARD_HOOK, SIDES, TOKEN_MESSENGER, type Side } from "./routes.ts";
import { createTransferStore, isOpen, type Transfer } from "./store.ts";
import { pollDelay, progress, STUCK_MS } from "./track.ts";

const owner = `0x${"ab".repeat(20)}` as const;
const stranger = `0x${"cd".repeat(20)}` as const;
const word = (n: number | bigint | string) => (typeof n === "string" ? n.slice(2) : n.toString(16)).padStart(64, "0");
const hash = (n: number) => `0x${word(n)}` as const;

const transfer: Transfer = { id: "a", owner, from: "optimism", amount: 3_000_000n, maxFee: 80_000n, startBlock: 1_000n, createdAt: 5_000 };

test("amounts are read as exact micro-units", () => {
  assert.equal(parseUsdc("1"), 1_000_000n);
  assert.equal(parseUsdc(" 0.500001 "), 500_001n);
  assert.equal(parseUsdc("2."), 2_000_000n);
  assert.equal(parseUsdc("0.1"), 100_000n);
  for (const bad of ["", ".", ".5", "1.0000001", "0,5", "1,000", "-1", "1e3", "0x10", "abc", "12345678"]) assert.equal(parseUsdc(bad), null, bad);
});

test("limits are held, in the order the person can fix them", () => {
  const of = (amount: bigint, fee = 80_000n, balance = 100_000_000n) => amountProblem(amount, fee, balance);
  assert.equal(of(MIN_AMOUNT - 1n), "low");
  assert.equal(of(MIN_AMOUNT), undefined);
  assert.equal(of(MAX_AMOUNT), undefined);
  assert.equal(of(MAX_AMOUNT + 1n), "high");
  assert.equal(of(600_000n, 300_000n), "fee");
  assert.equal(of(600_001n, 300_000n), undefined);
  assert.equal(of(1_000_000n, 80_000n, 999_999n), "balance");
  assert.equal(of(1_000_000n, 80_000n, 1_000_000n), undefined);
});

test("the fee adds headroom to Circle's cut and rounds up", () => {
  // 1 USDC at 1.3 bps is 130, and 156 with the headroom.
  assert.equal(feeFor(1_000_000n, { minimumFee: 1.3, forward: 79_398n }), 79_554n);
  assert.equal(feeFor(1_000_001n, { minimumFee: 1.3, forward: 0n }), 157n);
  assert.equal(feeFor(10_000_000n, { minimumFee: 1, forward: 0n }), 1_200n);
  assert.equal(feeFor(1n, { minimumFee: 0.1, forward: 5n }), 6n);
  assert.equal(feeFor(1_000_000n, { minimumFee: 0, forward: 5n }), 5n);
});

test("a fee already shown holds through small moves, and not once it falls short", () => {
  const shown = feeFor(1_000_000n, { minimumFee: 1.3, forward: 79_398n });
  const now = (enough: bigint, forward: bigint) => ({ minimumFee: 1.3, enough, forward });
  assert.equal(stillCovers(shown, 1_000_000n, now(77_057n, 79_900n)), true);
  assert.equal(stillCovers(shown, 1_000_000n, now(79_398n, 82_000n)), true);
  assert.equal(stillCovers(shown, 1_000_000n, now(79_399n, 82_000n)), false);
});

const fees = [
  { finalityThreshold: 1000, minimumFee: 1.3, forwardFee: { low: 1, med: 2, high: 79_398 } },
  { finalityThreshold: 2000, minimumFee: 0, forwardFee: { low: 1, med: 2, high: 3 } },
];

test("Circle's fee answer is checked", () => {
  assert.deepEqual(checkFee(fees), { minimumFee: 1.3, forward: 79_398n, enough: 2n });
  assert.deepEqual(checkFee([...fees].reverse()), { minimumFee: 1.3, forward: 79_398n, enough: 2n });
  const changed = (change: object) => [{ ...fees[0], ...change }];
  for (const bad of [
    null, {}, "x", [], [null], [fees[1]],
    changed({ minimumFee: "1.3" }), changed({ minimumFee: -1 }), changed({ minimumFee: Number.NaN }), changed({ minimumFee: 1000 }),
    changed({ forwardFee: null }), changed({ forwardFee: { high: "5" } }), changed({ forwardFee: { high: 1.5 } }), changed({ forwardFee: { high: -1 } }),
    changed({ forwardFee: { med: 1, high: 1_000_001 } }), changed({ forwardFee: { high: 5 } }), changed({ forwardFee: { med: 6, high: 5 } }),
  ]) assert.throws(() => checkFee(bad), JSON.stringify(bad));
});

type Fields = { source?: number; destination?: number; recipient?: string; sender?: string; amount?: bigint };
const message = ({ source = 2, destination = 3, recipient = owner, sender = owner, amount = 3_000_000n }: Fields = {}) =>
  `0x${"00000001"}${source.toString(16).padStart(8, "0")}${destination.toString(16).padStart(8, "0")}${word(7)}${word(0).repeat(3)}${"00".repeat(8)}`
  + `00000001${word(0)}${word(recipient)}${word(amount)}${word(sender)}${word(0).repeat(3)}${FORWARD_HOOK.slice(2)}` as `0x${string}`;
const answer = (change: object = {}) => ({
  messages: [{ status: "complete", attestation: "0x1234", message: message(), delayReason: null, forwardState: "PENDING", ...change }],
});

test("a complete answer about this transfer is read", () => {
  assert.deepEqual(checkStatus(answer({ forwardState: "COMPLETE", forwardTxHash: hash(9) }), transfer), {
    complete: true, delayReason: undefined, forwardState: "COMPLETE", mintHash: hash(9), message: message(), attestation: "0x1234", nonce: hash(7),
  });
  assert.equal(checkStatus(answer({ destinationMintTxHash: hash(8) }), transfer).mintHash, hash(8));
  assert.equal(checkStatus(answer({ forwardTxHash: hash(9), destinationMintTxHash: hash(8) }), transfer).mintHash, hash(8), "the one seen arriving wins");
  const pending = checkStatus(answer({ status: "pending_confirmations", attestation: "PENDING", message: "0x", delayReason: "insufficient_fee" }), transfer);
  assert.equal(pending.complete, false);
  assert.equal(pending.delayReason, "insufficient_fee");
  assert.equal(pending.attestation, undefined);
});

test("an answer of the wrong shape or about another transfer is refused", () => {
  for (const bad of [
    null, {}, { messages: [] }, { messages: {} }, { messages: [null] },
    answer({ status: 1 }), answer({ forwardState: 5 }), answer({ delayReason: {} }), answer({ forwardTxHash: "0x12" }),
    answer({ forwardTxHash: "javascript:alert(1)" }), answer({ attestation: "PENDING" }), answer({ message: "0x12" }), answer({ message: "0x" }),
    answer({ message: message({ source: 3 }) }), answer({ message: message({ destination: 2 }) }),
    answer({ message: message({ recipient: stranger }) }), answer({ message: message({ sender: stranger }) }), answer({ message: message({ amount: 2_999_999n }) }),
  ]) assert.throws(() => checkStatus(bad, transfer), JSON.stringify(bad));
});

test("404 means not seen, other failures reject", async (t) => {
  const reply = (status: number, body: unknown) => t.mock.method(globalThis, "fetch", async () => Response.json(body, { status }));
  reply(404, { error: "Message not found" });
  assert.equal(await fetchStatus(transfer, hash(1)), null);
  await assert.rejects(fetchFee("optimism"));
  reply(500, {});
  await assert.rejects(fetchStatus(transfer, hash(1)));
  const seen = reply(200, fees);
  assert.equal((await fetchFee("arbitrum")).forward, 79_398n);
  assert.match(String(seen.mock.calls[0].arguments[0]), /iris-api-sandbox\.circle\.com\/v2\/burn\/USDC\/fees\/3\/2\?forward=true$/);
});

test("calls carry the right chain, domain, token and recipient, both ways", () => {
  for (const [from, domain] of [["optimism", 3], ["arbitrum", 2]] as [Side, number][]) {
    const call = sendCall({ ...transfer, from });
    assert.equal(call.chainId, from === "optimism" ? 11155420 : 421614);
    assert.equal(call.address, TOKEN_MESSENGER);
    assert.deepEqual(call.args, [3_000_000n, domain, pad(owner), SIDES[from].usdc, hash(0), 80_000n, 1000,
      "0x636374702d666f72776172640000000000000000000000000000000000000000"]);
    const approve = approveCall(from, 3_000_000n);
    assert.equal(approve.chainId, call.chainId);
    assert.equal(approve.address, SIDES[from].usdc);
    assert.deepEqual(approve.args, [TOKEN_MESSENGER, 3_000_000n]);
  }
  assert.notEqual(SIDES.optimism.usdc, SIDES.arbitrum.usdc);
  assert.equal(receiveCall("arbitrum", "0x12", "0x34").chainId, 421614);
  assert.deepEqual(receiveCall("optimism", "0x12", "0x34").args, ["0x12", "0x34"]);
  // The selector and the event as Circle's deployed contracts have them.
  assert.equal(toFunctionSelector("depositForBurnWithHook(uint256,uint32,bytes32,address,bytes32,uint256,uint32,bytes)"),
    toFunctionSelector(BRIDGE_ABI[0]));
  assert.equal(encodeEventTopics({ abi: BRIDGE_ABI, eventName: "DepositForBurn" })[0], "0x0c8c1cbdc5190613ebd485511d4e2812cfa45eecb79d845893331fedad5130a5");
});

const complete: CircleStatus = { complete: true, message: "0x12", attestation: "0x34", nonce: hash(7), forwardState: "PENDING" };
const sent = { ...transfer, hash: hash(1) };
const soon = transfer.createdAt + 1_000;
const late = transfer.createdAt + STUCK_MS;

test("the next state follows what Circle and the chains say", () => {
  const step = (seen: Parameters<typeof progress>[1], now = soon) => progress(sent, seen, now);
  assert.equal(progress(transfer, {}, late).step, "looking");
  assert.equal(step({}).step, "sent");
  assert.equal(step({ circle: null }).step, "sent");
  assert.equal(step({ circle: null, sent: "reverted" }).step, "failed");
  assert.deepEqual(step({ circle: { complete: false } }, late), { step: "confirming", canFinish: false, slow: false });
  assert.equal(step({ circle: { complete: false, delayReason: "insufficient_fee" } }).slow, true);
  assert.deepEqual(step({ circle: complete }), { step: "moving", canFinish: false, slow: false });
});

test("arrived needs the destination chain's word", () => {
  const done = { ...complete, forwardState: "COMPLETE", mintHash: hash(9) };
  assert.equal(progress(sent, { circle: done }, soon).step, "moving");
  assert.equal(progress(sent, { circle: done, mint: "success" }, soon).step, "arrived");
  assert.equal(progress(sent, { circle: done, mint: "reverted" }, soon).step, "moving");
  assert.equal(progress(sent, { circle: complete, mint: "success" }, soon).step, "moving");
  assert.equal(progress(sent, { circle: complete, finish: "success" }, soon).step, "arrived");
  assert.equal(progress(sent, { circle: complete, finish: "reverted" }, soon).step, "moving");
  assert.equal(progress(sent, { circle: complete, used: true }, late).step, "arrived");
  assert.equal(progress(sent, { circle: complete, used: false }, late).step, "moving");
  assert.equal(progress({ ...sent, state: "failed" }, { circle: done, mint: "success" }, soon).step, "failed");
});

test("finishing by hand opens after 3 minutes, or when forwarding says something else", () => {
  const can = (circle: CircleStatus, now: number) => progress(sent, { circle }, now).canFinish;
  assert.equal(can(complete, late - 1), false);
  assert.equal(can(complete, late), true);
  assert.equal(can({ ...complete, forwardState: undefined }, soon), false);
  assert.equal(can({ ...complete, forwardState: "FAILED" }, soon), true);
  assert.equal(can({ ...complete, forwardState: "COMPLETE" }, soon), false);
  assert.equal(can({ complete: false, forwardState: "FAILED" }, late), false);
  assert.equal(can({ ...complete, attestation: undefined }, late), false);
});

test("checks slow down and stop", () => {
  assert.equal(pollDelay("sent", 0), 2_500);
  assert.equal(pollDelay("moving", 59_999), 2_500);
  assert.equal(pollDelay("moving", 60_000), 8_000);
  assert.equal(pollDelay("moving", 600_000), 30_000);
  assert.equal(pollDelay("looking", 0), 8_000);
  assert.equal(pollDelay("arrived", 0), undefined);
  assert.equal(pollDelay("failed", 0), undefined);
});

const memory = (initial?: string) => {
  const data = new Map(initial === undefined ? [] : [["ethcm.moves.v1", initial]]);
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
};

test("a transfer survives a reload, bigints included", () => {
  const disk = memory();
  const full = { ...transfer, hash: hash(1), finishHash: hash(2), mintHash: hash(3), state: "arrived" as const, closed: true };
  assert.equal(createTransferStore(() => disk).save(full), true);
  assert.deepEqual(createTransferStore(() => disk).get("a"), full);
});

test("saving replaces by id, removing forgets", () => {
  const disk = memory();
  const store = createTransferStore(() => disk);
  store.save(transfer);
  store.save({ ...transfer, id: "b" });
  store.save({ ...transfer, hash: hash(1) });
  assert.deepEqual(store.list().map((t) => [t.id, t.hash]), [["b", undefined], ["a", hash(1)]]);
  store.remove("b");
  assert.deepEqual(store.list().map((t) => t.id), ["a"]);
});

test("corrupt data is dropped, not believed", () => {
  for (const raw of ["", "{", "null", "{}", '"x"']) assert.deepEqual(createTransferStore(() => memory(raw)).list(), [], raw);
  const good = { id: "a", owner, from: "optimism", amount: "1", maxFee: "0", startBlock: "2", createdAt: 3 };
  const entries = [null, 1, { ...good, owner: "0x1" }, { ...good, from: "base" }, { ...good, amount: 1 }, { ...good, amount: "1.5" }, { ...good, startBlock: "-1" }, good];
  assert.equal(createTransferStore(() => memory(JSON.stringify(entries))).list().length, 1);
  const odd = createTransferStore(() => memory(JSON.stringify([{ ...good, hash: "javascript:x", state: "done" }]))).list()[0];
  assert.equal(odd.hash, undefined);
  assert.equal(odd.state, undefined);
});

test("without storage the transfer is kept for the tab", () => {
  for (const storage of [() => undefined, () => { throw new Error("blocked"); }, () => ({ getItem: () => null, setItem: () => { throw new Error("full"); } })]) {
    const store = createTransferStore(storage);
    assert.equal(store.save(transfer), false);
    assert.equal(store.get("a")?.amount, transfer.amount);
  }
});

test("an unfinished transfer is never pushed out", () => {
  const disk = memory();
  const store = createTransferStore(() => disk);
  store.save(transfer);
  for (let i = 0; i < 30; i++) store.save({ ...transfer, id: `done${i}`, state: "arrived" });
  assert.equal(store.list().length, 20);
  assert.ok(store.get("a"));
  assert.equal(store.list().filter(isOpen).length, 1);
});

const log = (n: number, change: object = {}) => ({
  transactionHash: hash(n),
  args: { depositor: owner, amount: 3_000_000n, maxFee: 80_000n, destinationDomain: 3, mintRecipient: pad(owner), ...change },
});
const chain = (latest: bigint, logs: { block: bigint; log: ReturnType<typeof log> }[]) => {
  const asked: [bigint, bigint][] = [];
  const client = {
    getBlockNumber: async () => latest,
    getContractEvents: async ({ fromBlock, toBlock }: { fromBlock: bigint; toBlock: bigint }) => {
      asked.push([fromBlock, toBlock]);
      return logs.filter((l) => l.block >= fromBlock && l.block <= toBlock).map((l) => l.log);
    },
  } as unknown as Parameters<typeof findSend>[0];
  return { client, asked };
};

test("a send with no hash is found in the logs", async () => {
  const others = [
    { block: 1_001n, log: log(1, { amount: 1n }) },
    { block: 1_002n, log: log(2, { maxFee: 1n }) },
    { block: 1_003n, log: log(3, { mintRecipient: pad(stranger) }) },
    { block: 1_004n, log: log(4, { destinationDomain: 6 }) },
    { block: 1_005n, log: log(5) },
    { block: 20_000n, log: log(6) },
  ];
  const { client, asked } = chain(30_000n, others);
  assert.equal((await findSend(client, transfer, new Set([hash(5)]))).hash, hash(6));
  assert.deepEqual(asked, [[1_000n, 9_999n], [10_000n, 18_999n], [19_000n, 27_999n]]);
});

test("the search is bounded and carries on where it was", async () => {
  const short = chain(1_500n, []);
  const first = await findSend(short.client, transfer, new Set());
  assert.deepEqual(first, { next: 1_401n });
  await findSend(short.client, transfer, new Set(), first.next);
  assert.deepEqual(short.asked, [[1_000n, 1_500n], [1_401n, 1_500n]]);

  const far = chain(10_000_000n, []);
  await findSend(far.client, transfer, new Set());
  assert.equal(far.asked.length, Number(MAX_CHUNKS));
  assert.ok(far.asked.every(([a, b]) => b - a < 9_000n));

  const behind = chain(500n, []);
  assert.deepEqual(await findSend(behind.client, transfer, new Set()), { next: 1_000n });
  assert.equal(behind.asked.length, 0);
});
