import { getContractAddress, getNetwork } from "@ethcm/contracts";
import { createPublicClient, http, parseAbi, type Hex } from "viem";
import { optimismSepolia } from "viem/chains";

/** OP Sepolia tUSD bridge stack. Testnet only. */
export const BRIDGE_CHAIN_ID = 11155420;
export const PORTAL_BRIDGE_URL = "https://portalbridge.com/testnet/optimismsepolia";
export const ETH_TO_TUSD_SWAP = getContractAddress("optimismSepolia", "EthToTusdSwap");
export const TUSD_ADDRESS = getNetwork("optimismSepolia").tusd as Hex;

const TUSD_ABI = parseAbi(["function tusdPerEth() view returns (uint256)"]);
const DEFAULT_BRIDGE_RPC_URL = "https://sepolia.optimism.io";
const RATE_CACHE_MS = 30_000;
const MAX_ETH_WEI = 1_000n * 10n ** 18n;

let cachedRate: { value: bigint; at: number; rpcUrl: string } | undefined;

export type BridgeQuote = {
  chainId: typeof BRIDGE_CHAIN_ID;
  ethWei: string;
  tusdOut: string;
  tusdPerEth: string;
  tusdDecimals: 6;
  swap: Hex;
  tusd: Hex;
  portalUrl: string;
};

/** Parses a positive ETH amount in wei from a decimal string, capped at 1,000 ETH. */
export function parseEthWei(raw: string): bigint | null {
  if (!/^\d{1,30}$/.test(raw)) return null;
  const value = BigInt(raw);
  if (value <= 0n || value > MAX_ETH_WEI) return null;
  return value;
}

/** Exact integer tUSD (6 decimals) for the given wei and raw rate (6 decimals per 1 ETH). */
export function tusdForEth(ethWei: bigint, tusdPerEth: bigint): bigint {
  return (ethWei * tusdPerEth) / 10n ** 18n;
}

export function bridgeQuote(ethWei: bigint, tusdPerEth: bigint): BridgeQuote {
  return {
    chainId: BRIDGE_CHAIN_ID,
    ethWei: ethWei.toString(),
    tusdOut: tusdForEth(ethWei, tusdPerEth).toString(),
    tusdPerEth: tusdPerEth.toString(),
    tusdDecimals: 6,
    swap: ETH_TO_TUSD_SWAP,
    tusd: TUSD_ADDRESS,
    portalUrl: PORTAL_BRIDGE_URL,
  };
}

/** Reads the tUSD rate from the swap contract, cached briefly to spare the public RPC. */
export async function readTusdPerEth(rpcUrl = process.env.BRIDGE_RPC_URL || DEFAULT_BRIDGE_RPC_URL): Promise<bigint> {
  const now = Date.now();
  if (cachedRate && cachedRate.rpcUrl === rpcUrl && now - cachedRate.at < RATE_CACHE_MS) return cachedRate.value;

  const client = createPublicClient({
    chain: optimismSepolia,
    transport: http(rpcUrl, { timeout: 8_000, retryCount: 0 }),
  });
  const rate = await client.readContract({
    address: ETH_TO_TUSD_SWAP,
    abi: TUSD_ABI,
    functionName: "tusdPerEth",
  });
  if (rate === 0n) throw new Error("bridge rate is zero");
  cachedRate = { value: rate, at: now, rpcUrl };
  return rate;
}
