import { getChain } from "@/lib/chain";
import { privateRoute } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { orderStatus } from "@/lib/settle";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export const GET = privateRoute(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await rateLimit(getStore(), req, "read");
  const { id } = await params;
  return Response.json(await orderStatus({ chain: getChain(), store: getStore() }, id));
});
