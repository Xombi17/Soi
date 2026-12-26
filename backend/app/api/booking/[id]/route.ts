import { bookingStatus } from "@/lib/booking";
import { getChain } from "@/lib/chain";
import { route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getBookingStore, getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export const GET = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await rateLimit(getStore(), req, "read");
  const { id } = await params;
  return Response.json(await bookingStatus({ chain: getChain(), store: getBookingStore() }, id));
});
