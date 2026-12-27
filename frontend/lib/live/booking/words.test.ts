import test from "node:test";
import assert from "node:assert/strict";
import { reasonWords } from "./words.ts";

test("a refusal is said in plain words", () => {
  assert.equal(reasonWords("accept expired"), "The time to accept has passed.");
  assert.match(reasonWords("ERC20: transfer amount exceeds allowance"), /allowed tUSD/);
  assert.match(reasonWords("ERC20: transfer amount exceeds balance"), /enough test tUSD/);
  for (const reason of [undefined, "SomethingElse", "toString"]) assert.equal(reasonWords(reason), "The network would not accept it.");
});
