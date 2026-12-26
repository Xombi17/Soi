export type QuickPayMode = "off" | "mock" | "live";
export type BookingMode = QuickPayMode;

// The full `process.env.NEXT_PUBLIC_…` text is what Next replaces at build time.
const quickpay = process.env.NEXT_PUBLIC_QUICKPAY;
export const QUICKPAY: QuickPayMode = quickpay === "live" || quickpay === "off" ? quickpay : "mock";

const booking = process.env.NEXT_PUBLIC_BOOKING;
export const BOOKING: BookingMode = booking === "live" || booking === "off" ? booking : "mock";

// Bridge & Convert (Ethereum Sepolia ETH → OP Sepolia tUSD via Wormhole) only needs Quick Pay live.
export const TUSD_BRIDGE = QUICKPAY === "live" && process.env.NEXT_PUBLIC_BRIDGE === "on";
