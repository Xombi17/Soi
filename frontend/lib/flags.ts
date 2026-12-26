export type QuickPayMode = "off" | "mock" | "live";

// The full `process.env.NEXT_PUBLIC_…` text is what Next replaces at build time.
const quickpay = process.env.NEXT_PUBLIC_QUICKPAY;
export const QUICKPAY: QuickPayMode = quickpay === "live" || quickpay === "off" ? quickpay : "mock";

// Bridge from Sepolia (Portal → ETH on OP Sepolia → tUSD) only needs Quick Pay live.
export const TUSD_BRIDGE = QUICKPAY === "live" && process.env.NEXT_PUBLIC_BRIDGE === "on";
