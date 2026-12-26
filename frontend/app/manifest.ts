import type { MetadataRoute } from "next";
import { APP_NAME } from "@/lib/config";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: "Scan a Thai QR or protect a booking with test USDC. No money is sent to shops.",
    id: "/wallet",
    start_url: "/wallet",
    scope: "/",
    display: "standalone",
    background_color: "#f8f5eb",
    theme_color: "#f8f5eb",
    categories: ["finance", "travel"],
    shortcuts: [
      { name: "Scan", url: "/scan", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Activity", url: "/activity", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
    ],
    screenshots: [
      { src: "/screenshots/wallet-phone.png", sizes: "390x844", type: "image/png", form_factor: "narrow", label: "Wallet on a test network" },
      { src: "/screenshots/activity-wide.png", sizes: "1440x900", type: "image/png", form_factor: "wide", label: "Test payments and bookings" },
    ],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
