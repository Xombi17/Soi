import { getContractAddress, getNetwork } from "@ethcm/contracts";
import { createPublicClient, http, keccak256, parseAbi, stringToBytes, type Address, type Hex } from "viem";
import { optimismSepolia, sepolia } from "viem/chains";

import { keyAccount } from "@/lib/chain/settings";
import { secureEnvUrl } from "@/lib/url";

/** OP Sepolia tUSD bridge stack. Testnet only. */
export const BRIDGE_CHAIN_ID = 11155420;
export const ETH_TO_TUSD_SWAP = getContractAddress("optimismSepolia", "EthToTusdSwap");
export const TUSD_ADDRESS = getNetwork("optimismSepolia").tusd as Hex;

/** Direct Wormhole Executor Token Bridge: Ethereum Sepolia -> Optimism Sepolia. Testnet only. */
export const ETH_BRIDGE_SRC_CHAIN_ID = 11155111 as const;
export const ETH_BRIDGE_SRC_WORMHOLE_CHAIN = 10002 as const;
export const ETH_BRIDGE_DST_WORMHOLE_CHAIN = 10005 as const;
export const ETH_BRIDGE_SOURCE_RELAYER = "0xb0b2119067cF04fa959f654250BD49fE1BD6F53c" as const;
export const ETH_BRIDGE_RELAYER_WITH_REFERRER = "0xA4918ee5910679aed9Aa8fb2e1241dAae8AE0Aa0" as const;
export const ETH_BRIDGE_DST_RELAYER = "0xD9AA4f8Ac271B3149b8C3d1D0f999Ef7cb9af9EC" as const;
export const ETH_SEPOLIA_WORMHOLE_CORE = "0x4a8bc80Ed5a4067f1CCf107057b8270E0cC11A78" as const;
/** Fallback team wallet when no valid OPERATOR_KEY is configured. */
export const BRIDGE_TEAM_RECIPIENT = "0xf9492B2a471Fe73137e5a44431003Be47e3cA670" as const;

/** The bridge sends ETH to the wallet that pays out tUSD, so bridged ETH refills its float. */
export function bridgeRecipient(): Address {
  const key = process.env.OPERATOR_KEY;
  const account = key ? keyAccount(key) : undefined;
  if (!account) throw new Error("bridge payout is not configured: set a valid OPERATOR_KEY");
  return account.address;
}
export const EXECUTOR_TESTNET_API = "https://executor-testnet.labsapis.com";
/** GasInstruction(bytes16 gasLimit=650000, bytes16 msgValue=0) in Executor relayInstructions layout. */
export const ETH_BRIDGE_RELAY_INSTRUCTIONS = "0x010000000000000000000000000009eb1000000000000000000000000000000000" as const;
const DEFAULT_ETHEREUM_SEPOLIA_RPC_URL = "https://ethereum-sepolia-rpc.publicnode.com";

const TUSD_ABI = parseAbi(["function tusdPerEth() view returns (uint256)"]);
const MESSAGE_FEE_ABI = parseAbi(["function messageFee() view returns (uint256)"]);

/** ABI of Wormhole's TokenBridgeRelayerWithReferrer.wrapAndTransferEthWithRelay on Ethereum Sepolia. */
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
] as const;
const DEFAULT_BRIDGE_RPC_URL = "https://sepolia.optimism.io";
const RATE_CACHE_MS = 30_000;
/** Testnet demo cap per bridge transaction: 0.01 ETH. */
export const BRIDGE_MAX_ETH_WEI = 10_000_000_000_000_000n;
/** Testnet demo circuit breaker; set BRIDGE_PAYOUTS_PAUSED=on to stop new bridge quotes and conversions. */
export function bridgePaused(): boolean {
  const raw = process.env.BRIDGE_PAYOUTS_PAUSED?.trim().toLowerCase();
  return raw === "on" || raw === "1" || raw === "true";
}

let cachedRate: { value: bigint; at: number; rpcUrl: string } | undefined;

export type BridgeQuote = {
  chainId: typeof BRIDGE_CHAIN_ID;
  ethWei: string;
  tusdOut: string;
  tusdPerEth: string;
  tusdDecimals: 6;
  swap: Hex;
  tusd: Hex;
};

/** Parses a positive ETH amount in wei from a decimal string, capped at the demo limit (0.01 ETH). */
export function parseEthWei(raw: string): bigint | null {
  if (!/^\d{1,30}$/.test(raw)) return null;
  const value = BigInt(raw);
  if (value <= 0n || value > BRIDGE_MAX_ETH_WEI) return null;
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
  };
}

/** Reads the tUSD rate from the swap contract, cached briefly to spare the public RPC. */
export async function readTusdPerEth(
  rpcUrl = secureEnvUrl("BRIDGE_RPC_URL", DEFAULT_BRIDGE_RPC_URL),
): Promise<bigint> {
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

export type EthBridgeQuote = {
  srcChainId: typeof ETH_BRIDGE_SRC_CHAIN_ID;
  dstChainId: typeof BRIDGE_CHAIN_ID;
  srcWormholeChain: typeof ETH_BRIDGE_SRC_WORMHOLE_CHAIN;
  dstWormholeChain: typeof ETH_BRIDGE_DST_WORMHOLE_CHAIN;
  ethWei: string;
  messageFee: string;
  executionFee: string;
  totalValueWei: string;
  signedQuote: Hex;
  relayInstructions: typeof ETH_BRIDGE_RELAY_INSTRUCTIONS;
  sourceRelayer: typeof ETH_BRIDGE_SOURCE_RELAYER;
  relayerWithReferrer: typeof ETH_BRIDGE_RELAYER_WITH_REFERRER;
  dstRelayer: typeof ETH_BRIDGE_DST_RELAYER;
  recipient: Address;
};

/** How long an issued quote can be used for a source transaction. */
export const BRIDGE_QUOTE_TTL_SECONDS = 24 * 60 * 60;

export type BridgeQuoteFields = Pick<
  EthBridgeQuote,
  "signedQuote" | "ethWei" | "executionFee" | "totalValueWei" | "recipient"
>;

/** Key for the quote-record that binds a source transaction to what this server issued. */
export function bridgeQuoteKey(quote: BridgeQuoteFields): string {
  const text = [
    quote.signedQuote.toLowerCase(),
    quote.ethWei,
    quote.executionFee,
    quote.totalValueWei,
    quote.recipient.toLowerCase(),
  ].join("|");
  return `bridge:quote:${keccak256(stringToBytes(text))}`;
}

type ExecutorQuote = { signedQuote: Hex; estimatedCost: string };

function parseExecutorQuote(raw: unknown): ExecutorQuote {
  if (typeof raw !== "object" || raw === null) throw new Error("unexpected executor quote");
  const { signedQuote, estimatedCost } = raw as Record<string, unknown>;
  if (typeof signedQuote !== "string" || !/^0x[0-9a-fA-F]{100,}$/.test(signedQuote)) {
    throw new Error("unexpected signedQuote from executor");
  }
  if (typeof estimatedCost !== "string" || !/^\d{1,30}$/.test(estimatedCost)) {
    throw new Error("unexpected estimatedCost from executor");
  }
  return { signedQuote: signedQuote as Hex, estimatedCost };
}

/** Validates the upstream response and builds the value the source contract needs. */
export function buildEthBridgeQuote(
  ethWei: bigint,
  messageFee: bigint,
  raw: unknown,
  recipient: Address = BRIDGE_TEAM_RECIPIENT,
): EthBridgeQuote {
  const { signedQuote, estimatedCost } = parseExecutorQuote(raw);
  const executionFee = BigInt(estimatedCost);
  if (ethWei <= 0n || messageFee < 0n || executionFee < 0n) throw new Error("invalid bridge quote amounts");
  return {
    srcChainId: ETH_BRIDGE_SRC_CHAIN_ID,
    dstChainId: BRIDGE_CHAIN_ID,
    srcWormholeChain: ETH_BRIDGE_SRC_WORMHOLE_CHAIN,
    dstWormholeChain: ETH_BRIDGE_DST_WORMHOLE_CHAIN,
    ethWei: ethWei.toString(),
    messageFee: messageFee.toString(),
    executionFee: estimatedCost,
    totalValueWei: (ethWei + messageFee + executionFee).toString(),
    signedQuote,
    relayInstructions: ETH_BRIDGE_RELAY_INSTRUCTIONS,
    sourceRelayer: ETH_BRIDGE_SOURCE_RELAYER,
    relayerWithReferrer: ETH_BRIDGE_RELAYER_WITH_REFERRER,
    dstRelayer: ETH_BRIDGE_DST_RELAYER,
    recipient,
  };
}

/** Gets a fresh signed quote from Wormhole's Executor service and reads the source Core message fee. */
export async function getEthBridgeQuote(ethWei: bigint, opts: { rpcUrl?: string; fetcher?: typeof fetch } = {}): Promise<EthBridgeQuote> {
  const fetcher = opts.fetcher ?? fetch;
  const rpcUrl = opts.rpcUrl ?? secureEnvUrl("ETHEREUM_SEPOLIA_RPC_URL", DEFAULT_ETHEREUM_SEPOLIA_RPC_URL);
  const response = await fetcher(`${EXECUTOR_TESTNET_API}/v0/quote`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      srcChain: ETH_BRIDGE_SRC_WORMHOLE_CHAIN,
      dstChain: ETH_BRIDGE_DST_WORMHOLE_CHAIN,
      relayInstructions: ETH_BRIDGE_RELAY_INSTRUCTIONS,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`executor quote HTTP ${response.status}`);
  const raw: unknown = await response.json();
  const client = createPublicClient({
    chain: sepolia,
    transport: http(rpcUrl, { timeout: 8_000, retryCount: 0 }),
  });
  const messageFee = await client.readContract({
    address: ETH_SEPOLIA_WORMHOLE_CORE,
    abi: MESSAGE_FEE_ABI,
    functionName: "messageFee",
  });
  return buildEthBridgeQuote(ethWei, messageFee, raw, bridgeRecipient());
}
