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
  const payout = await getStore().get<{ ref: string; transRefHash: string }>(payoutKey(id.data));
  if (!payout) throw new ApiException("TX_NOT_FOUND", "no payout for this order");

  const { provider, mode } = getBankRail();
  return Response.json({
    orderId: id.data,
    ref: payout.ref,
    transRefHash: payout.transRefHash,
    provider,
    mode,
    status: "simulated",
    simulated: true,
    message: "SIMULATED: no money was sent",
  });
});
