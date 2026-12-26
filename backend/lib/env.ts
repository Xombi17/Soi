import { CHAIN_MODES, type ChainMode } from "@ethcm/api";

export function chainMode(): ChainMode {
  const raw = process.env.CHAIN_MODE;
  if (!raw) return "mock";
  const mode = CHAIN_MODES.find((m) => m === raw);
  if (!mode) throw new Error(`CHAIN_MODE must be one of: ${CHAIN_MODES.join(", ")}`);
  return mode;
}
