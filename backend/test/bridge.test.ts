import { describe, expect, it } from "vitest";

import {
  BRIDGE_CHAIN_ID,
  bridgeQuote,
  ETH_TO_TUSD_SWAP,
  parseEthWei,
  PORTAL_BRIDGE_URL,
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
      portalUrl: PORTAL_BRIDGE_URL,
    });
  });
});
