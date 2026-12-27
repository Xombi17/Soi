import { parseAbi } from "viem";

export const TREASURY_ABI = parseAbi([
  "struct Quote { bytes32 orderId; address payer; bytes32 qrCommitment; uint256 thbSatang; uint256 tokenAmount; uint256 expiry; }",
  "struct Permit { uint256 deadline; uint8 v; bytes32 r; bytes32 s; }",
  "function payPromptPay(Quote q, bytes sig, Permit p)",
  "function refund(bytes32 orderId)",
  "function orders(bytes32 orderId) view returns (address payer, uint256 tokenAmount, uint64 refundableAt, uint64 processingAt, uint8 status)",
  "function processingTimeout() view returns (uint64)",
  "event PaymentReceived(bytes32 indexed orderId, address indexed payer, bytes32 qrCommitment, uint256 thbSatang, uint256 tokenAmount, uint256 refundableAt)",
  "error EnforcedPause()",
]);

export const TUSD_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

/** ERC-20 calls only; the name predates the tUSD switch and old booking imports still use it. */
export const USDC_ABI = TUSD_ABI;
