import { getChain } from "@/lib/chain";
import { chainMode } from "@/lib/env";

import { createMemoryStore } from "./memory";
import { createRedisClient, createRedisStore } from "./redis";

export interface Store {
  get<T>(key: string): Promise<T | null>;
  /** `ex` is in seconds. false when `nx` is set and the key already exists. */
  set(key: string, value: unknown, options?: { nx?: boolean; ex?: number }): Promise<boolean>;
  incr(key: string): Promise<number>;
  /** Deletes only if the key still holds `token`, so a slow worker cannot drop another's lock. */
  releaseLock(key: string, token: string): Promise<void>;
}

const globals = globalThis as typeof globalThis & { ethcmStore?: Store };

function createStore(): Store {
  const mode = chainMode();
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url && !token) {
    // Memory is lost on restart and is per instance, so one order could be paid out twice.
    if (mode === "live") {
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

  const { chainId, contract } = getChain().treasury;
  // So mock data, another chain or a replaced contract never share order or payout keys.
  return createRedisStore(client, `${mode}:${chainId}:${contract.toLowerCase()}:`);
}

export function getStore(): Store {
  // Kept on globalThis because Next dev reloads modules.
  return (globals.ethcmStore ??= createStore());
}
