import { afterEach, describe, expect, it, vi } from "vitest";

import { getStore, type Store } from "@/lib/store";
import { createMemoryStore } from "@/lib/store/memory";
import { createRedisClient, createRedisStore } from "@/lib/store/redis";

import { createFakeUpstash } from "./fake-upstash";

type Clock = { t: number };

const stores: [string, (clock: Clock) => Store][] = [
  ["memory store", (clock) => createMemoryStore({ now: () => clock.t })],
  [
    "redis store",
    (clock) => {
      vi.stubGlobal("fetch", createFakeUpstash(() => clock.t).fetch);
      return createRedisStore(createRedisClient("https://fake.invalid", "token"), "test:");
    },
  ],
];

describe.each(stores)("%s", (_, create) => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function setup() {
    const clock = { t: 1000 };
    return { clock, store: create(clock) };
  }

  it("lets one of many racing nx writes win", async () => {
    const { store } = setup();
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => store.set("k", i, { nx: true })),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await store.get("k")).toBe(0);
  });

  it("has nothing under an unused key", async () => {
    const { store } = setup();
    expect(await store.get("k")).toBeNull();
  });

  it.each([
    "123",
    "true",
    "null",
    "",
    "OK",
    '{"a":1}',
    "[1,2]",
    '"quoted"',
    "12345678901234567890",
    "ภาษาไทย\nsecond line",
  ])("gives back the string %j as it was stored", async (text) => {
    const { store } = setup();
    await store.set("k", text);
    expect(await store.get("k")).toBe(text);
  });

  it("gives back numbers, booleans and objects with their types", async () => {
    const { store } = setup();
    for (const value of [7, false, { list: [1, "2"] }]) {
      await store.set("k", value);
      expect(await store.get("k")).toEqual(value);
    }
  });

  it("expires a key, after which nx wins again", async () => {
    const { store, clock } = setup();
    await store.set("k", "a", { ex: 10 });
    clock.t += 9;
    expect(await store.set("k", "b", { nx: true })).toBe(false);
    expect(await store.get("k")).toBe("a");
    clock.t += 1;
    expect(await store.get("k")).toBeNull();
    expect(await store.set("k", "b", { nx: true })).toBe(true);
  });

  it("releases a lock only for its own token", async () => {
    const { store } = setup();
    await store.set("lock", "mine", { nx: true, ex: 150 });
    await store.releaseLock("lock", "someone-else");
    expect(await store.get("lock")).toBe("mine");
    await store.releaseLock("lock", "mine");
    expect(await store.get("lock")).toBeNull();
  });

  it("deletes a key, after which nx wins again", async () => {
    const { store } = setup();
    await store.set("k", "a");
    await store.set("other", "b");
    await store.del("k");
    await store.del("never-set");
    expect(await store.get("k")).toBeNull();
    expect(await store.get("other")).toBe("b");
    expect(await store.set("k", "c", { nx: true })).toBe(true);
  });

  it("counts up from 1", async () => {
    const { store } = setup();
    expect(await store.incr("n")).toBe(1);
    expect(await store.incr("n")).toBe(2);
    expect(await store.get("n")).toBe(2);
  });

  it("counts on from a stored 0, keeping its expiry", async () => {
    const { store, clock } = setup();
    await store.set("n", 0, { nx: true, ex: 10 });
    expect(await store.incr("n")).toBe(1);
    clock.t += 10;
    expect(await store.get("n")).toBeNull();
  });

  it("hands out copies", async () => {
    const { store } = setup();
    const value = { list: [1] };
    await store.set("k", value);
    value.list.push(2);
    const read = await store.get<typeof value>("k");
    read!.list.push(3);
    expect(await store.get("k")).toEqual({ list: [1] });
  });

  it("pushes, ranges and trims JSON lists from the head", async () => {
    const { store } = setup();
    expect(await store.lrange("events", 0, -1)).toEqual([]);
    expect(await store.lpush("events", { id: 1 })).toBe(1);
    expect(await store.lpush("events", { id: 2 })).toBe(2);
    expect(await store.lpush("events", { id: 3 })).toBe(3);
    expect(await store.lrange("events", 0, -1)).toEqual([{ id: 3 }, { id: 2 }, { id: 1 }]);
    expect(await store.lrange("events", 0, 1)).toEqual([{ id: 3 }, { id: 2 }]);
    await store.ltrim("events", 0, 1);
    expect(await store.lrange("events", 0, -1)).toEqual([{ id: 3 }, { id: 2 }]);
    await store.ltrim("events", 0, 0);
    expect(await store.lrange("events", 0, -1)).toEqual([{ id: 3 }]);
    await store.ltrim("events", 1, 0);
    expect(await store.lrange("events", 0, -1)).toEqual([]);
  });
});

describe("getStore", () => {
  it("is one store per process", () => {
    expect(getStore()).toBe(getStore());
  });
});
