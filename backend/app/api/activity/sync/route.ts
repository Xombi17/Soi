import { z } from "zod";

import { requireAccount, requireApp, signedIn } from "@/lib/auth";
import { syncActivity } from "@/lib/activity";
import { getChain } from "@/lib/chain";
import { bytes32, privateRoute, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getAccountStore, getBookingStore, getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";

const Body = z.strictObject({
  orderIds: z.array(bytes32).max(50).optional(),
  bookings: z
    .array(z.strictObject({ id: bytes32, createdAt: z.number().int().nonnegative().optional() }))
    .max(50)
    .optional(),
});

export const POST = privateRoute(async (req) => {
  const store = getStore();
  await rateLimit(store, req, "activity");
  await requireApp(req);
  const who = (await requireAccount(req)) ?? (await signedIn(req));
  const body = await readJson(req, Body, "INVALID_ACCOUNT");
  return Response.json(
    await syncActivity(
      { store, bookingStore: getBookingStore(), accountStore: getAccountStore(), chain: getChain(), now: unixNow },
      who.uid,
      body,
    ),
  );
});
