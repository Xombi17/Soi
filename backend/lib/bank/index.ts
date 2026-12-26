import { BANK_MODES, BANK_PROVIDERS, type BankMode, type BankProvider, type BankRail } from "./types";
import { createKBankRail } from "./kbank";
import { createScbRail } from "./scb";
import { createSimulatedBankRail } from "./simulated";

export type * from "./types";
export { createKBankRail, createScbRail, createSimulatedBankRail };

export const KBANK_SANDBOX_URL = "https://openapi-sandbox.kasikornbank.com";
export const SCB_SANDBOX_URL = "https://api-sandbox.partners.scb/partners/sandbox";

// Published by KBank on its API portal's "Try API" page for sandbox testing, not a secret.
export const KBANK_PUBLIC_SANDBOX_KEY = "a2FzaWtvcm5iYW5rdXNlcg==";
export const KBANK_PUBLIC_SANDBOX_SECRET = "a2FzaWtvcm5iYW5rcGFzc3dvcmQ=";

function parse<T extends string>(name: string, raw: string | undefined, allowed: readonly T[], fallback: T): T {
  if (!raw) return fallback;
  const value = allowed.find((entry) => entry === raw);
  if (!value) throw new Error(`${name} must be one of: ${allowed.join(", ")}`);
  return value;
}

export function bankMode(): BankMode {
  return parse("BANK_MODE", process.env.BANK_MODE, BANK_MODES, "simulated");
}

export function bankProvider(): BankProvider {
  return parse("BANK_PROVIDER", process.env.BANK_PROVIDER, BANK_PROVIDERS, "simulated");
}

export function createBankRail(options: { fetch?: typeof fetch } = {}): BankRail {
  const mode = bankMode();
  if (mode === "simulated") return createSimulatedBankRail("simulated");

  const provider = bankProvider();
  if (provider === "simulated") return createSimulatedBankRail("sandbox");
  if (provider === "kbank") {
    return createKBankRail({
      baseUrl: process.env.KBANK_BASE_URL || KBANK_SANDBOX_URL,
      consumerKey: process.env.KBANK_CONSUMER_KEY || KBANK_PUBLIC_SANDBOX_KEY,
      consumerSecret: process.env.KBANK_CONSUMER_SECRET || KBANK_PUBLIC_SANDBOX_SECRET,
      fetch: options.fetch,
    });
  }
  return createScbRail({
    baseUrl: process.env.SCB_BASE_URL || SCB_SANDBOX_URL,
    apiKey: process.env.SCB_API_KEY,
    apiSecret: process.env.SCB_API_SECRET,
    fetch: options.fetch,
  });
}

const globals = globalThis as typeof globalThis & { ethcmBankRail?: BankRail };

export function getBankRail(): BankRail {
  // Settings are read once per process, as the chain settings are.
  return (globals.ethcmBankRail ??= createBankRail());
}
