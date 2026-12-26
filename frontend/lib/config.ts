/** Working name. Change it here only. */
export const APP_NAME = "Soi";

/** Demo values. Replace with the quote API response (spec section 5). */
export const RATE_SATANG_PER_USDC = 3240n; // 1 USDC = 32.40 THB
export const NETWORK_FEE_SATANG = 32n;
/** Sample market rate for the landing page in live mode, where no quote is asked for. */
export const LIVE_RATE_SATANG_PER_USDC = 3388n;
export const FEE_BPS = 40n;
export const MAX_USDC_MICRO = 5_000_000n; // contract cap: tokenAmount <= 5e6
export const QUOTE_MS = 120_000;
export const REFUND_WAIT_MS = 12_000; // 10 minutes in the real contract
