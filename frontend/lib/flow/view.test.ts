import assert from "node:assert/strict";
import test from "node:test";
import { simulateBook, simulatePay } from "./story.ts";
import { choiceOf, stepAt, usedArrows, viewMoves } from "./view.ts";

const price = { satang: 6000n, usdc: 1_780_000n, thbPerUsdc: "33.70", real: false };
const stories = [simulatePay("works", price), simulatePay("fails", price), ...(["happens", "seller", "payer", "split"] as const).map(simulateBook)];

test("every move of every story has a way along the arrows", () => {
  for (const story of stories) for (const step of story.steps) for (const move of viewMoves(step)) assert.ok(move.legs.length, `${story.key} ${step.id} ${move.from}>${move.to}`);
});

test("a failed payout sends the money back and never releases it", () => {
  const used = usedArrows(stories[1]);
  assert.ok(used.has("back"));
  assert.ok(!used.has("release"));
});

test("only usdc ever runs along the arrows that carry the payment", () => {
  for (const story of stories) for (const step of story.steps) for (const move of viewMoves(step)) {
    if (move.coin === "note" || move.coin === "usdc") continue;
    assert.ok(move.legs.every((l) => l.arrow !== "ask" && l.arrow !== "lock"), `${story.key} ${step.id} ${move.coin}`);
  }
});

test("boxes open their step, and an unknown choice falls back to the first story", () => {
  assert.equal(stepAt(stories[0], "payout"), 2);
  assert.equal(stepAt(stories[2], "jurors"), -1);
  assert.equal(choiceOf("pay", "split"), "works");
  assert.equal(choiceOf("book", "live"), "live");
});
