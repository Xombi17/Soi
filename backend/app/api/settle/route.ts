import { z } from "zod";

import { getChain } from "@/lib/chain";
import { bytes32, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { settleOrder } from "@/lib/settle";
import { getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";
// Room for two transactions, and below the 150 s settle lock so it cannot expire mid-request.
export const maxDuration = 120;

const Body = z.object({ orderId: bytes32, txHash: bytes32 });

export const POST = route(async (req) => {
  await rateLimit(getStore(), req, "settle");
  const input = await readJson(req, Body, "TX_NOT_FOUND");
  const deps = { chain: getChain(), store: getStore(), now: unixNow };
  return Response.json(await settleOrder(deps, input));
});
