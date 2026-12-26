import type { Hex } from "@ethcm/api";
import { BOOKING_CHAIN_ID, BOOKING_USDC_ADDRESS, bookingTxUrl } from "../booking/chain.ts";
import { CHAIN_ID, txUrl, USDC_ADDRESS } from "../chain.ts";

export type Side = "optimism" | "arbitrum";

/** `domain` is Circle's number for the chain, not the chain id. */
export const SIDES = {
  optimism: { chainId: CHAIN_ID, domain: 2, usdc: USDC_ADDRESS, name: "Optimism Sepolia", txUrl, wallet: "quickpay" },
  arbitrum: { chainId: BOOKING_CHAIN_ID, domain: 3, usdc: BOOKING_USDC_ADDRESS, name: "Arbitrum Sepolia", txUrl: bookingTxUrl, wallet: "booking" },
} as const;

export const otherSide = (side: Side): Side => (side === "optimism" ? "arbitrum" : "optimism");

// Circle's CCTP V2 test contracts, at the same address on both chains.
export const TOKEN_MESSENGER: Hex = "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA";
export const MESSAGE_TRANSMITTER: Hex = "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275";
/** The fast transfer. */
export const FINALITY = 1000;
/** "cctp-forward": asks Circle to send the arrival itself and pay its gas. */
export const FORWARD_HOOK: Hex = "0x636374702d666f72776172640000000000000000000000000000000000000000";
export const CIRCLE_API = "https://iris-api-sandbox.circle.com";
