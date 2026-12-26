import { CHAIN_MODES, type ChainMode } from "@ethcm/api";

export function chainMode(): ChainMode {
  const raw = process.env.CHAIN_MODE;
  if (!raw) {
    // A deploy that lost the setting must not quietly serve mock payments.
    if (process.env.VERCEL_ENV === "production") {
      throw new Error("CHAIN_MODE must be set in production");
    }
    return "mock";
  }
  const mode = CHAIN_MODES.find((m) => m === raw);
  if (!mode) throw new Error(`CHAIN_MODE must be one of: ${CHAIN_MODES.join(", ")}`);
  return mode;
}
