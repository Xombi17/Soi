import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Bridge from Sepolia" };

export default async function Page() {
  if (process.env.NEXT_PUBLIC_BRIDGE === "on" && process.env.NEXT_PUBLIC_QUICKPAY === "live") {
    const { TusdBridgeScreen } = await import("@/components/live/tusd-bridge");
    return <TusdBridgeScreen />;
  }
  notFound();
}
