import { createMemoryStore } from "./memory";

export interface Store {
  get<T>(key: string): Promise<T | null>;
  /** `ex` is in seconds. false when `nx` is set and the key already exists. */
  set(key: string, value: unknown, options?: { nx?: boolean; ex?: number }): Promise<boolean>;
  incr(key: string): Promise<number>;
  /** Deletes only if the key still holds `token`, so a slow worker cannot drop another's lock. */
  releaseLock(key: string, token: string): Promise<void>;
}

const globals = globalThis as typeof globalThis & { ethcmStore?: Store };

export function getStore(): Store {
  // Kept on globalThis because Next dev reloads modules.
  return (globals.ethcmStore ??= createMemoryStore());
}
