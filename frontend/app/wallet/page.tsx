import type { Metadata } from "next";

export const metadata: Metadata = { title: "Wallet" };

export default async function Page() {
  // Imported by mode, so that other builds do not carry the wallet code.
  const Shown = process.env.NEXT_PUBLIC_QUICKPAY === "live" || process.env.NEXT_PUBLIC_BOOKING === "live" ? (await import("@/components/live/wallet")).LiveWallet : (await import("./demo")).default;
  return <Shown />;
}
