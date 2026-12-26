import { QuickPayOff } from "@/components/live/off";

export default async function ScanPage() {
  // Compared here and imported here, so a mock build carries no wallet code.
  if (process.env.NEXT_PUBLIC_QUICKPAY === "live") {
    const { default: Live } = await import("@/components/live/scan");
    return <Live />;
  }
  if (process.env.NEXT_PUBLIC_QUICKPAY === "off") return <QuickPayOff title="Scan PromptPay" />;
  const { default: Demo } = await import("./demo");
  return <Demo />;
}
