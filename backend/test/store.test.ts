import { describe, expect, it } from "vitest";

import { getStore } from "@/lib/store";
import { createMemoryStore } from "@/lib/store/memory";

function setup() {
  const clock = { t: 1000 };
  return { clock, store: createMemoryStore({ now: () => clock.t }) };
}

describe("memory store", () => {
  it("lets one of many racing nx writes win", async () => {
    const { store } = setup();
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => store.set("k", i, { nx: true })),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await store.get("k")).toBe(0);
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
    await store.set("lock", "mine", { nx: true });
    await store.releaseLock("lock", "someone-else");
    expect(await store.get("lock")).toBe("mine");
    await store.releaseLock("lock", "mine");
    expect(await store.get("lock")).toBeNull();
  });

  it("counts up from 1", async () => {
    const { store } = setup();
    expect(await store.incr("n")).toBe(1);
    expect(await store.incr("n")).toBe(2);
    expect(await store.get("n")).toBe(2);
  });

  it("hands out copies, like Redis", async () => {
    const { store } = setup();
    const value = { list: [1] };
    await store.set("k", value);
    value.list.push(2);
    const read = await store.get<typeof value>("k");
    read!.list.push(3);
    expect(await store.get("k")).toEqual({ list: [1] });
  });

  it("is one store per process", () => {
    expect(getStore()).toBe(getStore());
  });
});
