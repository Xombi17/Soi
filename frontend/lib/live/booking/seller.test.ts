import test from "node:test";
import assert from "node:assert/strict";
import { DEMO_SELLER } from "./chain.ts";
import { askSeller, GIVE_UP_MS, readAnswer, RETRY_MS, shouldAsk } from "./seller.ts";
import { STATUS } from "./view.ts";

const check = { name: "Terms", ok: true, note: "They match" };
const failed = { name: "Price", ok: false, note: "Below the price list" };
const answer = (decision: string, more: object = {}) => ({ decision, seller: DEMO_SELLER, checks: [check], ...more });

test("an answer is used only when every field is sound", () => {
  assert.deepEqual(readAnswer(answer("accepted", { txHash: `0x${"1".repeat(64)}` })), { decision: "accepted", checks: [check] });
  assert.equal(readAnswer(answer("waiting", { seller: DEMO_SELLER.toLowerCase(), checks: [] }))?.decision, "waiting");
  assert.equal(readAnswer(answer("refused", { checks: [check, failed] }))?.decision, "refused");
  const bad = [
    null, "accepted", {}, answer("maybe"), answer("accepted", { seller: `0x${"b".repeat(40)}` }), answer("accepted", { seller: 1 }),
    answer("accepted", { txHash: "0x12" }), answer("accepted", { checks: undefined }), answer("accepted", { checks: [null] }),
    answer("accepted", { checks: [{ ...check, ok: "true" }] }), answer("accepted", { checks: [{ ...check, note: {} }] }),
    answer("accepted", { checks: Array(11).fill(check) }), answer("refused"),
  ];
  for (const value of bad) assert.equal(readAnswer(value), undefined, JSON.stringify(value));
});

test("long text from the API is cut", () => {
  const [cut] = readAnswer(answer("accepted", { checks: [{ name: "n".repeat(500), ok: true, note: "x".repeat(5000) }] }))!.checks;
  assert.deepEqual([cut.name.length, cut.note.length], [80, 200]);
});

test("only the payer asks, about an open offer to the demo seller", () => {
  const booking = { status: STATUS.Offered as number, seller: DEMO_SELLER, acceptDeadline: 100n };
  assert.equal(shouldAsk(booking, "payer", 100n), true);
  assert.equal(shouldAsk(booking, "both", 1n), true);
  assert.equal(shouldAsk(booking, "seller", 1n), false);
  assert.equal(shouldAsk(booking, "other", 1n), false);
  assert.equal(shouldAsk(booking, "payer", 101n), false);
  assert.equal(shouldAsk({ ...booking, seller: `0x${"b".repeat(40)}` }, "payer", 1n), false);
  for (const status of Object.values(STATUS)) if (status !== STATUS.Offered) assert.equal(shouldAsk({ ...booking, status }, "payer", 1n), false);
});

/** A clock that moves only when asked to sleep. */
function clock(gone = () => false) {
  let at = 0;
  const waits: number[] = [];
  return { waits, now: () => at, sleep: async (ms: number) => { waits.push(ms); at += ms; }, gone };
}
const replies = (...list: unknown[]) => {
  let asked = 0;
  return { asked: () => asked, ask: async () => list[Math.min(asked++, list.length - 1)] };
};

test("waiting is asked again every 4 seconds until the agent decides", async () => {
  const time = clock();
  const api = replies(answer("waiting"), answer("waiting"), answer("accepted"));
  assert.equal((await askSeller(api.ask, time))?.decision, "accepted");
  assert.deepEqual(time.waits, [RETRY_MS, RETRY_MS]);
});

test("waiting is given up within a minute", async () => {
  const time = clock();
  const api = replies(answer("waiting"));
  assert.equal(await askSeller(api.ask, time), undefined);
  assert.equal(time.now(), GIVE_UP_MS);
  assert.equal(api.asked(), GIVE_UP_MS / RETRY_MS + 1);
});

test("a failure, an odd answer or a closed page ends the asking", async () => {
  assert.equal(await askSeller(async () => { throw new Error("403"); }, clock()), undefined);
  const odd = replies(answer("waiting"), { decision: "accepted" }, answer("accepted"));
  assert.equal(await askSeller(odd.ask, clock()), undefined);
  assert.equal(odd.asked(), 2);
  const closed = replies(answer("waiting"), answer("accepted"));
  assert.equal(await askSeller(closed.ask, clock(() => true)), undefined);
  assert.equal(closed.asked(), 1);
});
