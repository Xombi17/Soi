import addresses from "@ethcm/contracts/addresses.json" with { type: "json" };
import type { Hex } from "@ethcm/api";
import { pad, parseAbi, parseEther, type Abi } from "viem";

import { request } from "./api.ts";
import type { Call } from "./booking/calls.ts";

const network = addresses.optimismSepolia;

export const TUSD_CHAIN_ID = 11155420 as const;
export const TUSD_ADDRESS = network.tusd as Hex;
export const ETH_TO_TUSD_SWAP = network.contracts.EthToTusdSwap.address as Hex;

/** Ethereum Sepolia is the source chain for the direct Wormhole bridge. */
export const ETH_SEPOLIA_CHAIN_ID = 11155111 as const;

export const TUSD_BALANCE_ABI = parseAbi(["function balanceOf(address owner) view returns (uint256)"]);

/** Wormhole's TokenBridgeRelayerWithReferrer on Ethereum Sepolia (testnet). */
export const ETH_BRIDGE_ABI = [
  {
    type: "function",
    name: "wrapAndTransferEthWithRelay",
    stateMutability: "payable",
    inputs: [
      { name: "tokenBridgeRelayer", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "targetChain", type: "uint16" },
      { name: "targetRecipient", type: "bytes32" },
      { name: "nonce", type: "uint32" },
      { name: "dstTransferRecipient", type: "bytes32" },
      { name: "dstExecutionAddress", type: "bytes32" },
      { name: "executionAmount", type: "uint256" },
      { name: "refundAddr", type: "address" },
      { name: "signedQuoteBytes", type: "bytes" },
      { name: "relayInstructions", type: "bytes" },
      {
        name: "feeArgs",
        type: "tuple",
        components: [
          { name: "transferTokenFee", type: "uint256" },
          { name: "nativeTokenFee", type: "uint256" },
          { name: "payee", type: "address" },
        ],
      },
    ],
    outputs: [{ name: "messageSequence", type: "uint64" }],
  },
] as const satisfies Abi;

export type BridgeQuote = {
  chainId: number;
  ethWei: string;
  tusdOut: string;
  tusdPerEth: string;
  tusdDecimals: number;
  swap: Hex;
  tusd: Hex;
};

/** Fresh signed quote from Wormhole's Executor service via our backend. */
export type EthBridgeQuote = {
  srcChainId: typeof ETH_SEPOLIA_CHAIN_ID;
  dstChainId: typeof TUSD_CHAIN_ID;
  srcWormholeChain: 10002;
  dstWormholeChain: 10005;
  ethWei: string;
  messageFee: string;
  executionFee: string;
  totalValueWei: string;
  signedQuote: Hex;
  relayInstructions: Hex;
  sourceRelayer: Hex;
  relayerWithReferrer: Hex;
  dstRelayer: Hex;
  recipient: Hex;
};

/** One entry of the wallet's bridge history, as listed by GET /api/bridge/history. */
export type BridgeHistoryItem = {
  sourceTx: Hex;
  sender: Hex;
  ethWei: string;
  status: "pending" | "paid";
  tusdOut?: string;
  swapTxHash?: Hex;
  payoutTxHash?: Hex;
  createdAt: number;
  updatedAt: number;
};

/** Result of the backend crediting tUSD for a verified bridge transaction. */
export type BridgePayout = {
  status: "pending" | "paid";
  sourceTx: Hex;
  sender: Hex;
  ethWei: string;
  tusdOut?: string;
  payoutTxHash?: Hex;
  reason?: "waiting_for_eth" | "payout_in_progress";
};

/** Testnet demo cap per bridge transaction. */
export const MAX_BRIDGE_ETH_WEI = 10_000_000_000_000_000n; // 0.01 ETH
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as const;

/** Money-style display: round to the nearest step and trim trailing zeros. */
export function formatMoney(value: bigint, decimals: number, places: number): string {
  const unit = 10n ** BigInt(decimals - places);
  if (value > 0n && value < unit / 2n) return `<0.${"0".repeat(places - 1)}1`;
  const scaled = (value + unit / 2n) / unit;
  const base = 10n ** BigInt(places);
  const whole = scaled / base;
  const frac = (scaled % base).toString().padStart(places, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

/** Parses a human ETH input; null for empty, malformed, zero or over the 0.01 ETH demo cap. */
export function parseEthInput(text: string): bigint | null {
  const value = text.trim();
  if (!/^\d+(\.\d{1,18})?$/.test(value)) return null;
  try {
    const wei = parseEther(value);
    return wei > 0n && wei <= MAX_BRIDGE_ETH_WEI ? wei : null;
  } catch {
    return null;
  }
}

export function quoteBridge(ethWei: bigint, signal?: AbortSignal): Promise<BridgeQuote> {
  return request<BridgeQuote>(`/api/bridge/quote?ethWei=${ethWei.toString()}`, undefined, 15_000, signal);
}

export function quoteEthBridge(ethWei: bigint, payer?: Hex, signal?: AbortSignal): Promise<EthBridgeQuote> {
  const query = `ethWei=${ethWei.toString()}${payer ? `&payer=${payer}` : ""}`;
  return request<EthBridgeQuote>(`/api/bridge/eth-quote?${query}`, undefined, 25_000, signal);
}

export function convertBridge(txHash: Hex, signal?: AbortSignal): Promise<BridgePayout> {
  return request<BridgePayout>("/api/bridge/convert", { txHash }, 60_000, signal);
}

/** Direct source-chain transaction: wrap ETH, pay Wormhole/Executor fees, and send it to our team wallet. */
export const ethBridgeCall = (quote: EthBridgeQuote, sender: Hex): Call => ({
  chainId: ETH_SEPOLIA_CHAIN_ID,
  address: quote.relayerWithReferrer,
  abi: ETH_BRIDGE_ABI,
  functionName: "wrapAndTransferEthWithRelay",
  args: [
    quote.sourceRelayer,
    BigInt(quote.ethWei),
    quote.dstWormholeChain,
    pad(quote.recipient, { size: 32 }),
    0,
    pad(quote.dstRelayer, { size: 32 }),
    pad(quote.dstRelayer, { size: 32 }),
    BigInt(quote.executionFee),
    sender,
    quote.signedQuote,
    quote.relayInstructions,
    { transferTokenFee: 0n, nativeTokenFee: 0n, payee: ZERO_ADDRESS },
  ],
  value: BigInt(quote.totalValueWei),
});
