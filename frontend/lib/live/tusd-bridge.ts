import addresses from "@ethcm/contracts/addresses.json" with { type: "json" };
import type { Hex } from "@ethcm/api";
import { parseAbi, parseEther } from "viem";

import { request } from "./api.ts";
import type { Call } from "./booking/calls.ts";

const network = addresses.optimismSepolia;

export const TUSD_CHAIN_ID = 11155420 as const;
export const TUSD_ADDRESS = network.tusd as Hex;
export const ETH_TO_TUSD_SWAP = network.contracts.EthToTusdSwap.address as Hex;
export const PORTAL_BRIDGE_URL = "https://portalbridge.com/testnet/optimismsepolia";

export const TUSD_BRIDGE_ABI = parseAbi(["function swap() payable returns (uint256)"]);
export const TUSD_BALANCE_ABI = parseAbi(["function balanceOf(address owner) view returns (uint256)"]);

export type BridgeQuote = {
  chainId: number;
  ethWei: string;
  tusdOut: string;
  tusdPerEth: string;
  tusdDecimals: number;
  swap: Hex;
  tusd: Hex;
  portalUrl: string;
};

const MAX_ETH = 1_000n * 10n ** 18n;

/** Parses a human ETH input; null for empty, malformed, zero or over 1,000 ETH. */
export function parseEthInput(text: string): bigint | null {
  const value = text.trim();
  if (!/^\d+(\.\d{1,18})?$/.test(value)) return null;
  try {
    const wei = parseEther(value);
    return wei > 0n && wei <= MAX_ETH ? wei : null;
  } catch {
    return null;
  }
}

export function quoteBridge(ethWei: bigint, signal?: AbortSignal): Promise<BridgeQuote> {
  return request<BridgeQuote>(`/api/bridge/quote?ethWei=${ethWei.toString()}`, undefined, 15_000, signal);
}

export const swapCall = (ethWei: bigint): Call => ({
  chainId: TUSD_CHAIN_ID,
  address: ETH_TO_TUSD_SWAP,
  abi: TUSD_BRIDGE_ABI,
  functionName: "swap",
  args: [],
  value: ethWei,
});
