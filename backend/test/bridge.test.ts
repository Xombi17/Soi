import { describe, expect, it } from "vitest";

import {
  BRIDGE_CHAIN_ID,
  bridgeQuote,
  buildEthBridgeQuote,
  ETH_BRIDGE_DST_WORMHOLE_CHAIN,
  ETH_BRIDGE_RELAY_INSTRUCTIONS,
  ETH_BRIDGE_RELAYER_WITH_REFERRER,
  ETH_BRIDGE_SRC_CHAIN_ID,
  ETH_BRIDGE_SRC_WORMHOLE_CHAIN,
  ETH_TO_TUSD_SWAP,
  parseEthWei,
  TUSD_ADDRESS,
  tusdForEth,
} from "@/lib/bridge";

describe("bridge quote helpers", () => {
  it("parses positive ETH wei strings and rejects bad ones", () => {
    expect(parseEthWei("200000000000000")).toBe(200_000_000_000_000n);
    expect(parseEthWei("1000000000000000000")).toBe(10n ** 18n);
    expect(parseEthWei("0")).toBeNull();
    expect(parseEthWei("-1")).toBeNull();
    expect(parseEthWei("1.5")).toBeNull();
    expect(parseEthWei("1000000000000000000001")).toBeNull();
    expect(parseEthWei("abc")).toBeNull();
  });

  it("converts wei to tUSD at the contract rate with 6 decimals", () => {
    expect(tusdForEth(200_000_000_000_000n, 1_577_000_000n)).toBe(315_400n);
    expect(tusdForEth(10n ** 18n, 1_577_000_000n)).toBe(1_577_000_000n);
  });

  it("returns the full quote shape for the bridge page", () => {
    expect(bridgeQuote(200_000_000_000_000n, 1_577_000_000n)).toEqual({
      chainId: BRIDGE_CHAIN_ID,
      ethWei: "200000000000000",
      tusdOut: "315400",
      tusdPerEth: "1577000000",
      tusdDecimals: 6,
      swap: ETH_TO_TUSD_SWAP,
      tusd: TUSD_ADDRESS,
    });
  });
});

describe("direct ETH bridge quote helpers", () => {
  const signedQuote = `0x${"ab".repeat(120)}`;

  it("builds the source-chain value from the executor quote and core message fee", () => {
    expect(buildEthBridgeQuote(200_000_000_000_000n, 123n, { signedQuote, estimatedCost: "456789" })).toEqual({
      srcChainId: ETH_BRIDGE_SRC_CHAIN_ID,
      dstChainId: BRIDGE_CHAIN_ID,
      srcWormholeChain: ETH_BRIDGE_SRC_WORMHOLE_CHAIN,
      dstWormholeChain: ETH_BRIDGE_DST_WORMHOLE_CHAIN,
      ethWei: "200000000000000",
      messageFee: "123",
      executionFee: "456789",
      totalValueWei: "200000000456912",
      signedQuote,
      relayInstructions: ETH_BRIDGE_RELAY_INSTRUCTIONS,
      sourceRelayer: "0xb0b2119067cF04fa959f654250BD49fE1BD6F53c",
      relayerWithReferrer: ETH_BRIDGE_RELAYER_WITH_REFERRER,
      dstRelayer: "0xD9AA4f8Ac271B3149b8C3d1D0f999Ef7cb9af9EC",
    });
  });

  it("rejects malformed upstream executor responses", () => {
    expect(() => buildEthBridgeQuote(1n, 0n, { signedQuote: "0x1234", estimatedCost: "10" })).toThrow();
    expect(() => buildEthBridgeQuote(1n, 0n, { signedQuote, estimatedCost: "abc" })).toThrow();
    expect(() => buildEthBridgeQuote(1n, -1n, { signedQuote, estimatedCost: "10" })).toThrow();
  });
});
