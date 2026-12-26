import { z } from "zod";

import { recordOrderActivity } from "@/lib/activity";
import { auditRefusal, recordAuditEvent } from "@/lib/audit";
import { getChain } from "@/lib/chain";
import { requireApprovedCustomer } from "@/lib/compliance";
import { address, decimalString, readJson, route } from "@/lib/http";
import { createQuote } from "@/lib/quote";
import { getRate } from "@/lib/rate";
import { rateLimit, rateLimitAccount } from "@/lib/rate-limit";
import { assertAddressAllowed } from "@/lib/screening";
import { getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";

const Body = z.object({
  qrPayload: z.string().min(1),
  thbAmount: decimalString.optional(),
  payer: address,
});

export const POST = route(async (req) => {
  const store = getStore();
  await rateLimit(store, req, "quote");
  let uid: string | undefined;
  let payer: string | undefined;
  try {
    const account = await requireApprovedCustomer(req);
    uid = account?.uid;
    if (account) await rateLimitAccount(store, account.uid, "quote");
    const input = await readJson(req, Body, "BAD_QR");
    payer = input.payer;
    assertAddressAllowed(payer);
    const deps = { chain: getChain(), store, rate: getRate, now: unixNow };
    const quote = await createQuote(deps, input);
    await recordOrderActivity(store, {
      ...(uid ? { uid } : {}),
      order: { quote: quote.quote, rate: quote.rate, maskedId: quote.merchant.maskedId },
      createdAt: unixNow() * 1000,
    });
    await recordAuditEvent(store, {
      action: "quote",
      status: "allowed",
      ...(uid ? { uid } : {}),
      address: input.payer,
      amount: quote.quote.tokenAmount,
      asset: "USDC",
    });
    return Response.json(quote);
  } catch (error) {
    await auditRefusal(store, "quote", error, {
      ...(uid ? { uid } : {}),
      ...(payer ? { address: payer } : {}),
    });
    throw error;
  }
});
