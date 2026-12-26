import assert from "node:assert/strict";
import { test } from "node:test";
import { parseOrders, type RawLog } from "./events.ts";
import { payLog, PAYER } from "./fixtures.test.ts";
import { simulatePay, storyOfOrder, usdcText } from "./story.ts";
import type { Price, Story } from "./types.ts";

const price: Price = { satang: 6000n, usdc: 1_851_852n, thbPerUsdc: "32.40", real: false };
const ids = (story: Story) => story.steps.map((s) => s.id).join(" ");

/** Every move in or out of the contract changes what it holds by exactly that much. */
function balances(story: Story) {
  let held = 0n;
  for (const step of story.steps) {
    for (const m of step.moves) {
      if (m.coin !== "usdc") continue;
      const value = step.held > held ? step.held - held : held - step.held;
      assert.ok(m.to === "contract" || m.from === "contract", `${step.id} moves usdc past the contract`);
      if (step.moves.filter((x) => x.coin === "usdc").length === 1) assert.equal(m.label, usdcText(value));
    }
    const moved = step.moves.some((m) => m.coin === "usdc");
    if (!moved) assert.equal(step.held, step.id === "quote" ? 0n : held, `${step.id} changed held without a move`);
    held = step.held;
    assert.ok(step.say.length <= 95, `too long: ${step.say}`);
    assert.doesNotMatch(step.say, /escrow|arbitrat|on-chain/i);
  }
  const usdc = story.steps.flatMap((s) => s.moves).filter((m) => m.coin === "usdc");
  if (!story.open) {
    assert.equal(held, 0n);
    assert.equal(usdc.filter((m) => m.to === "contract").length, 1);
    assert.ok(usdc.some((m) => m.from === "contract"));
  } else assert.equal(held, story.steps.at(-1)!.id === "quote" ? 0n : story.usdc);
}

test("every simulation", () => {
  const stories = {
    "quote paid processing settled": simulatePay("works", price),
    "quote paid processing refunded": simulatePay("fails", price),
  };
  for (const [order, story] of Object.entries(stories)) {
    assert.equal(ids(story), order);
    balances(story);
  }
  assert.equal(simulatePay("fails", price).steps[2].moves[0].stops, true);
  assert.equal(simulatePay("works", price).steps[2].moves[0].stops, undefined);
});

const order = (...logs: RawLog[]) => storyOfOrder(parseOrders(logs)[0], new Map([[10n, 111]]));

test("real orders show only what happened", () => {
  const settled = order(payLog.paid(1, 10), payLog.processing(1, 11), payLog.settled(1, 12));
  assert.equal(ids(settled), "quote paid processing settled");
  assert.deepEqual([settled.title, settled.open, settled.steps[0].tx, settled.steps[1].at, settled.steps[2].at], ["20 baht payment", false, undefined, 111, undefined]);
  balances(settled);

  const fromPaid = order(payLog.paid(1, 10), payLog.refunded(1, 11, PAYER));
  assert.equal(ids(fromPaid), "quote paid refunded");
  assert.equal(fromPaid.steps[2].call?.by, "Traveller's wallet");
  balances(fromPaid);

  const fromProcessing = order(payLog.paid(1, 10), payLog.processing(1, 11), payLog.refunded(1, 12));
  assert.equal(ids(fromProcessing), "quote paid processing refunded");
  assert.equal(fromProcessing.steps[2].moves[0].stops, true);
  assert.equal(fromProcessing.steps[3].call?.by, "Soi's server");
  balances(fromProcessing);

  const open = order(payLog.paid(1, 10));
  assert.equal(open.open, true);
  balances(open);
});

test("a small amount is never shown as nothing", () => {
  assert.equal(usdcText(1n), "less than 0.01 USDC");
  assert.equal(usdcText(5_000_000n), "5.00 USDC");
});
