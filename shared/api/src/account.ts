// Accounts are not part of spec 3.3, so their codes stay out of its frozen list.

import type { ErrorCode } from "./index.ts";

export const ACCOUNT_ERROR_CODES = [
  "UNAUTHENTICATED",
  "EMAIL_NOT_VERIFIED",
  "INVALID_ACCOUNT",
  "APP_NOT_VERIFIED",
] as const;
export type AccountErrorCode = (typeof ACCOUNT_ERROR_CODES)[number];

export const TRAVELLER_OUTCOMES = ["approved", "pending", "expired", "mismatch"] as const;
export type TravellerOutcome = (typeof TRAVELLER_OUTCOMES)[number];

export type Account = {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  /** The phone reports the outcome, so it proves nothing. `checkedAt` is unix seconds. */
  travellerCheck: { outcome: TravellerOutcome; checkedAt: number; simulated: true } | null;
  /** Unix seconds. */
  createdAt: number;
};

export type UpdateAccountRequest = {
  name: string;
};

export type TravellerCheckRequest = {
  outcome: TravellerOutcome;
};

export type AccountApiError = {
  error: { code: AccountErrorCode | ErrorCode; message: string };
};
