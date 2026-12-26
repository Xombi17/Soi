import { parseAbi } from "viem";

/** Spec 3.1, only what the backend uses. @ethcm/contracts replaces this once it exists. */
export const TREASURY_ABI = parseAbi([
  "function orders(bytes32 orderId) view returns (address payer, uint256 tokenAmount, uint64 refundableAt, uint64 processingAt, uint8 status)",
  "function markProcessing(bytes32 orderId)",
  "function recordSettlement(bytes32 orderId, bytes32 transRefHash)",
  "event PaymentReceived(bytes32 indexed orderId, address indexed payer, bytes32 qrCommitment, uint256 thbSatang, uint256 tokenAmount, uint256 refundableAt)",
]);
