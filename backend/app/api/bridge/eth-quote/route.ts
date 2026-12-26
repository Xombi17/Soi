import { z } from "zod";
import { getAddress, type Address } from "viem";

import { auditRefusal, recordAuditEvent } from "@/lib/audit";
import {
  BRIDGE_QUOTE_TTL_SECONDS,
  bridgePaused,
  bridgeQuoteKey,
  getEthBridgeQuote,
  parseEthWei,
} from "@/lib/bridge";
import { assertBridgeQuoteWithinLimits } from "@/lib/bridge-limits";
import { requireApprovedCustomer } from "@/lib/compliance";
import { ApiException } from "@/lib/errors";
import { route } from "@/lib/http";
import { rateLimit, rateLimitAccount } from "@/lib/rate-limit";
import { assertAddressAllowed } from "@/lib/screening";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const Query = z.object({
  ethWei: z.string().regex(/^\d{1,30}$/),
  payer: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional(),
});

/** Quotes the direct Ethereum Sepolia -> Optimism Sepolia ETH bridge through Wormhole's Executor service. */
export const GET = route(async (req) => {
  const store = getStore();
  await rateLimit(store, req, "bridge");
  let uid: string | undefined;
  let payer: Address | undefined;
  let ethWei: bigint | undefined;
  try {
    const account = await requireApprovedCustomer(req);
    uid = account?.uid;
    if (account) await rateLimitAccount(store, account.uid, "bridge");
    if (bridgePaused()) throw new ApiException("NOT_ALLOWED", "bridge payouts are paused", 403);

    const params = new URL(req.url).searchParams;
    const raw = params.get("ethWei") ?? "";
    const payerRaw = params.get("payer") ?? undefined;
    const parsed = Query.safeParse({ ethWei: raw, payer: payerRaw });
    if (!parsed.success) throw new ApiException("NOT_ALLOWED", "invalid ethWei or payer", 400);
    const amount = parseEthWei(parsed.data.ethWei);
    if (amount === null) throw new ApiException("NOT_ALLOWED", "ethWei must be between 1 wei and 0.01 ETH", 400);
    ethWei = amount;
    payer = parsed.data.payer ? getAddress(parsed.data.payer.toLowerCase()) : undefined;
    if (payer) assertAddressAllowed(payer);

    await assertBridgeQuoteWithinLimits(store, {
      uid: account?.uid,
      address: payer,
      ethWei,
    });

    let quote;
    try {
      quote = await getEthBridgeQuote(ethWei);
    } catch (error) {
      throw new ApiException("CHAIN_ERROR", "could not get bridge quote", 502, { cause: error });
    }
    try {
      await store.set(bridgeQuoteKey(quote), quote, { ex: BRIDGE_QUOTE_TTL_SECONDS });
    } catch (error) {
      throw new ApiException("CHAIN_ERROR", "could not store the bridge quote", 502, { cause: error });
    }
    await recordAuditEvent(store, {
      action: "bridge_quote",
      status: "allowed",
      ...(uid ? { uid } : {}),
      ...(payer ? { address: payer } : {}),
      amount: ethWei.toString(),
      asset: "ETH",
    });
    return Response.json(quote);
  } catch (error) {
    await auditRefusal(store, "bridge_quote", error, {
      ...(uid ? { uid } : {}),
      ...(payer ? { address: payer } : {}),
      ...(ethWei !== undefined ? { amount: ethWei.toString(), asset: "ETH" as const } : {}),
    });
    throw error;
  }
});
