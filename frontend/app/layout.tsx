import type { Metadata, Viewport } from "next";
import { Anuphan, Host_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { Mark, Room } from "@/components/light";
import { Tabs } from "@/components/tabs";
import { APP_NAME } from "@/lib/config";
import { StoreProvider } from "@/lib/store";
import "@/styles/tokens.css";
import "./globals.css";

const host = Host_Grotesk({ subsets: ["latin"], variable: "--font-host", display: "swap" });
const thai = Anuphan({ subsets: ["thai"], variable: "--font-thai", display: "swap" });

export const metadata: Metadata = {
  title: `${APP_NAME}: scan a Thai QR, pay with USDC`,
  description: "A demo that turns a baht QR into a USDC payment. The payout to the shop is simulated.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#000000" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${host.variable} ${thai.variable}`}>
      <body>
        <StoreProvider>
          <Room />
          <header className="strip"><b><Mark />{APP_NAME}</b><span>Demo: shops are not paid</span></header>
          {children}
          <Tabs />
        </StoreProvider>
      </body>
    </html>
  );
}
