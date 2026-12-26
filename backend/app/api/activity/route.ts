import { requireAccount, requireApp, signedIn } from "@/lib/auth";
import { listActivity } from "@/lib/activity";
import { ApiException } from "@/lib/errors";
import { privateRoute } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getChain } from "@/lib/chain";
import { getAccountStore, getBookingStore, getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";

export const GET = privateRoute(async (req) => {
  const store = getStore();
  await rateLimit(store, req, "activity");
  await requireApp(req);
  const who = (await requireAccount(req)) ?? (await signedIn(req));
  const params = new URL(req.url).searchParams;
  const limitRaw = params.get("limit");
  const limit = limitRaw === null ? 20 : Number(limitRaw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new ApiException("NOT_ALLOWED", "limit must be between 1 and 50", 400);
  }
  const cursor = params.get("cursor");
  return Response.json(
    await listActivity(
      { store, bookingStore: getBookingStore(), accountStore: getAccountStore(), chain: getChain(), now: unixNow },
      who.uid,
      { limit, cursor },
    ),
  );
});
