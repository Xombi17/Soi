// scripts/check-redis.mjs imports this file straight into Node, so it must not use `@/` paths.
import { Redis } from "@upstash/redis";

import type { Store } from "./index";

const TIMEOUT_MS = 5000;

export const RELEASE_LOCK_SCRIPT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

export function createRedisClient(url: string, token: string): Redis {
  return new Redis({
    url,
    token,
    // Otherwise stored text such as "123" or '{"a":1}' comes back as a number or an object.
    automaticDeserialization: false,
    // A function, so each command gets its own deadline, retries included.
    signal: () => AbortSignal.timeout(TIMEOUT_MS),
  });
}

export function createRedisStore(
  redis: Pick<Redis, "get" | "set" | "incr" | "del" | "eval" | "lpush" | "lrange" | "ltrim">,
  prefix: string,
): Store {
  return {
    async get<T>(key: string) {
      const json = await redis.get<string>(prefix + key);
      return json === null ? null : (JSON.parse(json) as T);
    },

    async set(key, value, { nx, ex } = {}) {
      const expiry = ex ? { ex } : {};
      const options = nx ? { ...expiry, nx: true as const } : expiry;
      return (await redis.set(prefix + key, JSON.stringify(value), options)) === "OK";
    },

    async incr(key) {
      return redis.incr(prefix + key);
    },

    async del(key) {
      await redis.del(prefix + key);
    },

    async releaseLock(key, token) {
      await redis.eval(RELEASE_LOCK_SCRIPT, [prefix + key], [JSON.stringify(token)]);
    },

    async lpush(key, value) {
      return await redis.lpush(prefix + key, JSON.stringify(value));
    },

    async lrange<T>(key: string, start: number, stop: number): Promise<T[]> {
      const items = await redis.lrange<string>(prefix + key, start, stop);
      return items.map((item) => JSON.parse(String(item)) as T);
    },

    async ltrim(key, start, stop) {
      await redis.ltrim(prefix + key, start, stop);
    },
  };
}
