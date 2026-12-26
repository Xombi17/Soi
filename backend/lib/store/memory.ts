import { unixNow } from "@/lib/time";

import type { Store } from "./index";

type Entry = { json: string; expiresAt: number | null };

/** `now` returns unix seconds. */
export function createMemoryStore({ now = unixNow }: { now?: () => number } = {}): Store {
  const entries = new Map<string, Entry>();
  const lists = new Map<string, string[]>();

  function live(key: string): Entry | undefined {
    const entry = entries.get(key);
    if (entry && entry.expiresAt !== null && now() >= entry.expiresAt) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  }

  function bounds(length: number, start: number, stop: number): [number, number] {
    const from = start < 0 ? Math.max(0, length + start) : start;
    const to = stop < 0 ? length + stop : stop;
    return [from, Math.min(length - 1, to)];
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
      lists.delete(key);
    },

    async releaseLock(key, token) {
      const entry = live(key);
      if (entry && JSON.parse(entry.json) === token) entries.delete(key);
    },

    async lpush(key, value) {
      const list = lists.get(key) ?? [];
      list.unshift(JSON.stringify(value));
      lists.set(key, list);
      return list.length;
    },

    async lrange<T>(key: string, start: number, stop: number): Promise<T[]> {
      const list = lists.get(key) ?? [];
      const [from, to] = bounds(list.length, start, stop);
      if (from > to) return [];
      return list.slice(from, to + 1).map((item) => JSON.parse(item) as T);
    },

    async ltrim(key, start, stop) {
      const list = lists.get(key);
      if (!list) return;
      const [from, to] = bounds(list.length, start, stop);
      const kept = from > to ? [] : list.slice(from, to + 1);
      if (kept.length === 0) lists.delete(key);
      else lists.set(key, kept);
    },
  };
}
