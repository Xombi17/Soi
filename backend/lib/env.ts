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

/**
 * Off in local/preview modes until the login screens are live. Production without the setting
 * fails closed (requires a login); an explicit off is refused there.
 */
export function authRequired(): boolean {
  const raw = process.env.AUTH_REQUIRED;
  const production = process.env.VERCEL_ENV === "production";
  if (!raw) return production;
  if (raw === "off") {
    if (production) throw new Error("AUTH_REQUIRED=off is not allowed in production");
    return false;
  }
  if (raw === "on") return true;
  throw new Error("AUTH_REQUIRED must be on or off");
}

export function firebaseProjectId(): string {
  const id = process.env.FIREBASE_PROJECT_ID;
  if (!id) throw new Error("FIREBASE_PROJECT_ID must be set");
  return id;
}

/** null while off. Its own switch: it says which app is calling, `AUTH_REQUIRED` who. */
export function appCheck(): { projectNumber: string; appIds: string[] } | null {
  const raw = process.env.APP_CHECK;
  if (!raw || raw === "off") return null;
  if (raw !== "on") throw new Error("APP_CHECK must be on or off");
  const projectNumber = process.env.FIREBASE_PROJECT_NUMBER;
  if (!projectNumber) throw new Error("FIREBASE_PROJECT_NUMBER must be set");
  const appIds = (process.env.FIREBASE_APP_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (!appIds.length) throw new Error("FIREBASE_APP_IDS must be set");
  return { projectNumber, appIds };
}

/** Lets our own scripts and agent call guarded routes without a user. */
export function agentKey(): string | undefined {
  const key = process.env.AGENT_API_KEY;
  if (!key) return undefined;
  if (key.length < 32) throw new Error("AGENT_API_KEY must be at least 32 characters");
  return key;
}
