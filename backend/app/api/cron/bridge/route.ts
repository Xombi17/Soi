import { createHash, timingSafeEqual } from "node:crypto";

import { createBridgePayoutDeps, processPendingBridges } from "@/lib/bridge-payout";
import { ApiException } from "@/lib/errors";
import { route } from "@/lib/http";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
// One bridge payout can wait on two OP Sepolia receipts.
export const maxDuration = 60;

function keyMatches(sent: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(sent), digest(expected));
}

/**
 * Worker endpoint for a scheduler: credits tUSD for bridge requests whose browser is gone.
 * Vercel Cron calls GET with "Authorization: Bearer $CRON_SECRET" when the env var is set.
 */
export const GET = route(async (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new ApiException("TX_NOT_FOUND", "not found", 404);
  if (!keyMatches(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    throw new ApiException("NOT_ALLOWED", "invalid cron key", 403);
  }

  let deps;
  try {
    deps = createBridgePayoutDeps(getStore());
  } catch (error) {
    throw new ApiException("CHAIN_ERROR", "bridge payout is not configured", 502, { cause: error });
  }
  return Response.json(await processPendingBridges(deps));
});
