import type { Metadata } from "next";

export const metadata: Metadata = { title: "Receipt" };

export default async function Page() {
  // Imported by mode, so that other builds do not carry the wallet code.
  const Shown = process.env.NEXT_PUBLIC_QUICKPAY === "live" ? (await import("@/components/live/receipt")).LiveReceipt : (await import("./demo")).default;
  return <Shown />;
}
