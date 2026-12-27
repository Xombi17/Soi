import addresses from "@ethcm/contracts/addresses.json" with { type: "json" };
import type { PublicClient } from "viem";
import type { Hex } from "@ethcm/api";
import { TREASURY_ABI } from "./abi.ts";

// Read from the JSON because the package index does not load in plain node, where the tests run.
const network = addresses.optimismSepolia;

export const CHAIN_ID = 11155420;
export const TREASURY_ADDRESS = network.contracts.PromptPayTreasury.address as Hex;
export const TUSD_ADDRESS = network.tusd as Hex;
// Legacy name kept for code paths that still import it; Quick Pay settles in tUSD.
export const USDC_ADDRESS = TUSD_ADDRESS;
/** Quick Pay took USDC before this moment and takes tUSD since. */
const TUSD_SINCE = Date.UTC(2026, 11, 27, 0, 30);
export const tokenAt = (ms: number) => (ms < TUSD_SINCE ? "USDC" : "tUSD");
export const DEPLOY_BLOCK = BigInt(network.contracts.PromptPayTreasury.deployBlock);

/** Ethereum Sepolia, the source of the direct Wormhole bridge on /bridge. */
export const ETH_SEPOLIA_CHAIN_ID = 11155111;
export const ETH_SEPOLIA_RPC_URL = process.env.NEXT_PUBLIC_ETHEREUM_SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com";

export const txUrl = (hash: Hex) => `https://sepolia-optimism.etherscan.io/tx/${hash}`;
export const ethSepoliaTxUrl = (hash: Hex) => `https://sepolia.etherscan.io/tx/${hash}`;

/** The contract that took USDC. `/live` replays its payments. */
export const USDC_TREASURY = { address: network.contracts.PromptPayTreasuryUsdc.address as Hex, usdc: network.usdc as Hex, deployBlock: BigInt(network.contracts.PromptPayTreasuryUsdc.deployBlock) };

// The public RPC refuses a log query over more blocks.
const LOG_RANGE = 10_000n;
/** About two days of 2 s blocks. */
const MAX_LOG_REQUESTS = 9;

/** The transaction that paid `orderId`, newest blocks first. Rejects when the RPC does. */
export async function findPayment(
  client: Pick<PublicClient, "getBlockNumber" | "getContractEvents">,
  orderId: Hex,
): Promise<Hex | undefined> {
  let toBlock = await client.getBlockNumber({ cacheTime: 0 });
  for (let i = 0; i < MAX_LOG_REQUESTS && toBlock >= DEPLOY_BLOCK; i++) {
    const start = toBlock - LOG_RANGE + 1n;
    const fromBlock = start > DEPLOY_BLOCK ? start : DEPLOY_BLOCK;
    const [log] = await client.getContractEvents({
      address: TREASURY_ADDRESS,
      abi: TREASURY_ABI,
      eventName: "PaymentReceived",
      args: { orderId },
      fromBlock,
      toBlock,
    });
    if (log?.transactionHash) return log.transactionHash;
    toBlock = fromBlock - 1n;
  }
  return undefined;
}
