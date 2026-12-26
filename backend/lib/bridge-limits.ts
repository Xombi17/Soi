import { randomUUID } from "node:crypto";

import type { Address } from "viem";

import { ApiException } from "@/lib/errors";
import type { Store } from "@/lib/store";
import { unixNow } from "@/lib/time";

/** Testnet demo limits. They are intentionally tiny and are not AML compliance controls. */
export const BRIDGE_DAILY_ACCOUNT_WEI = 20_000_000_000_000_000n; // 0.02 ETH per account per UTC day
export const BRIDGE_DAILY_ADDRESS_WEI = 20_000_000_000_000_000n; // 0.02 ETH per sender per UTC day
export const BRIDGE_DAILY_GLOBAL_WEI = 50_000_000_000_000_000n; // 0.05 ETH across the demo per UTC day

const VOLUME_PREFIX = "bridge:volume:";
const LIMIT_LOCK = "bridge:limit:lock";
const LIMIT_LOCK_SECONDS = 15;
const VOLUME_TTL_SECONDS = 2 * 86_400;

type Volume = { wei: string };

export type BridgeUsage = {
  accountWei: bigint;
  addressWei: bigint;
  globalWei: bigint;
};

type UsageQuery = {
  uid?: string;
  address?: Address;
  now?: number;
};

export type BridgeLimitCheck = UsageQuery & { ethWei: bigint };

/** UTC day bucket, so limits reset at 00:00 UTC. */
export const bridgeDay = (now: number) => Math.floor(now / 86_400).toString();

const accountKey = (uid: string, day: string) => `${VOLUME_PREFIX}account:${uid}:${day}`;
const addressKey = (address: Address, day: string) => `${VOLUME_PREFIX}address:${address.toLowerCase()}:${day}`;
const globalKey = (day: string) => `${VOLUME_PREFIX}global:${day}`;

async function readVolume(store: Store, key: string): Promise<bigint> {
  const value = await store.get<Volume>(key);
  return value ? BigInt(value.wei) : 0n;
}

export async function readBridgeUsage(store: Store, { uid, address, now = unixNow() }: UsageQuery): Promise<BridgeUsage> {
  const day = bridgeDay(now);
  const [accountWei, addressWei, globalWei] = await Promise.all([
    uid ? readVolume(store, accountKey(uid, day)) : Promise.resolve(0n),
    address ? readVolume(store, addressKey(address, day)) : Promise.resolve(0n),
    readVolume(store, globalKey(day)),
  ]);
  return { accountWei, addressWei, globalWei };
}

function checkWithinLimits(usage: BridgeUsage, { uid, address, ethWei }: BridgeLimitCheck): void {
  if (address && usage.addressWei + ethWei > BRIDGE_DAILY_ADDRESS_WEI) {
    throw new ApiException("OVER_CAP", "daily bridge limit reached for this wallet", 400);
  }
  if (uid && usage.accountWei + ethWei > BRIDGE_DAILY_ACCOUNT_WEI) {
    throw new ApiException("OVER_CAP", "daily bridge limit reached for this account", 400);
  }
  if (usage.globalWei + ethWei > BRIDGE_DAILY_GLOBAL_WEI) {
    throw new ApiException("OVER_CAP", "daily demo bridge limit reached", 400);
  }
}

/** Read-only quote-time check. The payout path repeats the check and reserves volume. */
export async function assertBridgeQuoteWithinLimits(store: Store, input: BridgeLimitCheck): Promise<void> {
  const usage = await readBridgeUsage(store, input);
  checkWithinLimits(usage, input);
}

/**
 * Checks the daily caps and records the verified bridge volume once. Idempotency for a source
 * transaction is handled by its bridge request record before this is called.
 */
export async function reserveBridgeVolume(
  store: Store,
  input: { uid?: string; address: Address; ethWei: bigint; now?: number },
): Promise<void> {
  const token = randomUUID();
  const locked = await store.set(LIMIT_LOCK, token, { nx: true, ex: LIMIT_LOCK_SECONDS });
  if (!locked && (await store.get<string>(LIMIT_LOCK)) !== token) {
    throw new ApiException("BUSY", "bridge limit check is busy, try again", 429);
  }
  try {
    const now = input.now ?? unixNow();
    const day = bridgeDay(now);
    const query = { uid: input.uid, address: input.address, now };
    const usage = await readBridgeUsage(store, query);
    checkWithinLimits(usage, { ...query, ethWei: input.ethWei });
    const options = { ex: VOLUME_TTL_SECONDS };
    if (input.uid) {
      await store.set(accountKey(input.uid, day), { wei: (usage.accountWei + input.ethWei).toString() } satisfies Volume, options);
    }
    await store.set(addressKey(input.address, day), { wei: (usage.addressWei + input.ethWei).toString() } satisfies Volume, options);
    await store.set(globalKey(day), { wei: (usage.globalWei + input.ethWei).toString() } satisfies Volume, options);
  } finally {
    await store.releaseLock(LIMIT_LOCK, token).catch(() => {});
  }
}
