import {
  hashTypedData,
  keccak256,
  recoverTypedDataAddress,
  stringToHex,
  type Address,
  type Hex,
} from "viem";

export const PROMPTPAY_DOMAIN_NAME = "PromptPayTreasury" as const;
export const PROMPTPAY_DOMAIN_VERSION = "1" as const;

export const QUOTE_TYPE_STRING =
  "Quote(bytes32 orderId,address payer,bytes32 qrCommitment,uint256 thbSatang,uint256 tokenAmount,uint256 expiry)" as const;

export const QUOTE_TYPEHASH = keccak256(stringToHex(QUOTE_TYPE_STRING));

export const QUOTE_TYPE = {
  Quote: [
    { name: "orderId", type: "bytes32" },
    { name: "payer", type: "address" },
    { name: "qrCommitment", type: "bytes32" },
    { name: "thbSatang", type: "uint256" },
    { name: "tokenAmount", type: "uint256" },
    { name: "expiry", type: "uint256" },
  ],
} as const;

export interface PromptPayQuote {
  orderId: Hex;
  payer: Address;
  qrCommitment: Hex;
  thbSatang: bigint;
  tokenAmount: bigint;
  expiry: bigint;
}

export function promptPayDomain(chainId: number, verifyingContract: Address) {
  return {
    name: PROMPTPAY_DOMAIN_NAME,
    version: PROMPTPAY_DOMAIN_VERSION,
    chainId,
    verifyingContract,
  } as const;
}

export function quoteTypedData(chainId: number, verifyingContract: Address, quote: PromptPayQuote) {
  return {
    domain: promptPayDomain(chainId, verifyingContract),
    types: QUOTE_TYPE,
    primaryType: "Quote" as const,
    message: quote,
  };
}

export function hashQuoteTypedData(chainId: number, verifyingContract: Address, quote: PromptPayQuote): Hex {
  return hashTypedData(quoteTypedData(chainId, verifyingContract, quote));
}

export async function recoverQuoteSigner(
  chainId: number,
  verifyingContract: Address,
  quote: PromptPayQuote,
  signature: Hex,
): Promise<Address> {
  return recoverTypedDataAddress({
    ...quoteTypedData(chainId, verifyingContract, quote),
    signature,
  });
}
