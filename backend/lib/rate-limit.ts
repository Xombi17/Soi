import { createHash } from "node:crypto";

import { ApiException } from "@/lib/errors";
import type { Store } from "@/lib/store";
import { unixNow } from "@/lib/time";

/** Requests per client address per minute. */
export const LIMITS = { quote: 20, preview: 20, booking: 10, evidence: 10, bank: 20, seller: 10 } as const;

export async function rateLimit(
  store: Store,
  req: Request,
  route: keyof typeof LIMITS,
  now: () => number = unixNow,
): Promise<void> {
  // Vercel sets this header itself. Behind another host a client could choose its own value.
  // Without it, everyone shares one bucket.
  const address = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const minute = Math.floor(now() / 60);
  // Hashed, so addresses are not kept in the database.
  const who = createHash("sha256").update(`${address}|${minute}`).digest("hex");
  const key = `rate:${route}:${who}`;

  // Set first, so the counter has an expiry from the moment it exists.
  await store.set(key, 0, { nx: true, ex: 120 });
  if ((await store.incr(key)) > LIMITS[route]) {
    throw new ApiException("BUSY", "too many requests, try again in a minute", 429);
  }
}
