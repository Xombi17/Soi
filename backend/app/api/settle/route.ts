import { z } from "zod";

import { getChain } from "@/lib/chain";
import { bytes32, readJson, route } from "@/lib/http";
import { settleOrder } from "@/lib/settle";
import { getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";

const Body = z.object({ orderId: bytes32, txHash: bytes32 });

export const POST = route(async (req) => {
  const input = await readJson(req, Body, "TX_NOT_FOUND");
  const deps = { chain: getChain(), store: getStore(), now: unixNow };
  return Response.json(await settleOrder(deps, input));
});
