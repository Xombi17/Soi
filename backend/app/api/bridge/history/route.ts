import { getAddress, isAddress } from "viem";

import { listBridgeHistory } from "@/lib/bridge-payout";
import { ApiException } from "@/lib/errors";
import { privateRoute } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Recent bridge requests for a wallet address. Public, no-store, and free of account ids. */
export const GET = privateRoute(async (req) => {
  await rateLimit(getStore(), req, "read");
  const raw = new URL(req.url).searchParams.get("address") ?? "";
  if (!isAddress(raw)) throw new ApiException("NOT_ALLOWED", "invalid address", 400);
  return Response.json({ items: await listBridgeHistory(getStore(), getAddress(raw)) });
});
