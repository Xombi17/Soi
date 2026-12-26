import { createHash } from "node:crypto";

import { ApiException } from "@/lib/errors";
import type { Store } from "@/lib/store";
import { unixNow } from "@/lib/time";

/** Requests per minute, per client address and, on guarded routes, per account too. */
export const LIMITS = {
  quote: 20,
  preview: 20,
  booking: 10,
  evidence: 10,
  bank: 20,
  seller: 20,
  me: 60,
  settle: 30,
  bridge: 30,
  dispute: 10,
  admin: 20,
  activity: 60,
  activityExport: 10,
  // One counter for all the reads. The app polls them, and a venue shares one address.
  read: 240,
} as const;

async function count(
  store: Store,
  route: keyof typeof LIMITS,
  bucket: string,
  who: string,
  now: () => number,
): Promise<void> {
  const minute = Math.floor(now() / 60);
  // Hashed, so addresses and account ids are not kept in these keys.
  const hash = createHash("sha256").update(`${who}|${minute}`).digest("hex");
  const key = `rate:${route}:${bucket}${hash}`;

  // Set first, so the counter has an expiry from the moment it exists.
  await store.set(key, 0, { nx: true, ex: 120 });
  if ((await store.incr(key)) > LIMITS[route]) {
    throw new ApiException("BUSY", "too many requests, try again in a minute", 429);
  }
}

export async function rateLimit(
  store: Store,
  req: Request,
  route: keyof typeof LIMITS,
  now: () => number = unixNow,
): Promise<void> {
  // Vercel sets this header itself. Behind another host a client could choose its own value.
  // Without it, everyone shares one bucket.
  const address = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  await count(store, route, "", address, now);
}

export async function rateLimitAccount(
  store: Store,
  uid: string,
  route: keyof typeof LIMITS,
  now: () => number = unixNow,
): Promise<void> {
  // Its own key space, so a forwarded address can never fill an account's counter.
  await count(store, route, "account:", uid, now);
}
