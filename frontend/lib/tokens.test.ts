import assert from "node:assert/strict";
import { test } from "node:test";
import { usdc } from "./money.ts";
import { canCover, format, payLabel, TOKEN_IDS, TOKENS, tokensFor } from "./tokens.ts";

test("tUSD is exact and the demo balance is unchanged", () => {
  for (const micro of [0n, 1n, 4_630_000n, 5_000_000n]) assert.equal(tokensFor(micro, "tUSD"), micro);
  assert.equal(TOKENS.tUSD.balance, 12_400_000n);
});

test("needed base units round up and never fall short", () => {
  for (const id of TOKEN_IDS) {
    const { decimals, priceMicro } = TOKENS[id];
    const scale = 10n ** BigInt(decimals);
    for (const micro of [1n, 4_630_000n, 5_000_000n]) {
      const need = tokensFor(micro, id);
      assert.ok(need * priceMicro >= micro * scale, `${id} covers ${micro}`);
      assert.ok((need - 1n) * priceMicro < micro * scale, `${id} takes no extra unit for ${micro}`);
    }
  }
  assert.equal(tokensFor(1n, "DAI"), 1_000_000_000_000n);
  assert.equal(tokensFor(1n, "ETH"), 642_260_758n);
});

test("coverage is exact at the boundary", () => {
  for (const id of TOKEN_IDS) {
    const need = tokensFor(5_000_000n, id);
    assert.equal(canCover(need, 5_000_000n, id), true);
    assert.equal(canCover(need - 1n, 5_000_000n, id), false);
  }
});

test("amounts to pay round up and balances round down", () => {
  assert.equal(format(12_409_999n, "tUSD"), "12.40");
  assert.equal(format(12_400_001n, "tUSD", true), "12.41");
  assert.equal(format(TOKENS.DAI.balance, "DAI"), "18.00");
  assert.equal(format(TOKENS.ETH.balance, "ETH"), "0.01200");
  assert.equal(format(1n, "ETH"), "0.00000");
  assert.equal(format(1n, "ETH", true), "0.00001");
  assert.equal(format(1_234_500_000n, "USDT"), "1,234.50");
});

test("labels name the token, and tUSD reads like the rest of the app", () => {
  assert.equal(payLabel(4_630_000n, "ETH"), "0.00298 ETH");
  assert.equal(payLabel(4_630_000n, "DAI"), "4.63 DAI");
  for (const micro of [1n, 4_630_001n]) assert.equal(payLabel(micro, "tUSD"), `${usdc(micro)} tUSD`);
});
