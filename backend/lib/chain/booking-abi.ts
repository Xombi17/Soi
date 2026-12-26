// Only what the backend uses of ProtectedBooking. Typed here because viem infers nothing from a JSON
// import; test/booking-abi.test.ts holds it to the ABI in @ethcm/contracts.
import { parseAbi, type ReadContractReturnType } from "viem";

export const BOOKING_ABI = parseAbi([
  "function dispute(bytes32 bookingId, string _evidenceUri) payable",
  "function accept(bytes32 bookingId)",
  "function bookings(bytes32 bookingId) view returns (address payer, address seller, uint256 amount, uint64 serviceTime, uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash, uint256 disputeId, uint256 ruling, uint8 status)",
  "event BookingStatusChanged(bytes32 indexed bookingId, uint8 status)",
  "event Ruled(bytes32 indexed bookingId, uint256 ruling, uint256 sellerPaid, uint256 payerPaid)",
]);

export function bookingFields(result: ReadContractReturnType<typeof BOOKING_ABI, "bookings">) {
  const [payer, seller, amount, serviceTime, acceptDeadline, complaintWindow, termsHash, ...rest] =
    result;
  const [disputeId, ruling, status] = rest;
  return {
    payer,
    seller,
    amount,
    serviceTime,
    acceptDeadline,
    complaintWindow,
    termsHash,
    disputeId,
    ruling,
    status,
  };
}
