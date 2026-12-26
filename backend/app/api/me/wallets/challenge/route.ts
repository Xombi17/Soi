import { z } from "zod";

import { requireAccount, requireApp, signedIn } from "@/lib/auth";
import { apiBase } from "@/lib/booking";
import { privateRoute, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getAccountStore, getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";
import { walletChallenge } from "@/lib/wallet-link";

export const dynamic = "force-dynamic";

const Body = z.strictObject({
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
});

export const POST = privateRoute(async (req) => {
  await rateLimit(getStore(), req, "me");
  await requireApp(req);
  const who = (await requireAccount(req)) ?? (await signedIn(req));
  const { address } = await readJson(req, Body, "INVALID_ACCOUNT");
  return Response.json(
    await walletChallenge({ store: getAccountStore(), now: unixNow }, who.uid, address, apiBase(req)),
  );
});
