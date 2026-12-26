import type { Metadata } from "next";

export const metadata: Metadata = { title: "Top up" };

export default async function Page() {
  // Imported by mode, so that other builds do not carry the wallet code.
  if (process.env.NEXT_PUBLIC_QUICKPAY === "live" || process.env.NEXT_PUBLIC_BOOKING === "live") {
    const { LiveTopUp } = await import("@/components/live/top-up");
    return <LiveTopUp />;
  }
  const { default: Demo } = await import("./demo");
  return <Demo />;
}
