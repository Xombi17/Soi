import { BookingsOff } from "@/components/live/off";

export default async function NewBookingPage() {
  // Compared here and imported here, so a mock build carries no wallet code.
  if (process.env.NEXT_PUBLIC_BOOKING === "live") {
    const { default: Live } = await import("@/components/live/booking/new");
    return <Live />;
  }
  if (process.env.NEXT_PUBLIC_BOOKING === "off") return <BookingsOff />;
  const { default: Demo } = await import("./demo");
  return <Demo />;
}
