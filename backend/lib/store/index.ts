import { getChain } from "@/lib/chain";
import { bookingMode, chainMode, firebaseProjectId } from "@/lib/env";

import { createMemoryStore } from "./memory";
import { createRedisClient, createRedisStore } from "./redis";

export interface Store {
  get<T>(key: string): Promise<T | null>;
  /** `ex` is in seconds. false when `nx` is set and the key already exists. */
  set(key: string, value: unknown, options?: { nx?: boolean; ex?: number }): Promise<boolean>;
  incr(key: string): Promise<number>;
  del(key: string): Promise<void>;
  /** Deletes only if the key still holds `token`, so a slow worker cannot drop another's lock. */
  releaseLock(key: string, token: string): Promise<void>;
  /** Prepends a JSON value to a list and returns its length. */
  lpush(key: string, value: unknown): Promise<number>;
  /** Reads a list range (Redis semantics; `stop` may be negative). */
  lrange<T>(key: string, start: number, stop: number): Promise<T[]>;
  /** Trims a list to an inclusive range (Redis semantics; `stop` may be negative). */
  ltrim(key: string, start: number, stop: number): Promise<void>;
}

const globals = globalThis as typeof globalThis & {
  ethcmStore?: Store;
  ethcmBookingStore?: Store;
  ethcmAccountStore?: Store;
};

/** `prefix` runs only for Redis, after the settings are checked. */
function createStore(prefix: () => string): Store {
  // Both first, so a production deploy that lost CHAIN_MODE fails whatever BOOKING_MODE says.
  const live = [chainMode(), bookingMode()].includes("live");
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url && !token) {
    // Memory is lost on restart and is per instance, so one order could be paid out twice.
    if (live) {
      throw new Error("live mode needs UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN");
    }
    return createMemoryStore();
  }
  if (!url || !token) {
    throw new Error("set both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, or neither");
  }

  let client;
  try {
    client = createRedisClient(url, token);
  } catch {
    // The SDK's message quotes the value, which may be a redis:// string with a password in it.
    throw new Error("UPSTASH_REDIS_REST_URL is not a valid https URL");
  }

  return createRedisStore(client, prefix());
}

/**
 * The tUSD treasury took over from the USDC one on 27 Dec 2026 and goes on with its records: older
 * receipts, bridge requests and the DEMO- count. Order ids are random, so the two never clash.
 */
const SAME_RECORDS: Record<string, string> = {
  "0x023cb527983155e6cc88e36063fdfeef32ced9e3": "0x2060b2bf9bb9b98edb35ec757ff936139fc715e0",
};

export function getStore(): Store {
  // Kept on globalThis because Next dev reloads modules.
  return (globals.ethcmStore ??= createStore(() => {
    const { chainId, contract } = getChain().treasury;
    // So mock data, another chain or a replaced contract never share order or payout keys.
    const address = contract.toLowerCase();
    return `${chainMode()}:${chainId}:${SAME_RECORDS[address] ?? address}:`;
  }));
}

/** Terms and evidence. */
export function getBookingStore(): Store {
  // No chain or contract here: booking ids are random 32 bytes, and links already on chain must
  // open after a contract is replaced.
  return (globals.ethcmBookingStore ??= createStore(() => `${bookingMode()}:shared:`));
}

/** Profiles. No chain or contract here either: an account outlives both. */
export function getAccountStore(): Store {
  return (globals.ethcmAccountStore ??= createStore(() => `accounts:${firebaseProjectId()}:`));
}
