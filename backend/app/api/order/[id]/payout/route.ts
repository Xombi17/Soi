import { getBankRail } from "@/lib/bank";
import { ApiException } from "@/lib/errors";
import { bytes32, privateRoute } from "@/lib/http";
import { orderKey } from "@/lib/quote";
import { rateLimit } from "@/lib/rate-limit";
import { payoutKey } from "@/lib/settle";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export const GET = privateRoute(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await rateLimit(getStore(), req, "read");
  const { id: raw } = await params;
  const id = bytes32.safeParse(raw);
  if (!id.success) throw new ApiException("TX_NOT_FOUND", "unknown order");
  const store = getStore();
  const payout = await store.get<{ ref: string; transRefHash: string }>(payoutKey(id.data));
  if (!payout) throw new ApiException("TX_NOT_FOUND", "no payout for this order");

  const key = orderKey(id.data);
  const [processingTx, settlementTx] = await Promise.all([
    store.get<string>(`${key}:processingTx`),
    store.get<string>(`${key}:settlementTx`),
  ]);
  const { provider, mode } = getBankRail();
  return Response.json({
    orderId: id.data,
    ref: payout.ref,
    transRefHash: payout.transRefHash,
    processingTx: processingTx ?? undefined,
    settlementTx: settlementTx ?? undefined,
    provider,
    mode,
    status: "simulated",
    simulated: true,
    message: "SIMULATED: no money was sent",
  });
});
