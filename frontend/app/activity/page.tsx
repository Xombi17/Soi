import type { Metadata } from "next";
import "./activity.css";

export const metadata: Metadata = { title: "Activity" };

export default async function Page() {
  // Imported by mode, so that other builds do not carry the wallet code.
  const Shown = process.env.NEXT_PUBLIC_QUICKPAY === "live" || process.env.NEXT_PUBLIC_BOOKING === "live" ? (await import("@/components/live/activity")).default : (await import("./demo")).default;
  return <Shown />;
}
