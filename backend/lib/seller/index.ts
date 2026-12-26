import { getChain } from "@/lib/chain";
import { rpcUrl } from "@/lib/chain/settings";
import { bookingMode } from "@/lib/env";
import { ApiException } from "@/lib/errors";
import { getBookingStore } from "@/lib/store";

import type { SellerDeps } from "./agent";
import { createSellerWallet, type SellerWallet } from "./wallet";

const globals = globalThis as typeof globalThis & { ethcmSellerWallet?: SellerWallet };

/** NOT_ALLOWED while the agent is off. Unsetting SELLER_AGENT_KEY switches it off. */
export function sellerDeps(): SellerDeps {
  const key = process.env.SELLER_AGENT_KEY;
  if (!key || bookingMode() !== "live") {
    throw new ApiException("NOT_ALLOWED", "the seller agent is off");
  }
  const { booking } = getChain();
  const wallet = (globals.ethcmSellerWallet ??= createSellerWallet({
    key,
    chainId: booking.chainId,
    contract: booking.contract,
    url: rpcUrl("ARBITRUM_RPC_URL"),
  }));
  return { booking, wallet, store: getBookingStore() };
}
