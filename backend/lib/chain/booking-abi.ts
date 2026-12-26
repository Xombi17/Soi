// The getter and event are a proposal to Piyush, not agreed yet, so only this file knows their
// shapes. @ethcm/contracts replaces it once it exists.
import { parseAbi, type ReadContractReturnType } from "viem";

export const BOOKING_ABI = parseAbi([
  "function dispute(bytes32 bookingId, string evidenceUri) payable",
  "function bookings(bytes32 bookingId) view returns (address payer, address seller, uint256 amount, uint64 serviceTime, uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash, uint256 disputeId, uint256 ruling, uint8 status)",
  "event BookingStatusChanged(bytes32 indexed bookingId, uint8 status)",
]);

export function bookingFields(result: ReadContractReturnType<typeof BOOKING_ABI, "bookings">) {
  const [, , , , , , termsHash, disputeId, ruling, status] = result;
  return { termsHash, disputeId, ruling, status };
}
