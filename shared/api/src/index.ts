// Wire shapes of spec 3.3. They are frozen: a change there comes first.

export type Hex = `0x${string}`;

export const ORDER_STATUSES = ["quoted", "paid", "processing", "settled", "refunded"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const BOOKING_STATUSES = [
  "none",
  "offered",
  "accepted",
  "released",
  "disputed",
  "ruled",
  "refunded",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const ERROR_CODES = [
  "BAD_QR",
  "NOT_ALLOWED",
  "QUOTE_EXPIRED",
  "OVER_CAP",
  "TX_NOT_FOUND",
  "BUSY",
  "CHAIN_ERROR",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const CHAIN_MODES = ["mock", "live"] as const;
export type ChainMode = (typeof CHAIN_MODES)[number];

export type QuoteRequest = {
  qrPayload: string;
  /** Whole THB as a decimal string, e.g. "120.50". */
  thbAmount?: string;
  payer: Hex;
};

export type Quote = {
  orderId: Hex;
  payer: Hex;
  qrCommitment: Hex;
  /** THB × 100 as a decimal string. */
  thbSatang: string;
  /** USDC 6-decimal units as a decimal string. */
  tokenAmount: string;
  /** Unix seconds as a decimal string. */
  expiry: string;
};

export type QuoteResponse = {
  quote: Quote;
  merchant: { maskedId: string };
  rate: { thbPerUsdc: string; source: string; spreadBps: number };
  signature: Hex;
};

export type SettleRequest = {
  orderId: Hex;
  txHash: Hex;
};

export type Receipt = {
  ref: string;
  /** Display decimals, as are `usdc` and `rate`. */
  thb: string;
  usdc: string;
  rate: string;
  txHash: Hex;
  transRefHash: Hex;
};

export type SettleResponse = {
  status: OrderStatus;
  receipt?: Receipt;
};

export type OrderResponse = {
  status: OrderStatus;
  receipt?: Receipt;
};

export type BookingRequest = {
  itemRef: string;
  seller: Hex;
  /** Whole USDC as a decimal string, e.g. "2.50". */
  amountUsdc: string;
  /** Unix seconds. */
  serviceTime: number;
  acceptMinutes?: number;
  complaintMinutes?: number;
};

export type BookingResponse = {
  bookingId: Hex;
  termsHash: Hex;
  termsUri: string;
  /** Unix seconds, as is `acceptDeadline`. */
  serviceTime: number;
  acceptDeadline: number;
  /** Seconds. */
  complaintWindow: number;
};

export type BookingStatusResponse = {
  status: BookingStatus;
  disputeId?: string;
  ruling?: 0 | 1 | 2 | 3;
  /** USDC amounts in decimal units, from the mined Ruled event for this booking. */
  rulingPayout?: {
    payerPaidUsdc: string;
    sellerPaidUsdc: string;
    txHash: Hex;
  };
  txHashes: Hex[];
};

/** The terms text itself: the bytes `termsHash` covers. */
export type BookingTermsResponse = string;

export type EvidenceRequest = {
  text: string;
};

export type EvidenceResponse = {
  evidenceUri: string;
};

export type DisputeRequest = {
  evidenceUri: string;
};

export type DisputeResponse = {
  /** Wei as a decimal string, as is `tx.value`. */
  arbitrationCost: string;
  extraData: Hex;
  tx: { to: Hex; data: Hex; value: string; chainId: number };
};

export type HealthResponse = {
  ok: boolean;
  chain: number;
  contract: Hex | null;
  mode: ChainMode;
};

export type ApiError = {
  error: { code: ErrorCode; message: string };
};

export * from "./account.ts";
export * from "./activity.ts";
