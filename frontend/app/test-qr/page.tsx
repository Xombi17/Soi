import type { Metadata } from "next";

export const metadata: Metadata = { title: "Test QR" };

export default async function Page() {
  if (process.env.NEXT_PUBLIC_QUICKPAY === "off") {
    const { QuickPayOff } = await import("@/components/live/off");
    return <QuickPayOff title="Test QR" />;
  }
  // Imported by mode, so that other builds do not carry the wallet code.
  const Shown = process.env.NEXT_PUBLIC_QUICKPAY === "live" ? (await import("@/components/live/test-qr")).LiveTestQr : (await import("./demo")).default;
  return <Shown />;
}
