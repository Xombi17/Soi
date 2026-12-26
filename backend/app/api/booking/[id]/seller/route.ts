import { route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { sellerDeps } from "@/lib/seller";
import { askSeller, sellerAnswer } from "@/lib/seller/agent";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
// Below the seller lock's 90 s.
export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };

export const POST = route(async (req, { params }: Context) => {
  await rateLimit(getStore(), req, "seller");
  const { id } = await params;
  return Response.json(await askSeller(sellerDeps(), id));
});

export const GET = route(async (_req, { params }: Context) => {
  const { id } = await params;
  const { store } = sellerDeps();
  return Response.json(await sellerAnswer(store, id));
});
