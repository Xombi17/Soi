// The seller agent's only way to sign: accept(bookingId) on the booking contract, value 0, on
// Arbitrum Sepolia. No error from here carries the key.
import type { Hex } from "@ethcm/api";
import { BaseError, createPublicClient, createWalletClient, http, type Transport } from "viem";
import { arbitrumSepolia } from "viem/chains";

import { BOOKING_ABI } from "@/lib/chain/booking-abi";
import { NONCE_CLASH } from "@/lib/chain/live";
import { chainError, keyAccount } from "@/lib/chain/settings";

const RPC_TIMEOUT_MS = 5_000;
const MINE_WAIT_MS = 30_000;
const RETRY_MS = 500;
const SEND_ATTEMPTS = 3;

/**
 * `mined`: accept succeeded. `pending`: sent, not seen mined. `reverted`: mined and failed.
 * `unsent`: nothing left this server. `unknown`: the send's reply was lost.
 */
export type AcceptResult =
  | { outcome: "mined" | "pending" | "reverted"; hash: Hex; error?: Error }
  | { outcome: "unsent" | "unknown"; error: Error };

export type SellerWallet = {
  address: Hex;
  /** Never rejects. */
  accept(bookingId: Hex): Promise<AcceptResult>;
};

/** `transport` replaces the RPC in tests. */
export function createSellerWallet({
  key,
  chainId,
  contract,
  url,
  transport,
}: {
  key: string;
  chainId: number;
  contract: Hex;
  url: string;
  transport?: Transport;
}): SellerWallet {
  if (chainId !== arbitrumSepolia.id) {
    throw new Error("SELLER_AGENT_KEY is a testnet key: BOOKING_CHAIN_ID must be 421614");
  }
  const account = keyAccount(key);
  if (!account) throw new Error("SELLER_AGENT_KEY is not a valid private key");

  const rpc = transport ?? http(url, { timeout: RPC_TIMEOUT_MS, retryCount: 1 });
  const reader = createPublicClient({ chain: arbitrumSepolia, transport: rpc });
  const writer = createWalletClient({ account, chain: arbitrumSepolia, transport: rpc });

  const secret = new RegExp(key.replace(/^0x/i, ""), "gi");
  // A new error with scrubbed text only: viem's own carries the request it made.
  function safe(e: unknown): Error {
    const { name, shortMessage, details, message } = e as Partial<BaseError>;
    const text = [name, shortMessage ?? message, details].filter(Boolean).join(": ");
    return new Error(text.replace(secret, "[key]"));
  }

  return {
    address: account.address,

    async accept(bookingId) {
      const call = {
        address: contract,
        abi: BOOKING_ABI,
        functionName: "accept",
        args: [bookingId],
        account,
      } as const;

      let hash: Hex | undefined;
      let sending = false;
      try {
        if ((await reader.getChainId()) !== arbitrumSepolia.id) {
          throw chainError("the booking RPC is on another chain");
        }
        for (let attempt = 1; !hash; attempt++) {
          try {
            await reader.simulateContract(call);
            const gas = await reader.estimateContractGas({ ...call, account: account.address });
            const nonce = await reader.getTransactionCount({
              address: account.address,
              blockTag: "pending",
            });
            sending = true;
            hash = await writer.writeContract({ ...call, nonce, gas });
          } catch (e) {
            const clash = e instanceof BaseError && NONCE_CLASH.test(e.details);
            if (!clash || attempt === SEND_ATTEMPTS) throw e;
            await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
          }
        }
        const receipt = await reader.waitForTransactionReceipt({
          hash,
          checkReplacement: false,
          timeout: MINE_WAIT_MS,
        });
        return { outcome: receipt.status === "success" ? "mined" : "reverted", hash };
      } catch (e) {
        const error = safe(e);
        if (hash) return { outcome: "pending", hash, error };
        return { outcome: sending ? "unknown" : "unsent", error };
      }
    },
  };
}
