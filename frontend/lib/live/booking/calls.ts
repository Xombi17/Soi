import type { Abi } from "viem";
import type { Hex } from "@ethcm/api";
import { USDC_ABI } from "../abi.ts";
import type { CHAIN_ID, ETH_SEPOLIA_CHAIN_ID } from "../chain.ts";
import { BOOKING_ABI, EVIDENCE_ABI } from "./abi.ts";
import { BOOKING_ADDRESS, BOOKING_CHAIN_ID, BOOKING_USDC_ADDRESS, EVIDENCE_ADDRESS } from "./chain.ts";
import type { StoredBooking } from "./store.ts";

/** One transaction, as `useAction().run` takes it. */
export type Call = {
  chainId: typeof BOOKING_CHAIN_ID | typeof CHAIN_ID | typeof ETH_SEPOLIA_CHAIN_ID;
  address: Hex;
  abi: Abi;
  functionName: string;
  args: readonly unknown[];
  value?: bigint;
};

const onBooking = (functionName: string, args: readonly unknown[]): Call =>
  ({ chainId: BOOKING_CHAIN_ID, address: BOOKING_ADDRESS, abi: BOOKING_ABI, functionName, args });

export const approveCall = (amount: bigint): Call =>
  ({ chainId: BOOKING_CHAIN_ID, address: BOOKING_USDC_ADDRESS, abi: USDC_ABI, functionName: "approve", args: [BOOKING_ADDRESS, amount] });
export const offerCall = (b: Omit<StoredBooking, "item" | "createdAt">): Call =>
  onBooking("offer", [b.id, b.seller, b.amount, b.serviceTime, b.acceptDeadline, b.complaintWindow, b.termsHash]);
export const acceptCall = (id: Hex) => onBooking("accept", [id]);
export const releaseCall = (id: Hex) => onBooking("release", [id]);
export const cancelCall = (id: Hex) => onBooking("cancel", [id]);
/** Only through `checkDispute`, which holds the fee to the chain's. */
export const disputeCall = (id: Hex, evidenceUri: string, fee: bigint): Call => ({ ...onBooking("dispute", [id, evidenceUri]), value: fee });
export const evidenceCall = (disputeId: bigint, text: string): Call =>
  ({ chainId: BOOKING_CHAIN_ID, address: EVIDENCE_ADDRESS, abi: EVIDENCE_ABI, functionName: "submitEvidence", args: [disputeId, text] });
