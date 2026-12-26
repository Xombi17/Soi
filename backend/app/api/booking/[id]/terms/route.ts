import { bookingTerms } from "@/lib/booking";
import { privateRoute } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getBookingStore, getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export const GET = privateRoute(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await rateLimit(getStore(), req, "read");
  const { id } = await params;
  return new Response(await bookingTerms(getBookingStore(), id), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
