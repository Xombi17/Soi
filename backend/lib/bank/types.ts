import type { Hex } from "@ethcm/api";

export const BANK_PROVIDERS = ["simulated", "kbank", "scb"] as const;
export type BankProvider = (typeof BANK_PROVIDERS)[number];

export const BANK_MODES = ["simulated", "sandbox"] as const;
export type BankMode = (typeof BANK_MODES)[number];

export type BankHealth = {
  ok: boolean;
  provider: BankProvider;
  mode: BankMode;
  detail?: string;
};

export type SlipVerificationRequest = {
  sendingBank: string;
  transRef: string;
  /** When set, the result says whether the slip amount matches. */
  expectedSatang?: bigint;
};

export type SlipVerification = {
  verified: boolean;
  provider: BankProvider;
  mode: BankMode;
  sendingBank: string;
  transRef: string;
  /** Display decimal string, e.g. "1.00". */
  amountThb: string;
  /** THB x 100 as a decimal string. */
  amountSatang: string;
  /** Bank currency code: 764 is THB. */
  currency: string;
  transDate?: string;
  transTime?: string;
  senderName?: string;
  receiverName?: string;
  amountMatches?: boolean;
  /** No money moves on a verification, in either mode. */
  sandbox: true;
  message: string;
};

export type PayoutRequest = {
  orderId: Hex;
  /** The ledger's DEMO- reference; the payout is simulated in every provider. */
  demoRef: string;
};

export type PayoutResult = {
  provider: BankProvider;
  mode: BankMode;
  ref: string;
  status: "simulated";
  simulated: true;
  message: "SIMULATED: no money was sent";
};

export interface BankRail {
  readonly provider: BankProvider;
  readonly mode: BankMode;
  health(): Promise<BankHealth>;
  verifySlip(input: SlipVerificationRequest): Promise<SlipVerification>;
  createPayout(input: PayoutRequest): Promise<PayoutResult>;
}
