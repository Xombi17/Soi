import { getBankRail } from "@/lib/bank";
import { ApiException } from "@/lib/errors";
import { bytes32, route } from "@/lib/http";
import { payoutKey } from "@/lib/settle";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export const GET = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  const { id: raw } = await params;
  const id = bytes32.safeParse(raw);
  if (!id.success) throw new ApiException("TX_NOT_FOUND", "unknown order");
  const payout = await getStore().get<{ ref: string }>(payoutKey(id.data));
  if (!payout) throw new ApiException("TX_NOT_FOUND", "no payout for this order");

  const result = await getBankRail().createPayout({ orderId: id.data, demoRef: payout.ref });
  return Response.json({
    orderId: id.data,
    ref: result.ref,
    provider: result.provider,
    mode: result.mode,
    status: result.status,
    simulated: result.simulated,
    message: result.message,
  });
});
