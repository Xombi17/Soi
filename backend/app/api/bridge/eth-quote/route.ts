import { z } from "zod";
import { getAddress } from "viem";

import { bridgePaused, getEthBridgeQuote, parseEthWei } from "@/lib/bridge";
import { assertBridgeQuoteWithinLimits } from "@/lib/bridge-limits";
import { requireApprovedCustomer } from "@/lib/compliance";
import { ApiException } from "@/lib/errors";
import { route } from "@/lib/http";
import { rateLimit, rateLimitAccount } from "@/lib/rate-limit";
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
  const account = await requireApprovedCustomer(req);
  if (account) await rateLimitAccount(store, account.uid, "bridge");
  if (bridgePaused()) throw new ApiException("NOT_ALLOWED", "bridge payouts are paused", 403);

  const params = new URL(req.url).searchParams;
  const raw = params.get("ethWei") ?? "";
  const payerRaw = params.get("payer") ?? undefined;
  const parsed = Query.safeParse({ ethWei: raw, payer: payerRaw });
  if (!parsed.success) throw new ApiException("NOT_ALLOWED", "invalid ethWei or payer", 400);
  const ethWei = parseEthWei(parsed.data.ethWei);
  if (ethWei === null) throw new ApiException("NOT_ALLOWED", "ethWei must be between 1 wei and 0.01 ETH", 400);
  const payer = parsed.data.payer ? getAddress(parsed.data.payer.toLowerCase()) : undefined;

  await assertBridgeQuoteWithinLimits(store, {
    uid: account?.uid,
    address: payer,
    ethWei,
  });

  try {
    return Response.json(await getEthBridgeQuote(ethWei));
  } catch (error) {
    throw new ApiException("CHAIN_ERROR", "could not get bridge quote", 502, { cause: error });
  }
});
