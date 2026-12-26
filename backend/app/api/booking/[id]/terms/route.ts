import { bookingTerms } from "@/lib/booking";
import { route } from "@/lib/http";
import { getBookingStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export const GET = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return new Response(await bookingTerms(getBookingStore(), id), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
