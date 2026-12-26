import { bookingStatus } from "@/lib/booking";
import { getChain } from "@/lib/chain";
import { route } from "@/lib/http";
import { getBookingStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export const GET = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return Response.json(await bookingStatus({ chain: getChain(), store: getBookingStore() }, id));
});
