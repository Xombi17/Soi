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

/** Off until the login screens are live: switched on earlier, the site could not quote or book. */
export function authRequired(): boolean {
  const raw = process.env.AUTH_REQUIRED;
  if (!raw || raw === "off") return false;
  if (raw === "on") return true;
  throw new Error("AUTH_REQUIRED must be on or off");
}

export function firebaseProjectId(): string {
  const id = process.env.FIREBASE_PROJECT_ID;
  if (!id) throw new Error("FIREBASE_PROJECT_ID must be set");
  return id;
}

/** Lets our own scripts and agent call guarded routes without a user. */
export function agentKey(): string | undefined {
  const key = process.env.AGENT_API_KEY;
  if (!key) return undefined;
  if (key.length < 32) throw new Error("AGENT_API_KEY must be at least 32 characters");
  return key;
}
