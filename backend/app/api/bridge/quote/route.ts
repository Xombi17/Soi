import { z } from "zod";

import { bridgeQuote, parseEthWei, readTusdPerEth } from "@/lib/bridge";
import { ApiException } from "@/lib/errors";
import { route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const Query = z.object({
  ethWei: z.string().regex(/^\d{1,30}$/),
});

/** Quotes tUSD for an ETH amount on OP Sepolia from the bridge swap contract. */
export const GET = route(async (req) => {
  await rateLimit(getStore(), req, "bridge");
  const raw = new URL(req.url).searchParams.get("ethWei") ?? "";
  const parsed = Query.safeParse({ ethWei: raw });
  if (!parsed.success) throw new ApiException("NOT_ALLOWED", "invalid ethWei", 400);
  const ethWei = parseEthWei(parsed.data.ethWei);
  if (ethWei === null) throw new ApiException("NOT_ALLOWED", "ethWei must be between 1 wei and 1000 ETH", 400);

  let rate: bigint;
  try {
    rate = await readTusdPerEth();
  } catch (error) {
    throw new ApiException("CHAIN_ERROR", "could not read the bridge rate", 502, { cause: error });
  }
  return Response.json(bridgeQuote(ethWei, rate));
});
