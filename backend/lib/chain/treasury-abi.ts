import { parseAbi } from "viem";

/**
 * Only what the backend uses. Typed here because viem infers nothing from a JSON import;
 * test/treasury-abi.test.ts holds it to the ABI in @ethcm/contracts.
 */
export const TREASURY_ABI = parseAbi([
  "function orders(bytes32 orderId) view returns (address payer, uint256 tokenAmount, uint64 refundableAt, uint64 processingAt, uint8 status)",
  "function operator() view returns (address)",
  "function quoteSigner() view returns (address)",
  "function markProcessing(bytes32 orderId)",
  "function recordSettlement(bytes32 orderId, bytes32 transRefHash)",
  "event PaymentReceived(bytes32 indexed orderId, address indexed payer, bytes32 qrCommitment, uint256 thbSatang, uint256 tokenAmount, uint256 refundableAt)",
]);
