import { z } from "zod";

import { getEthBridgeQuote, parseEthWei } from "@/lib/bridge";
import { requireApprovedCustomer } from "@/lib/compliance";
import { ApiException } from "@/lib/errors";
import { route } from "@/lib/http";
import { rateLimit, rateLimitAccount } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const Query = z.object({
  ethWei: z.string().regex(/^\d{1,30}$/),
});

/** Quotes the direct Ethereum Sepolia -> Optimism Sepolia ETH bridge through Wormhole's Executor service. */
export const GET = route(async (req) => {
  const store = getStore();
  await rateLimit(store, req, "bridge");
  const account = await requireApprovedCustomer(req);
  if (account) await rateLimitAccount(store, account.uid, "bridge");
  const raw = new URL(req.url).searchParams.get("ethWei") ?? "";
  const parsed = Query.safeParse({ ethWei: raw });
  if (!parsed.success) throw new ApiException("NOT_ALLOWED", "invalid ethWei", 400);
  const ethWei = parseEthWei(parsed.data.ethWei);
  if (ethWei === null) throw new ApiException("NOT_ALLOWED", "ethWei must be between 1 wei and 1000 ETH", 400);

  try {
    return Response.json(await getEthBridgeQuote(ethWei));
  } catch (error) {
    throw new ApiException("CHAIN_ERROR", "could not get bridge quote", 502, { cause: error });
  }
});
