import { z } from "zod";

import { auditRefusal } from "@/lib/audit";
import { bridgePaused } from "@/lib/bridge";
import { convertBridge, createBridgePayoutDeps } from "@/lib/bridge-payout";
import { requireApprovedCustomer } from "@/lib/compliance";
import { ApiException } from "@/lib/errors";
import { bytes32, readJson, route } from "@/lib/http";
import { rateLimit, rateLimitAccount } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
// Two OP Sepolia transactions plus the source-chain reads.
export const maxDuration = 60;

const Body = z.object({ txHash: bytes32 });

/**
 * Credits tUSD for a verified Sepolia bridge transaction. Idempotent per source tx hash; callers
 * may POST the same hash again while the bridged ETH is still on its way to the team wallet.
 */
export const POST = route(async (req) => {
  const store = getStore();
  await rateLimit(store, req, "bridge");
  let uid: string | undefined;
  let txHash: string | undefined;
  try {
    const account = await requireApprovedCustomer(req);
    uid = account?.uid;
    if (account) await rateLimitAccount(store, account.uid, "bridge");
    if (bridgePaused()) throw new ApiException("NOT_ALLOWED", "bridge payouts are paused", 403);
    const body = await readJson(req, Body, "NOT_ALLOWED");
    txHash = body.txHash;

    let deps;
    try {
      deps = createBridgePayoutDeps(store);
    } catch (error) {
      throw new ApiException("CHAIN_ERROR", "bridge payout is not configured", 502, { cause: error });
    }
    return Response.json(await convertBridge(deps, body.txHash, { uid: account?.uid }));
  } catch (error) {
    await auditRefusal(store, "bridge_convert", error, {
      ...(uid ? { uid } : {}),
      ...(txHash ? { sourceTxHash: txHash } : {}),
    });
    throw error;
  }
});
