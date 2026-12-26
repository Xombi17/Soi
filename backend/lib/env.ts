import { CHAIN_MODES, type ChainMode } from "@ethcm/api";

function parseMode(name: string, raw: string): ChainMode {
  const mode = CHAIN_MODES.find((m) => m === raw);
  if (!mode) throw new Error(`${name} must be one of: ${CHAIN_MODES.join(", ")}`);
  return mode;
}

export function chainMode(): ChainMode {
  const raw = process.env.CHAIN_MODE;
  if (!raw) {
    // A deploy that lost the setting must not quietly serve mock payments.
    if (process.env.VERCEL_ENV === "production") {
      throw new Error("CHAIN_MODE must be set in production");
    }
    return "mock";
  }
  return parseMode("CHAIN_MODE", raw);
}

/** Booking has its own switch: it needs no treasury contract, so it can go live first. */
export function bookingMode(): ChainMode {
  const raw = process.env.BOOKING_MODE;
  return raw ? parseMode("BOOKING_MODE", raw) : chainMode();
}
