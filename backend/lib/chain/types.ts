import type { BookingStatus, ChainMode, Hex } from "@ethcm/api";

export type ChainOrderStatus = "none" | "paid" | "processing" | "settled" | "refunded";

export type ChainOrder = {
  payer: Hex;
  tokenAmount: bigint;
  /** Unix seconds, as is `processingAt`. 0 means not set. */
  refundableAt: number;
  processingAt: number;
  status: ChainOrderStatus;
};

export type ExpectedPayment = {
  orderId: Hex;
  payer: Hex;
  qrCommitment: Hex;
  thbSatang: bigint;
  tokenAmount: bigint;
};

export interface TreasuryClient {
  readonly chainId: number;
  readonly contract: Hex;
  /** Throws TX_NOT_FOUND when the receipt is missing or does not match. Safe to repeat. */
  verifyPayment(txHash: Hex, expected: ExpectedPayment): Promise<void>;
  getOrder(orderId: Hex): Promise<ChainOrder>;
  /** The same order on the contract used before the current one, so old receipts stay readable. */
  getPastOrder?(orderId: Hex): Promise<ChainOrder>;
  /** Both writes resolve only once mined, and throw CHAIN_ERROR if they revert. */
  markProcessing(orderId: Hex): Promise<Hex>;
  recordSettlement(orderId: Hex, transRefHash: Hex): Promise<Hex>;
}

export type ChainBooking = {
  status: BookingStatus;
  payer?: Hex;
  disputeId?: bigint;
  ruling?: number;
  rulingPayout?: { payerPaid: bigint; sellerPaid: bigint; txHash: Hex };
  /** The mock leaves it out: nothing is offered there. Live always sets it, zero for status none. */
  termsHash?: Hex;
  txHashes: Hex[];
};

/** The booking as the contract holds it, all zero for status none. */
export type ChainOffer = {
  status: BookingStatus;
  seller: Hex;
  amount: bigint;
  serviceTime: bigint;
  acceptDeadline: bigint;
  complaintWindow: bigint;
  termsHash: Hex;
  /** Time of the latest block, unix seconds. */
  chainTime: bigint;
};

export interface BookingClient {
  readonly chainId: number;
  readonly contract: Hex;
  getBooking(id: Hex, options?: { includeTxHashes?: boolean }): Promise<ChainBooking>;
  getOffer(id: Hex): Promise<ChainOffer>;
  arbitrationCost(extraData: Hex): Promise<bigint>;
}

export interface ChainClient {
  readonly mode: ChainMode;
  readonly treasury: TreasuryClient;
  readonly booking: BookingClient;
}
