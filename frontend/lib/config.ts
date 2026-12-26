/** Working name. Change it here only. */
export const APP_NAME = "PayFi";

/** Demo values. Replace with the quote API response (spec section 5). */
export const RATE_SATANG_PER_USDC = 3240n; // 1 USDC = 32.40 THB
export const NETWORK_FEE_SATANG = 32n;
export const MAX_USDC_MICRO = 5_000_000n; // contract cap: tokenAmount <= 5e6
export const QUOTE_MS = 120_000;
export const REFUND_WAIT_MS = 12_000; // 10 minutes in the real contract
