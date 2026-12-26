import { pad, parseAbi } from "viem";
import type { Hex } from "@ethcm/api";
import { USDC_ABI } from "../abi.ts";
import type { Call } from "../booking/calls.ts";
import { FINALITY, FORWARD_HOOK, MESSAGE_TRANSMITTER, SIDES, TOKEN_MESSENGER, otherSide, type Side } from "./routes.ts";

export const BRIDGE_ABI = parseAbi([
  "function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)",
  "function receiveMessage(bytes message, bytes attestation) returns (bool)",
  "function usedNonces(bytes32 nonce) view returns (uint256)",
  "event DepositForBurn(address indexed burnToken, uint256 amount, address indexed depositor, bytes32 mintRecipient, uint32 destinationDomain, bytes32 destinationTokenMessenger, bytes32 destinationCaller, uint256 maxFee, uint32 indexed minFinalityThreshold, bytes hookData)",
]);

const ANY_CALLER = `0x${"0".repeat(64)}` as const;

export const approveCall = (from: Side, amount: bigint): Call =>
  ({ chainId: SIDES[from].chainId, address: SIDES[from].usdc, abi: USDC_ABI, functionName: "approve", args: [TOKEN_MESSENGER, amount] });

/** The USDC can only arrive at the sender's own address. */
export const sendCall = ({ owner, from, amount, maxFee }: { owner: Hex; from: Side; amount: bigint; maxFee: bigint }): Call => ({
  chainId: SIDES[from].chainId,
  address: TOKEN_MESSENGER,
  abi: BRIDGE_ABI,
  functionName: "depositForBurnWithHook",
  args: [amount, SIDES[otherSide(from)].domain, pad(owner), SIDES[from].usdc, ANY_CALLER, maxFee, FINALITY, FORWARD_HOOK],
});

export const receiveCall = (to: Side, message: Hex, attestation: Hex): Call =>
  ({ chainId: SIDES[to].chainId, address: MESSAGE_TRANSMITTER, abi: BRIDGE_ABI, functionName: "receiveMessage", args: [message, attestation] });
