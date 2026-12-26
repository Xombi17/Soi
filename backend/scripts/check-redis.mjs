// Checks the Redis store against the real database, on random keys that it deletes afterwards:
//   cd backend && node --env-file=.env.local scripts/check-redis.mjs
// Its output must never hold the URL or the token, so error messages are not printed.
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

import { createRedisClient, createRedisStore } from "../lib/store/redis.ts";

function expect(condition) {
  if (!condition) throw new Error("unexpected reply");
}

let step = "settings";
let redis;
const prefix = `check:${randomUUID()}:`;
const keys = ["lock", "short", "count", "text"];

try {
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = process.env;
  expect(url && token);
  redis = createRedisClient(url, token);
  const store = createRedisStore(redis, prefix);

  step = "set nx";
  expect(await store.set("lock", "mine", { nx: true, ex: 60 }));
  expect(!(await store.set("lock", "theirs", { nx: true, ex: 60 })));
  expect((await store.get("lock")) === "mine");

  step = "lock release with a wrong token";
  await store.releaseLock("lock", "theirs");
  expect((await store.get("lock")) === "mine");

  step = "lock release with the right token";
  await store.releaseLock("lock", "mine");
  expect((await store.get("lock")) === null);

  step = "expiry";
  expect(await store.set("short", "a", { ex: 1 }));
  await sleep(2000);
  expect((await store.get("short")) === null);
  expect(await store.set("short", "b", { nx: true, ex: 60 }));

  step = "incr";
  expect(await store.set("count", 0, { nx: true, ex: 60 }));
  expect((await store.incr("count")) === 1);
  expect((await store.incr("count")) === 2);

  step = "text round trip";
  expect(await store.set("text", "123", { ex: 60 }));
  expect((await store.get("text")) === "123");

  step = "cleanup";
  await redis.del(...keys.map((key) => prefix + key));
  console.log("ok");
} catch (error) {
  // Only the error's kind: its message can quote the URL.
  const kind = [error?.name, error?.cause?.code].filter(Boolean).join(" ");
  console.log(`FAIL at ${step}: ${kind}`);
  process.exitCode = 1;
  if (step !== "settings") {
    await redis?.del(...keys.map((key) => prefix + key)).catch(() => {});
  }
}
