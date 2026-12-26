import { chainMode } from "@/lib/env";
import { ApiException } from "@/lib/errors";

import { createMockChain, type MockChainClient } from "./mock";
import type { ChainClient } from "./types";

export type * from "./types";

const globals = globalThis as typeof globalThis & { ethcmMockChain?: MockChainClient };

export function getChain(): ChainClient {
  if (chainMode() === "live") {
    throw new ApiException("CHAIN_ERROR", "live chain client is not implemented yet");
  }
  // Kept on globalThis because Next dev reloads modules, which would drop every order.
  return (globals.ethcmMockChain ??= createMockChain());
}
