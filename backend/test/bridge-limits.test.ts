import { getAddress } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";

import { bridgePaused } from "@/lib/bridge";
import {
  BRIDGE_DAILY_ACCOUNT_WEI,
  BRIDGE_DAILY_ADDRESS_WEI,
  BRIDGE_DAILY_GLOBAL_WEI,
  assertBridgeQuoteWithinLimits,
  readBridgeUsage,
  reserveBridgeVolume,
} from "@/lib/bridge-limits";
import { createMemoryStore } from "@/lib/store/memory";

const A = getAddress("0x86c23956e64c9af42df26a83765102da10f0afe1");
const B = getAddress("0xdbce93e3ca6ac5c9ab3d474bfd7cc7e9242c1668");
const C = getAddress("0x001bc7be5e724a04b48f331c43c84079705bf601");
const T = 1_800_000_000;
const HALF = 10_000_000_000_000_000n; // 0.01 ETH

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("demo bridge daily limits", () => {
  it("starts empty and counts verified volume per account, wallet and global day", async () => {
    const store = createMemoryStore();
    expect(await readBridgeUsage(store, { uid: "u1", address: A, now: T })).toEqual({
      accountWei: 0n, addressWei: 0n, globalWei: 0n,
    });

    await reserveBridgeVolume(store, { uid: "u1", address: A, ethWei: HALF, now: T });
    await reserveBridgeVolume(store, { uid: "u1", address: A, ethWei: HALF, now: T });
    expect(await readBridgeUsage(store, { uid: "u1", address: A, now: T })).toEqual({
      accountWei: 2n * HALF, addressWei: 2n * HALF, globalWei: 2n * HALF,
    });

    // The next wei exceeds the wallet, account and global limits for this day.
    await expect(reserveBridgeVolume(store, { uid: "u1", address: A, ethWei: 1n, now: T }))
      .rejects.toMatchObject({ code: "OVER_CAP", status: 400 });
    expect(await readBridgeUsage(store, { uid: "u1", address: A, now: T })).toEqual({
      accountWei: 2n * HALF, addressWei: 2n * HALF, globalWei: 2n * HALF,
    });
  });

  it("enforces wallet, account and global caps separately", async () => {
    const store = createMemoryStore();
    await reserveBridgeVolume(store, { uid: "u1", address: A, ethWei: BRIDGE_DAILY_ADDRESS_WEI, now: T });

    // Same wallet, new account: wallet cap rejects.
    await expect(reserveBridgeVolume(store, { uid: "u2", address: A, ethWei: 1n, now: T }))
      .rejects.toMatchObject({ code: "OVER_CAP", message: "daily bridge limit reached for this wallet" });

    // Same account, new wallet: account cap rejects.
    await expect(reserveBridgeVolume(store, { uid: "u1", address: B, ethWei: 1n, now: T }))
      .rejects.toMatchObject({ code: "OVER_CAP", message: "daily bridge limit reached for this account" });

    // New account and wallet can use the remaining global room up to 0.05 ETH.
    await reserveBridgeVolume(store, { uid: "u2", address: B, ethWei: BRIDGE_DAILY_ACCOUNT_WEI, now: T });
    await reserveBridgeVolume(store, { uid: "u3", address: C, ethWei: HALF, now: T });
    expect((await readBridgeUsage(store, { now: T })).globalWei).toBe(BRIDGE_DAILY_GLOBAL_WEI);
    await expect(reserveBridgeVolume(store, { uid: "u4", address: getAddress("0xf9492b2a471fe73137e5a44431003be47e3ca670"), ethWei: 1n, now: T }))
      .rejects.toMatchObject({ code: "OVER_CAP", message: "daily demo bridge limit reached" });
  });

  it("resets on the next UTC day", async () => {
    const store = createMemoryStore();
    await reserveBridgeVolume(store, { uid: "u1", address: A, ethWei: BRIDGE_DAILY_ADDRESS_WEI, now: T });
    await expect(reserveBridgeVolume(store, { uid: "u1", address: A, ethWei: 1n, now: T }))
      .rejects.toMatchObject({ code: "OVER_CAP" });
    await reserveBridgeVolume(store, { uid: "u1", address: A, ethWei: HALF, now: T + 86_400 });
    expect(await readBridgeUsage(store, { uid: "u1", address: A, now: T + 86_400 })).toEqual({
      accountWei: HALF, addressWei: HALF, globalWei: HALF,
    });
  });

  it("quote check is read-only and applies the same caps", async () => {
    const store = createMemoryStore();
    await reserveBridgeVolume(store, { uid: "u1", address: A, ethWei: HALF, now: T });
    await expect(assertBridgeQuoteWithinLimits(store, { uid: "u1", address: A, ethWei: HALF, now: T })).resolves.toBeUndefined();
    await expect(assertBridgeQuoteWithinLimits(store, { uid: "u1", address: A, ethWei: HALF + 1n, now: T }))
      .rejects.toMatchObject({ code: "OVER_CAP" });
    // The failed quote checks did not add volume.
    expect((await readBridgeUsage(store, { uid: "u1", address: A, now: T })).globalWei).toBe(HALF);
    await expect(assertBridgeQuoteWithinLimits(store, { ethWei: 1n, now: T + 86_400 })).resolves.toBeUndefined();
  });
});

describe("bridge pause switch", () => {
  it.each([
    ["on", true], ["1", true], ["true", true], [" ON ", true], ["", false], ["off", false], [undefined, false],
  ])("BRIDGE_PAYOUTS_PAUSED=%j -> %s", (value, expected) => {
    if (value === undefined) vi.stubEnv("BRIDGE_PAYOUTS_PAUSED", undefined);
    else vi.stubEnv("BRIDGE_PAYOUTS_PAUSED", value);
    expect(bridgePaused()).toBe(expected);
  });
});
