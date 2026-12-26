import { requireAccount, requireApp, signedIn } from "@/lib/auth";
import { exportActivityCsv } from "@/lib/activity";
import { privateRoute } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getChain } from "@/lib/chain";
import { getAccountStore, getBookingStore, getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";

export const GET = privateRoute(async (req) => {
  const store = getStore();
  await rateLimit(store, req, "activityExport");
  await requireApp(req);
  const who = (await requireAccount(req)) ?? (await signedIn(req));
  const csv = await exportActivityCsv(
    { store, bookingStore: getBookingStore(), accountStore: getAccountStore(), chain: getChain(), now: unixNow },
    who.uid,
  );
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="activity.csv"',
    },
  });
});
