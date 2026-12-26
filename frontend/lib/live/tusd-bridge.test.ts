import assert from "node:assert/strict";
import { test } from "node:test";
import { pad } from "viem";

import {
  ETH_SEPOLIA_CHAIN_ID,
  ETH_TO_TUSD_SWAP,
  ethBridgeCall,
  formatMoney,
  MAX_BRIDGE_ETH_WEI,
  parseEthInput,
  TUSD_ADDRESS,
  TUSD_CHAIN_ID,
  type EthBridgeQuote,
} from "./tusd-bridge.ts";

test("bridge constants point at the OP Sepolia tUSD stack and the Sepolia source chain", () => {
  assert.equal(TUSD_CHAIN_ID, 11155420);
  assert.equal(ETH_SEPOLIA_CHAIN_ID, 11155111);
  assert.equal(ETH_TO_TUSD_SWAP, "0xA7a1aD526859d81B8C0507a9ef408d0fA6466859");
  assert.equal(TUSD_ADDRESS, "0x4c14629dAfF3CBd8968F42c574eDb278986CFB96");
});

test("parses ETH decimal input and rejects amounts over the 0.01 ETH demo cap", () => {
  assert.equal(MAX_BRIDGE_ETH_WEI, 10_000_000_000_000_000n);
  assert.equal(parseEthInput("0.0002"), 200_000_000_000_000n);
  assert.equal(parseEthInput(" 0.001 "), 1_000_000_000_000_000n);
  assert.equal(parseEthInput("0.01"), 10_000_000_000_000_000n);
  assert.equal(parseEthInput("0.02"), null);
  assert.equal(parseEthInput("0.010000000000000001"), null);
  assert.equal(parseEthInput("1"), null);
  assert.equal(parseEthInput(""), null);
  assert.equal(parseEthInput("0"), null);
  assert.equal(parseEthInput("-1"), null);
  assert.equal(parseEthInput("1.1234567890123456789"), null);
  assert.equal(parseEthInput("1001"), null);
  assert.equal(parseEthInput("abc"), null);
});

test("formats ETH and tUSD for display without noisy decimals", () => {
  assert.equal(formatMoney(515_204_141_497_849_698n, 18, 4), "0.5152");
  assert.equal(formatMoney(200_000_000_000_000n, 18, 4), "0.0002");
  assert.equal(formatMoney(6_980_362_500_000n, 18, 4), "<0.0001");
  assert.equal(formatMoney(315_400n, 6, 2), "0.32");
  assert.equal(formatMoney(1_000_000n, 6, 2), "1");
  assert.equal(formatMoney(0n, 6, 2), "0");
});

test("direct Wormhole bridge call sends ETH to the Sepolia relayer contract", () => {
  const sender = "0x86C23956e64C9Af42Df26a83765102da10F0aFe1" as const;
  const quote: EthBridgeQuote = {
    srcChainId: 11155111,
    dstChainId: 11155420,
    srcWormholeChain: 10002,
    dstWormholeChain: 10005,
    ethWei: "200000000000000",
    messageFee: "0",
    executionFee: "6980362500000",
    totalValueWei: "206980362500000",
    signedQuote: `0x${"ab".repeat(120)}`,
    relayInstructions: "0x010000000000000000000000000009eb1000000000000000000000000000000000",
    sourceRelayer: "0xb0b2119067cF04fa959f654250BD49fE1BD6F53c",
    relayerWithReferrer: "0xA4918ee5910679aed9Aa8fb2e1241dAae8AE0Aa0",
    dstRelayer: "0xD9AA4f8Ac271B3149b8C3d1D0f999Ef7cb9af9EC",
    recipient: "0xf9492B2a471Fe73137e5a44431003Be47e3cA670",
  };
  const call = ethBridgeCall(quote, sender);

  assert.equal(call.chainId, ETH_SEPOLIA_CHAIN_ID);
  assert.equal(call.address, quote.relayerWithReferrer);
  assert.equal(call.functionName, "wrapAndTransferEthWithRelay");
  assert.equal(call.value, 206980362500000n);
  assert.deepEqual(call.args, [
    quote.sourceRelayer,
    200000000000000n,
    10005,
    pad(quote.recipient, { size: 32 }),
    0,
    pad(quote.dstRelayer, { size: 32 }),
    pad(quote.dstRelayer, { size: 32 }),
    6980362500000n,
    sender,
    quote.signedQuote,
    quote.relayInstructions,
    { transferTokenFee: 0n, nativeTokenFee: 0n, payee: "0x0000000000000000000000000000000000000000" },
  ]);
});
