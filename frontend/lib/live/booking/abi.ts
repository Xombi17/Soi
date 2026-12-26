import { parseAbi } from "viem";

export const BOOKING_ABI = parseAbi([
  "function offer(bytes32 bookingId, address seller, uint256 amount, uint64 serviceTime, uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash)",
  "function accept(bytes32 bookingId)",
  "function release(bytes32 bookingId)",
  "function cancel(bytes32 bookingId)",
  "function dispute(bytes32 bookingId, string _evidenceUri) payable",
  "function bookings(bytes32 bookingId) view returns (address payer, address seller, uint256 amount, uint64 serviceTime, uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash, uint256 disputeId, uint256 ruling, uint8 status)",
  "function evidenceUri(bytes32 bookingId) view returns (string)",
  "function extraData() view returns (bytes)",
  "event BookingStatusChanged(bytes32 indexed bookingId, uint8 status)",
  "event Ruled(bytes32 indexed bookingId, uint256 ruling, uint256 sellerPaid, uint256 payerPaid)",
]);

/** Kleros EvidenceModule: jurors see only what it emits. */
export const EVIDENCE_ABI = parseAbi([
  "function submitEvidence(uint256 _arbitratorDisputeID, string _evidence)",
  "event Evidence(uint256 indexed _arbitratorDisputeID, address indexed _party, string _evidence)",
]);

export const COURT_ABI = parseAbi(["function arbitrationCost(bytes _extraData) view returns (uint256)"]);

/** Where Kleros jurors vote and say why. */
export const DISPUTE_KIT_ABI = parseAbi([
  "event VoteCast(uint256 indexed _coreDisputeID, address indexed _juror, uint256[] _voteIDs, uint256 indexed _choice, string _justification)",
]);
