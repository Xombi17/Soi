export type QuickPayMode = "off" | "mock" | "live";

// The full `process.env.NEXT_PUBLIC_…` text is what Next replaces at build time.
const quickpay = process.env.NEXT_PUBLIC_QUICKPAY;
export const QUICKPAY: QuickPayMode = quickpay === "live" || quickpay === "off" ? quickpay : "mock";
