import type { Metadata } from "next";
import { QuickPayOff } from "@/components/live/off";

export const metadata: Metadata = { title: "Pay" };

export default async function PayPage() {
  // Compared here and imported here, so a mock build carries no wallet code.
  if (process.env.NEXT_PUBLIC_QUICKPAY === "live") {
    const { default: Live } = await import("@/components/live/pay");
    return <Live />;
  }
  if (process.env.NEXT_PUBLIC_QUICKPAY === "off") return <QuickPayOff title="Review payment" />;
  const { default: Demo } = await import("./demo");
  return <Demo />;
}
