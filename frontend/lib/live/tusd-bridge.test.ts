import assert from "node:assert/strict";
import { test } from "node:test";

import { ETH_TO_TUSD_SWAP, parseEthInput, PORTAL_BRIDGE_URL, TUSD_ADDRESS, TUSD_CHAIN_ID } from "./tusd-bridge.ts";

test("bridge constants point at the OP Sepolia tUSD stack", () => {
  assert.equal(TUSD_CHAIN_ID, 11155420);
  assert.equal(ETH_TO_TUSD_SWAP, "0xA7a1aD526859d81B8C0507a9ef408d0fA6466859");
  assert.equal(TUSD_ADDRESS, "0x4c14629dAfF3CBd8968F42c574eDb278986CFB96");
  assert.equal(PORTAL_BRIDGE_URL, "https://portalbridge.com/testnet/optimismsepolia");
});

test("parses ETH decimal input and rejects bad amounts", () => {
  assert.equal(parseEthInput("0.0002"), 200_000_000_000_000n);
  assert.equal(parseEthInput(" 0.001 "), 1_000_000_000_000_000n);
  assert.equal(parseEthInput("1"), 10n ** 18n);
  assert.equal(parseEthInput(""), null);
  assert.equal(parseEthInput("0"), null);
  assert.equal(parseEthInput("-1"), null);
  assert.equal(parseEthInput("1.1234567890123456789"), null);
  assert.equal(parseEthInput("1001"), null);
  assert.equal(parseEthInput("abc"), null);
});
