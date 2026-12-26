import { requireAccount, requireApp } from "@/lib/auth";
import { privateRoute, route } from "@/lib/http";
import { rateLimit, rateLimitAccount } from "@/lib/rate-limit";
import { sellerDeps } from "@/lib/seller";
import { askSeller, sellerAnswer } from "@/lib/seller/agent";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
// Below the seller lock's 90 s.
export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };

export const POST = route(async (req, { params }: Context) => {
  await rateLimit(getStore(), req, "seller");
  await requireApp(req);
  const account = await requireAccount(req);
  if (account) await rateLimitAccount(getStore(), account.uid, "seller");
  const { id } = await params;
  return Response.json(await askSeller(sellerDeps(), id));
});

export const GET = privateRoute(async (req, { params }: Context) => {
  await rateLimit(getStore(), req, "read");
  const { id } = await params;
  const { store } = sellerDeps();
  return Response.json(await sellerAnswer(store, id));
});
