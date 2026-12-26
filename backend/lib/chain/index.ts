import { bookingMode, chainMode } from "@/lib/env";
import { getStore } from "@/lib/store";

import { createLiveBooking } from "./booking-live";
import { createLiveChain, type LiveChainClient } from "./live";
import { createMockChain, type MockChainClient } from "./mock";
import type { BookingClient, ChainClient } from "./types";

export { configuredChain, configuredTreasury } from "./live";
export type * from "./types";

const globals = globalThis as typeof globalThis & {
  ethcmMockChain?: MockChainClient;
  ethcmLiveChain?: LiveChainClient;
  ethcmLiveBooking?: BookingClient;
};

export function getLiveChain(): LiveChainClient {
  return (globals.ethcmLiveChain ??= createLiveChain());
}

function getMockChain(): MockChainClient {
  // lib/store imports this file back. That is safe while neither uses the other at import time:
  // getStore is passed on, not called, and it asks here for the contract address.
  return (globals.ethcmMockChain ??= createMockChain({ store: getStore }));
}

export function getChain(): ChainClient {
  const mode = chainMode();
  const booking = bookingMode();
  if (mode === "mock" && booking === "mock") return getMockChain();

  const { treasury } = mode === "live" ? getLiveChain() : getMockChain();
  return {
    mode,
    treasury,
    // A getter, so Quick Pay runs without any booking setting: only a booking route reads this.
    get booking() {
      return booking === "live"
        ? (globals.ethcmLiveBooking ??= createLiveBooking())
        : getMockChain().booking;
    },
  };
}
