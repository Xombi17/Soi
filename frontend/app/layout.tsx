import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { BookingsProvider } from "@/components/bookings";
import { MapLayer } from "@/components/map";
import { Pwa } from "@/components/pwa";
import { Toasts } from "@/components/toast";
import { FirstOpen } from "@/components/verify/first-open";
import { APP_NAME } from "@/lib/config";
import { StoreProvider } from "@/lib/store";
import { fonts } from "./fonts";
import "@/styles/tokens.css";
import "./globals.css";
import "@/styles/motion.css";
import "./map.css";

export const metadata: Metadata = {
  title: { default: `${APP_NAME}: one wallet, two ways to travel`, template: `%s | ${APP_NAME}` },
  description: "Scan a Thai QR or protect a booking with test USDC. No money is sent to shops.",
  metadataBase: new URL("https://ethchiangmai.vercel.app"),
  openGraph: { type: "website", siteName: APP_NAME, description: "Scan a Thai QR or protect a booking with test USDC. No money is sent to shops." },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f8f5eb" };

export default async function Layout({ children }: { children: ReactNode }) {
  let app = <StoreProvider><BookingsProvider>{children}<FirstOpen /></BookingsProvider></StoreProvider>;
  let offline: ReactNode;
  let account: ReactNode;
  // Likewise: no Firebase in a build that has no accounts.
  if (process.env.NEXT_PUBLIC_FIREBASE_API_KEY) {
    const { AccountRoot } = await import("@/components/account/root");
    account = <AccountRoot />;
  }
  // Imported here so that mock mode never loads or mounts the wallet code.
  if (process.env.NEXT_PUBLIC_QUICKPAY === "live" || process.env.NEXT_PUBLIC_BOOKING === "live") {
    const { LiveProvider } = await import("@/components/live/provider");
    const { Offline } = await import("@/components/live/offline");
    app = <LiveProvider>{app}</LiveProvider>;
    offline = <Offline />;
  }
  return (
    <html lang="en" className={fonts}>
      <body>{app}{account}<div className="top-region">{offline}<Toasts /></div><MapLayer /><Pwa /></body>
    </html>
  );
}
