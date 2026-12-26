import { chainMode } from "@/lib/env";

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
  // Kept on globalThis because Next dev reloads modules, which would drop every order.
  return (globals.ethcmMockChain ??= createMockChain());
}
