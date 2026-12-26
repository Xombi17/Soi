export type QuickPayMode = "off" | "mock" | "live";
export type BookingMode = QuickPayMode;

// The full `process.env.NEXT_PUBLIC_…` text is what Next replaces at build time.
const quickpay = process.env.NEXT_PUBLIC_QUICKPAY;
export const QUICKPAY: QuickPayMode = quickpay === "live" || quickpay === "off" ? quickpay : "mock";

const booking = process.env.NEXT_PUBLIC_BOOKING;
export const BOOKING: BookingMode = booking === "live" || booking === "off" ? booking : "mock";

// Move USDC needs both modes live, and stays hidden until it is switched on.
export const BRIDGE = QUICKPAY === "live" && BOOKING === "live" && process.env.NEXT_PUBLIC_BRIDGE === "on";

// Bridge from Sepolia (Portal → ETH on OP Sepolia → tUSD) only needs Quick Pay live.
export const TUSD_BRIDGE = QUICKPAY === "live" && process.env.NEXT_PUBLIC_BRIDGE === "on";

// The service worker and the install entry.
export const PWA = process.env.NEXT_PUBLIC_PWA === "on";
