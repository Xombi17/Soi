import { chainMode } from "@/lib/env";
import { getStore } from "@/lib/store";

import { createLiveChain, type LiveChainClient } from "./live";
import { createMockChain, type MockChainClient } from "./mock";
import type { ChainClient } from "./types";

export { configuredChain, configuredTreasury } from "./live";
export type * from "./types";

const globals = globalThis as typeof globalThis & {
  ethcmMockChain?: MockChainClient;
  ethcmLiveChain?: LiveChainClient;
};

export function getLiveChain(): LiveChainClient {
  return (globals.ethcmLiveChain ??= createLiveChain());
}

export function getChain(): ChainClient {
  if (chainMode() === "live") return getLiveChain();
  // lib/store imports this file back. That is safe while neither uses the other at import time:
  // getStore is passed on, not called, and it asks here for the contract address.
  return (globals.ethcmMockChain ??= createMockChain({ store: getStore }));
}
