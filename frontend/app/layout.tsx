import type { Metadata, Viewport } from "next";
import { Anuphan, Figtree, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { BookingsProvider } from "@/components/bookings";
import { MapLayer } from "@/components/map";
import { Toasts } from "@/components/toast";
import { APP_NAME } from "@/lib/config";
import { StoreProvider } from "@/lib/store";
import "@/styles/tokens.css";
import "./globals.css";
import "@/styles/motion.css";
import "./map.css";

const sans = Figtree({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });
const thai = Anuphan({ subsets: ["thai"], variable: "--font-thai", display: "swap" });

export const metadata: Metadata = {
  title: `${APP_NAME}: one wallet, two ways to travel`,
  description: "Scan a Thai QR or protect a booking, and pay in USDC. A demo: payouts to shops are simulated.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f8f5eb" };

export default async function Layout({ children }: { children: ReactNode }) {
  let app = <StoreProvider><BookingsProvider>{children}</BookingsProvider></StoreProvider>;
  // Imported here so that mock mode never loads or mounts the wallet code.
  if (process.env.NEXT_PUBLIC_QUICKPAY === "live" || process.env.NEXT_PUBLIC_BOOKING === "live") {
    const { LiveProvider } = await import("@/components/live/provider");
    app = <LiveProvider>{app}</LiveProvider>;
  }
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${thai.variable}`}>
      <body>{app}<Toasts /><MapLayer /></body>
    </html>
  );
}
