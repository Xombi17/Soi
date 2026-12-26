import test from "node:test";
import assert from "node:assert/strict";
import { encodeFunctionData, keccak256, stringToBytes } from "viem";
import deployed from "@ethcm/contracts/abi/ProtectedBooking.json" with { type: "json" };
import { ApiFailure } from "../api.ts";
import { BOOKING_ABI } from "./abi.ts";
import { oneAtATime, runSteps, type Steps } from "./action.ts";
import { buildDispute, postEvidence, readEvidenceText, readTerms } from "./api.ts";
import { BOOKING_ADDRESS, BOOKING_CHAIN_ID, evidenceSent, readBooking } from "./chain.ts";
import { checkCreated, checkDispute, itemIdOf, itemOf, MAX_FEE, termsMatch, termsSay, toBookingId } from "./check.ts";
import { createBookingStore, type StoredBooking } from "./store.ts";
import { actions, role, shares, STATUS, statusWords, type Role } from "./view.ts";

const id = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as const;
const payer = `0x${"a".repeat(40)}` as const;
const seller = `0x${"b".repeat(40)}` as const;
const ROLES: Role[] = ["payer", "seller", "both", "other"];
const times = { serviceTime: 2000n, acceptDeadline: 1000n, complaintWindow: 500n };

type Item = Record<string, unknown>;
const plain = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (key, v) => (key === "internalType" || (key === "name" && v === "") || (key === "indexed" && v === false) || (key === "anonymous" && v === false) ? undefined : v)));

test("the booking ABI matches the deployed one", () => {
  for (const item of BOOKING_ABI as readonly Item[]) {
    const found = (deployed as Item[]).find((d) => d.type === item.type && d.name === item.name);
    assert.ok(found, `${item.name} is not in the contract`);
    assert.deepEqual(plain(item), plain(found), String(item.name));
  }
});

test("roles ignore case", () => {
  const b = { payer, seller };
  assert.equal(role(b, `0x${"A".repeat(40)}`), "payer");
  assert.equal(role(b, seller), "seller");
  assert.equal(role({ payer, seller: payer }, payer), "both");
  assert.equal(role(b, `0x${"c".repeat(40)}`), "other");
  assert.equal(role(b, undefined), "other");
});

test("actions open and close at the contract's second", () => {
  const open = (status: number, who: Role, now: bigint) =>
    Object.entries(actions({ ...times, status }, who, now)).filter(([, on]) => on).map(([name]) => name).join(" ");
  const expect = (status: number, now: bigint, wanted: Record<Role, string>) => {
    for (const who of ROLES) assert.equal(open(status, who, now), wanted[who], `${status} ${who} ${now}`);
  };
  const all = (v: string) => ({ payer: v, seller: v, both: v, other: v });
  for (const now of [999n, 1000n]) {
    expect(STATUS.None, now, all("hold"));
    expect(STATUS.Offered, now, { payer: "", seller: "accept", both: "accept", other: "" });
  }
  expect(STATUS.None, 1001n, all(""));
  expect(STATUS.Offered, 1001n, { payer: "cancel", seller: "", both: "cancel", other: "" });
  for (const now of [2499n, 2500n]) expect(STATUS.Accepted, now, { payer: "release report", seller: "", both: "release report", other: "" });
  expect(STATUS.Accepted, 2501n, all("release"));
  expect(STATUS.Disputed, 9999n, { payer: "evidence", seller: "", both: "evidence", other: "" });
  for (const status of [STATUS.Released, STATUS.Ruled, STATUS.Refunded]) expect(status, 1n, all(""));
});

test("shares follow the contract, odd amount included", () => {
  const of = (status: number, ruling = 0) => shares({ status, ruling, amount: 5n });
  for (const ruling of [0, 1]) assert.deepEqual(of(STATUS.Ruled, ruling), { payer: 0n, seller: 5n });
  assert.deepEqual(of(STATUS.Ruled, 2), { payer: 5n, seller: 0n });
  assert.deepEqual(of(STATUS.Ruled, 3), { payer: 3n, seller: 2n });
  assert.deepEqual(of(STATUS.Released), { payer: 0n, seller: 5n });
  assert.deepEqual(of(STATUS.Refunded), { payer: 5n, seller: 0n });
  for (const status of [STATUS.None, STATUS.Offered, STATUS.Accepted, STATUS.Disputed]) assert.equal(of(status), null);
});

test("status words suit who reads them", () => {
  const say = (status: number, who: Role, ruling = 0) => statusWords({ status, ruling, acceptDeadline: 1000n }, who, 1n);
  assert.equal(say(STATUS.Refunded, "payer"), "Refunded to you");
  assert.equal(say(STATUS.Released, "seller"), "You were paid");
  assert.equal(say(STATUS.Released, "other"), "The seller was paid");
  assert.equal(say(STATUS.Ruled, "payer", 2), "Ruled: you were refunded");
  assert.equal(say(STATUS.Ruled, "seller", 0), "Ruled: you were paid");
});

test("a new booking from the API is checked", () => {
  const good = { bookingId: id(10), termsHash: id(2), termsUri: "", serviceTime: 2000, acceptDeadline: 2000, complaintWindow: 500 };
  assert.deepEqual(checkCreated(good, { serviceTime: 2000 }), { id: id(10), termsHash: id(2), serviceTime: 2000n, acceptDeadline: 2000n, complaintWindow: 500n });
  for (const bad of [{ bookingId: "0x1" as const }, { termsHash: "0x" as const }, { serviceTime: 2001 }, { acceptDeadline: 2001 }, { complaintWindow: 1.5 }])
    assert.throws(() => checkCreated({ ...good, ...bad }, { serviceTime: 2000 }), JSON.stringify(bad));
  assert.equal(toBookingId(`0x${"A".repeat(64)}`), `0x${"a".repeat(64)}`);
  assert.equal(toBookingId("0x12"), undefined);
});

test("terms are matched exactly and name the item", () => {
  const terms = "Protected booking terms\n\nBooking id: x\nItem: Cooking class\nSeller: y\n";
  const hash = keccak256(stringToBytes(terms));
  assert.ok(termsMatch(terms, hash));
  assert.ok(!termsMatch(terms.trimEnd(), hash));
  assert.equal(itemOf(terms), "Cooking class");
  assert.equal(itemOf("no item"), undefined);
  assert.equal(itemIdOf("Cooking class"), "cooking");
  assert.equal(itemIdOf("Sunrise"), undefined);
});

test("terms must say what is about to be paid", () => {
  const asked = { id: id(10), item: "Cooking class", seller, amount: 5_000_000n };
  const lines = ["Protected booking terms", "", `Booking id: ${id(10)}`, "Item: Cooking class", `Seller: 0x${"B".repeat(40)}`, "Amount: 5.000000 USDC", ""];
  const terms = lines.join("\n");
  assert.ok(termsSay(terms, asked));
  assert.ok(termsSay(terms.replace("5.000000", "0.000001"), { ...asked, amount: 1n }));
  for (const wrong of [{ seller: payer }, { amount: 4_000_000n }, { item: "Guided tour" }, { item: "cooking class" }, { id: id(11) }])
    assert.ok(!termsSay(terms, { ...asked, ...wrong }), String(Object.keys(wrong)));
  assert.ok(!termsSay(`${terms}Seller: ${payer}\n`, asked));
  assert.ok(!termsSay(`${terms}Seller: ${seller}\n`, asked));
  assert.ok(!termsSay(terms.replace("Amount: 5.000000 USDC", "Amount: 5 USDC"), asked));
});

test("a dispute is signed only when it is the one we would write", () => {
  const input = { id: id(1), evidenceUri: "https://api/e", fee: 810_000_000_000_000n };
  const tx = {
    to: BOOKING_ADDRESS, chainId: BOOKING_CHAIN_ID, value: String(input.fee),
    data: encodeFunctionData({ abi: BOOKING_ABI, functionName: "dispute", args: [input.id, input.evidenceUri] }),
  };
  const call = checkDispute(tx, input);
  assert.deepEqual([call.address, call.functionName, call.args, call.value, call.chainId], [BOOKING_ADDRESS, "dispute", [input.id, input.evidenceUri], input.fee, BOOKING_CHAIN_ID]);
  const other = encodeFunctionData({ abi: BOOKING_ABI, functionName: "dispute", args: [id(2), input.evidenceUri] });
  for (const bad of [{ chainId: 42161 }, { to: seller }, { data: other }, { value: "1" }, { value: "0x1" }])
    assert.throws(() => checkDispute({ ...tx, ...bad }, input), JSON.stringify(bad));
  const fee = MAX_FEE + 1n;
  assert.throws(() => checkDispute({ ...tx, value: String(fee) }, { ...input, fee }), /higher/);
});

test("bookings survive a reload, newest 30, and damaged storage is harmless", () => {
  let value: string | null = null;
  const storage = { getItem: () => value, setItem: (_: string, v: string) => { value = v; } };
  const booking = (n: number): StoredBooking => ({ ...times, id: id(n), item: "Guided tour", seller, amount: 4_000_000n, termsHash: id(2), createdAt: n });
  const store = createBookingStore(() => storage);
  assert.equal(store.save(booking(1)), true);
  assert.deepEqual(createBookingStore(() => storage).get(id(1)), booking(1));
  assert.equal(store.list(), store.list());
  for (let n = 2; n <= 40; n++) store.save(booking(n));
  assert.equal(store.list().length, 30);
  assert.equal(store.list()[0].id, id(40));
  const [good] = JSON.parse(value!);
  value = JSON.stringify([null, good, { ...good, id: "0x1" }, { ...good, amount: 1 }, { ...good, serviceTime: "1.5" }, { ...good, seller: "me" }]);
  assert.equal(store.list().length, 1);
  for (const raw of ["{", "{}", "null"]) {
    value = raw;
    assert.deepEqual(store.list(), []);
  }
  const broken = createBookingStore(() => { throw new Error("denied"); });
  assert.equal(broken.save(booking(1)), false);
  assert.equal(broken.list().length, 1);
});

test("the API client reads only our own evidence, unchanged", async (t) => {
  process.env.NEXT_PUBLIC_API_URL = "https://api.test/";
  const asked: string[] = [];
  let answer = '{"name":"n",  "description":"d"}\n';
  let status = 200;
  t.mock.method(globalThis, "fetch", async (url: string) => { asked.push(url); return new Response(answer, { status }); });
  const uri = `https://api.test/api/booking/${id(10)}/evidence?e=${id(3)}`;
  assert.equal(await readEvidenceText(id(10), uri), answer);
  assert.deepEqual(asked, [uri]);
  for (const bad of [uri.replace("api.test", "evil.test"), uri.replace("https://api.test", "https://api.test.evil"), uri.replace(id(10), id(11)), `${uri}&x=1`, uri.replace("evidence?", "terms?")])
    await assert.rejects(readEvidenceText(id(10), bad), ApiFailure, bad);
  assert.equal(asked.length, 1);
  // Links on chain from before the API moved are read from its current address.
  const first = uri.replace("api.test", "ethchiangmai-api.vercel.app");
  assert.equal(await readEvidenceText(id(10), first), answer);
  assert.equal(asked.pop(), uri);
  await assert.rejects(readEvidenceText(id(11), first), ApiFailure);
  answer = JSON.stringify({ evidenceUri: "https://evil.test/x" });
  await assert.rejects(postEvidence(id(10), "claim"), { code: "NOT_ALLOWED" });
  answer = JSON.stringify({ error: { code: "TX_NOT_FOUND", message: "unknown booking" } });
  status = 404;
  await assert.rejects(readTerms(id(10)), { code: "TX_NOT_FOUND" });
  await assert.rejects(buildDispute(id(10), uri), { code: "TX_NOT_FOUND" });
  answer = "<html>";
  await assert.rejects(readTerms(id(10)), { code: "OFFLINE" });
});

test("chain reads tell absence from failure", async () => {
  const tuple = (status: number) => [payer, seller, 5n, 3n, 2n, 1n, id(2), 0n, 0n, status];
  const reader = (status: number) => ({ readContract: async () => tuple(status) }) as never;
  assert.equal(await readBooking(reader(STATUS.None), id(1)), null);
  assert.equal((await readBooking(reader(STATUS.Ruled), id(1)))?.ruling, 0);
  const logs = (found: unknown[]) => ({ getContractEvents: async () => found }) as never;
  assert.equal(await evidenceSent(logs([]), 1n, payer), false);
  assert.equal(await evidenceSent(logs([{}]), 1n, payer), true);
  await assert.rejects(evidenceSent({ getContractEvents: async () => { throw new Error("down"); } } as never, 1n, payer));
});

test("an action's outcome says what may have happened", async () => {
  let time = 0;
  const revert = (reason: string) => Object.assign(new Error(reason), { cause: { name: "ContractFunctionRevertedError", reason } });
  const steps = (over: Partial<Steps> = {}): Steps => ({
    simulate: async () => {}, write: async () => id(1), wait: async (hash) => ({ status: "success", hash }),
    sleep: async (ms) => { time += ms; }, now: () => time, ...over,
  });
  const fail = (error: unknown) => async (): Promise<never> => { throw error; };
  assert.deepEqual(await runSteps(steps()), { kind: "done", hash: id(1) });
  assert.deepEqual(await runSteps(steps({ simulate: fail(revert("not offered")) })), { kind: "refused", reason: "not offered" });
  assert.deepEqual(await runSteps(steps({ write: fail({ code: 4001 }) })), { kind: "declined" });
  assert.deepEqual(await runSteps(steps({ write: fail(new Error("lost")) })), { kind: "unknown", hash: undefined });
  assert.deepEqual(await runSteps(steps({ wait: fail(new Error("timeout")) })), { kind: "unknown", hash: id(1) });
  let calls = 0;
  const reverted = await runSteps(steps({ simulate: async () => { if (calls++) throw revert("accept expired"); }, wait: async (hash) => ({ status: "reverted", hash }) }));
  assert.deepEqual(reverted, { kind: "refused", reason: "accept expired", hash: id(1) });
  let lag = 2;
  const late = await runSteps(steps({ allowanceWaitMs: 10_000, simulate: async () => { if (lag--) throw revert("ERC20: transfer amount exceeds allowance"); } }));
  assert.equal(late?.kind, "done");
  assert.equal((await runSteps(steps({ allowanceWaitMs: 4_000, simulate: fail(revert("exceeds allowance")) })))?.kind, "refused");
  assert.equal(await runSteps(steps({ wanted: () => false, write: fail(new Error("asked")) })), undefined);
});

test("a second call while one runs is ignored", async () => {
  const gate = oneAtATime();
  let runs = 0;
  const work = async () => ++runs;
  assert.deepEqual(await Promise.all([gate(work), gate(work)]), [1, undefined]);
  assert.equal(await gate(work), 2);
});
