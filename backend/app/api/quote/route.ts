import { z } from "zod";

import { getChain } from "@/lib/chain";
import { requireApprovedCustomer } from "@/lib/compliance";
import { address, decimalString, readJson, route } from "@/lib/http";
import { createQuote } from "@/lib/quote";
import { getRate } from "@/lib/rate";
import { rateLimit, rateLimitAccount } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";

const Body = z.object({
  qrPayload: z.string().min(1),
  thbAmount: decimalString.optional(),
  payer: address,
});

export const POST = route(async (req) => {
  await rateLimit(getStore(), req, "quote");
  const account = await requireApprovedCustomer(req);
  if (account) await rateLimitAccount(getStore(), account.uid, "quote");
  const input = await readJson(req, Body, "BAD_QR");
  const deps = { chain: getChain(), store: getStore(), rate: getRate, now: unixNow };
  return Response.json(await createQuote(deps, input));
});
