import { encodeFunctionData, getAddress, pad } from "viem";
import { describe, expect, it } from "vitest";

import {
  BRIDGE_CHAIN_ID,
  BRIDGE_MAX_ETH_WEI,
  BRIDGE_TEAM_RECIPIENT,
  bridgeQuote,
  buildEthBridgeQuote,
  ETH_BRIDGE_ABI,
  ETH_BRIDGE_DST_RELAYER,
  ETH_BRIDGE_DST_WORMHOLE_CHAIN,
  ETH_BRIDGE_RELAY_INSTRUCTIONS,
  ETH_BRIDGE_RELAYER_WITH_REFERRER,
  ETH_BRIDGE_SOURCE_RELAYER,
  ETH_BRIDGE_SRC_CHAIN_ID,
  ETH_BRIDGE_SRC_WORMHOLE_CHAIN,
  ETH_TO_TUSD_SWAP,
  parseEthWei,
  TUSD_ADDRESS,
  tusdForEth,
} from "@/lib/bridge";
import { verifySourceBridgeTx } from "@/lib/bridge-payout";

describe("bridge quote helpers", () => {
  it("parses positive ETH wei strings and rejects bad or over-cap ones", () => {
    expect(BRIDGE_MAX_ETH_WEI).toBe(10_000_000_000_000_000n);
    expect(parseEthWei("200000000000000")).toBe(200_000_000_000_000n);
    expect(parseEthWei("10000000000000000")).toBe(10_000_000_000_000_000n);
    expect(parseEthWei("10000000000000001")).toBeNull();
    expect(parseEthWei("1000000000000000000")).toBeNull();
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
      recipient: BRIDGE_TEAM_RECIPIENT,
    });
  });

  it("uses the configured payout account as the bridge recipient", () => {
    const payoutAccount = getAddress("0x001bc7be5e724a04b48f331c43c84079705bf601");
    expect(buildEthBridgeQuote(200_000_000_000_000n, 0n, { signedQuote, estimatedCost: "1" }, payoutAccount).recipient)
      .toBe(payoutAccount);
  });

  it("rejects malformed upstream executor responses", () => {
    expect(() => buildEthBridgeQuote(1n, 0n, { signedQuote: "0x1234", estimatedCost: "10" })).toThrow();
    expect(() => buildEthBridgeQuote(1n, 0n, { signedQuote, estimatedCost: "abc" })).toThrow();
    expect(() => buildEthBridgeQuote(1n, -1n, { signedQuote, estimatedCost: "10" })).toThrow();
  });
});

describe("bridge payout verification", () => {
  const sender = getAddress("0x86c23956e64c9af42df26a83765102da10f0afe1");
  const sourceTx = `0x${"11".repeat(32)}` as const;

  function bridgeInput(
    recipient: string = BRIDGE_TEAM_RECIPIENT,
    amount: bigint = 200_000_000_000_000n,
    edited: { nonce?: number; refundAddr?: string; relayInstructions?: `0x${string}` } = {},
  ): `0x${string}` {
    return encodeFunctionData({
      abi: ETH_BRIDGE_ABI,
      functionName: "wrapAndTransferEthWithRelay",
      args: [
        ETH_BRIDGE_SOURCE_RELAYER,
        amount,
        10005,
        pad(recipient as `0x${string}`, { size: 32 }),
        edited.nonce ?? 0,
        pad(ETH_BRIDGE_DST_RELAYER, { size: 32 }),
        pad(ETH_BRIDGE_DST_RELAYER, { size: 32 }),
        6_980_362_500_000n,
        (edited.refundAddr ?? sender) as `0x${string}`,
        `0x${"ab".repeat(130)}`,
        edited.relayInstructions ?? ETH_BRIDGE_RELAY_INSTRUCTIONS,
        {
          transferTokenFee: 0n,
          nativeTokenFee: 0n,
          payee: "0x0000000000000000000000000000000000000000",
        },
      ],
    });
  }

  const signedQuote = `0x${"ab".repeat(130)}` as const;
  const issuedQuote = (recipient: string = BRIDGE_TEAM_RECIPIENT) =>
    buildEthBridgeQuote(
      200_000_000_000_000n,
      19_400_000_000n,
      { signedQuote, estimatedCost: "6980362500000" },
      recipient as `0x${string}`,
    );

  it("extracts the sender and ETH amount from a valid source bridge call", () => {
    expect(verifySourceBridgeTx(
      sourceTx,
      {
        from: sender,
        to: ETH_BRIDGE_RELAYER_WITH_REFERRER,
        input: bridgeInput(),
        value: 206_999_762_500_000n,
      },
      "success",
    )).toEqual({ sourceTx, sender, ethWei: 200_000_000_000_000n });
  });

  it("checks the recipient against the payout account when configured", () => {
    const payoutAccount = getAddress("0x001bc7be5e724a04b48f331c43c84079705bf601");
    const tx = {
      from: sender,
      to: ETH_BRIDGE_RELAYER_WITH_REFERRER,
      input: bridgeInput(payoutAccount),
      value: 206_999_762_500_000n,
    };
    expect(verifySourceBridgeTx(sourceTx, tx, "success", payoutAccount)).toEqual({
      sourceTx, sender, ethWei: 200_000_000_000_000n,
    });
    expect(() => verifySourceBridgeTx(sourceTx, tx, "success")).toThrow(/not for our wallet/);
    // A source tx created before the recipient switch, sent to the legacy team wallet, is still valid.
    const legacyTx = { ...tx, input: bridgeInput(BRIDGE_TEAM_RECIPIENT) };
    expect(verifySourceBridgeTx(sourceTx, legacyTx, "success", payoutAccount).sender).toBe(sender);
  });

  it("refuses failed transactions and calls that send ETH somewhere else", () => {
    expect(() => verifySourceBridgeTx(
      sourceTx,
      { from: sender, to: ETH_BRIDGE_RELAYER_WITH_REFERRER, input: bridgeInput(sender), value: 206_999_762_500_000n },
      "success",
    )).toThrow(/not for our wallet/);
    expect(() => verifySourceBridgeTx(
      sourceTx,
      { from: sender, to: ETH_BRIDGE_RELAYER_WITH_REFERRER, input: bridgeInput(), value: 206_999_762_500_000n },
      "reverted",
    )).toThrow(/bridge transaction failed/);
  });

  it("refuses a source bridge above the 0.01 ETH demo cap", () => {
    const tooMuch = BRIDGE_MAX_ETH_WEI + 1n;
    expect(() => verifySourceBridgeTx(
      sourceTx,
      { from: sender, to: ETH_BRIDGE_RELAYER_WITH_REFERRER, input: bridgeInput(BRIDGE_TEAM_RECIPIENT, tooMuch), value: tooMuch },
      "success",
    )).toThrow(/bridge amount is invalid/);
    expect(verifySourceBridgeTx(
      sourceTx,
      { from: sender, to: ETH_BRIDGE_RELAYER_WITH_REFERRER, input: bridgeInput(BRIDGE_TEAM_RECIPIENT, BRIDGE_MAX_ETH_WEI), value: BRIDGE_MAX_ETH_WEI },
      "success",
    ).ethWei).toBe(BRIDGE_MAX_ETH_WEI);
  });

  it("accepts the exact call the server quoted and rejects any edited field", () => {
    const tx = {
      from: sender,
      to: ETH_BRIDGE_RELAYER_WITH_REFERRER,
      input: bridgeInput(),
      value: 206_999_762_500_000n,
    };
    expect(verifySourceBridgeTx(sourceTx, tx, "success", BRIDGE_TEAM_RECIPIENT, issuedQuote()).sender).toBe(sender);
    expect(() => verifySourceBridgeTx(sourceTx, { ...tx, value: tx.value + 1n }, "success", BRIDGE_TEAM_RECIPIENT, issuedQuote()))
      .toThrow(/does not match its quote/);
    expect(() => verifySourceBridgeTx(sourceTx, tx, "success", BRIDGE_TEAM_RECIPIENT, { ...issuedQuote(), executionFee: "1" }))
      .toThrow(/does not match its quote/);
    expect(() => verifySourceBridgeTx(sourceTx, tx, "success", BRIDGE_TEAM_RECIPIENT, { ...issuedQuote(), signedQuote: `0x${"cd".repeat(130)}` }))
      .toThrow(/does not match its quote/);
    const other = getAddress("0x001bc7be5e724a04b48f331c43c84079705bf601");
    expect(() => verifySourceBridgeTx(sourceTx, tx, "success", BRIDGE_TEAM_RECIPIENT, issuedQuote(other)))
      .toThrow(/does not match its quote/);
  });

  it("refuses calls whose nonce, refund address or relay instructions were changed", () => {
    const base = { from: sender, to: ETH_BRIDGE_RELAYER_WITH_REFERRER, value: 206_999_762_500_000n };
    expect(() => verifySourceBridgeTx(sourceTx, { ...base, input: bridgeInput(BRIDGE_TEAM_RECIPIENT, undefined, { nonce: 1 }) }, "success"))
      .toThrow(/unexpected parameters/);
    expect(() => verifySourceBridgeTx(sourceTx, { ...base, input: bridgeInput(BRIDGE_TEAM_RECIPIENT, undefined, { refundAddr: ETH_BRIDGE_SOURCE_RELAYER }) }, "success"))
      .toThrow(/unexpected parameters/);
    expect(() => verifySourceBridgeTx(sourceTx, { ...base, input: bridgeInput(BRIDGE_TEAM_RECIPIENT, undefined, { relayInstructions: "0x" }) }, "success"))
      .toThrow(/unexpected parameters/);
  });
});
