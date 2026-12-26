import { TRAVELLER_OUTCOMES } from "@ethcm/api";
import { z } from "zod";

import { recordTravellerCheck } from "@/lib/account";
import { requireApp, signedIn } from "@/lib/auth";
import { privateRoute, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getAccountStore, getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";

const Body = z.strictObject({ outcome: z.enum(TRAVELLER_OUTCOMES) });

export const PUT = privateRoute(async (req) => {
  await rateLimit(getStore(), req, "me");
  await requireApp(req);
  const who = await signedIn(req);
  const { outcome } = await readJson(req, Body, "INVALID_ACCOUNT");
  const deps = { store: getAccountStore(), now: unixNow };
  return Response.json(await recordTravellerCheck(deps, who, outcome));
});
