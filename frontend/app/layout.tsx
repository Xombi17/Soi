import type { Metadata, Viewport } from "next";
import { Prompt } from "next/font/google";
import type { ReactNode } from "react";
import { Tabs } from "@/components/tabs";
import { APP_NAME } from "@/lib/config";
import { StoreProvider } from "@/lib/store";
import "@/styles/tokens.css";
import "./globals.css";

const prompt = Prompt({ subsets: ["latin", "thai"], weight: ["400", "500", "600"], variable: "--font-prompt", display: "swap" });

export const metadata: Metadata = {
  title: `${APP_NAME}: scan a Thai QR, pay with USDC`,
  description: "A demo that turns a baht QR into a USDC payment. The payout to the shop is simulated.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#021b1a" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={prompt.variable}>
      <body>
        <StoreProvider>
          <header className="strip"><b>{APP_NAME}</b><span>Demo: shops are not paid</span></header>
          {children}
          <Tabs />
        </StoreProvider>
      </body>
    </html>
  );
}
