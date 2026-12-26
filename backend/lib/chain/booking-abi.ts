// Only what the backend uses of ProtectedBooking. Typed here because viem infers nothing from a JSON
// import; test/booking-abi.test.ts holds it to the ABI in @ethcm/contracts.
import { parseAbi, type ReadContractReturnType } from "viem";

export const BOOKING_ABI = parseAbi([
  "function dispute(bytes32 bookingId, string _evidenceUri) payable",
  "function bookings(bytes32 bookingId) view returns (address payer, address seller, uint256 amount, uint64 serviceTime, uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash, uint256 disputeId, uint256 ruling, uint8 status)",
  "event BookingStatusChanged(bytes32 indexed bookingId, uint8 status)",
]);

export function bookingFields(result: ReadContractReturnType<typeof BOOKING_ABI, "bookings">) {
  const [, , , , , , termsHash, disputeId, ruling, status] = result;
  return { termsHash, disputeId, ruling, status };
}
