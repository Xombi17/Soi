import { unixNow } from "@/lib/time";

import type { Store } from "./index";

type Entry = { json: string; expiresAt: number | null };

/** `now` returns unix seconds. */
export function createMemoryStore({ now = unixNow }: { now?: () => number } = {}): Store {
  const entries = new Map<string, Entry>();

  function live(key: string): Entry | undefined {
    const entry = entries.get(key);
    if (entry && entry.expiresAt !== null && now() >= entry.expiresAt) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  }

  return {
    async get<T>(key: string) {
      const entry = live(key);
      // Parsed on every read, as with Redis: callers never share an object with the store.
      return entry ? (JSON.parse(entry.json) as T) : null;
    },

    async set(key, value, { nx, ex } = {}) {
      if (nx && live(key)) return false;
      entries.set(key, { json: JSON.stringify(value), expiresAt: ex ? now() + ex : null });
      return true;
    },

    async incr(key) {
      const entry = live(key);
      const value = (entry ? Number(JSON.parse(entry.json)) : 0) + 1;
      if (!Number.isSafeInteger(value)) throw new Error("value is not an integer");
      entries.set(key, { json: JSON.stringify(value), expiresAt: entry?.expiresAt ?? null });
      return value;
    },

    async del(key) {
      entries.delete(key);
    },

    async releaseLock(key, token) {
      const entry = live(key);
      if (entry && JSON.parse(entry.json) === token) entries.delete(key);
    },
  };
}
