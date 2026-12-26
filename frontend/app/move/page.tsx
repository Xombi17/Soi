import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Move USDC" };

export default async function Page() {
  // Imported behind the flags, so that a build with the bridge off carries none of its code.
  if (process.env.NEXT_PUBLIC_BRIDGE === "on" && process.env.NEXT_PUBLIC_QUICKPAY === "live" && process.env.NEXT_PUBLIC_BOOKING === "live") {
    const { MoveScreen } = await import("@/components/live/bridge");
    return <MoveScreen />;
  }
  notFound();
}
