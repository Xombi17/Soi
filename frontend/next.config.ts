import type { NextConfig } from "next";

for (const flag of ["NEXT_PUBLIC_QUICKPAY", "NEXT_PUBLIC_BOOKING"])
  if (process.env[flag] === "live" && !process.env.NEXT_PUBLIC_API_URL?.trim())
    throw new Error(`${flag}=live needs NEXT_PUBLIC_API_URL, the address of the API.`);

// Our agent rules live in the repo root and in frontend/CLAUDE.md.
// The @ethcm packages ship TypeScript source, so Next has to compile them.
const config: NextConfig = {
  // Written into the build even when unset, so a demo build drops the wallet code.
  env: { NEXT_PUBLIC_QUICKPAY: process.env.NEXT_PUBLIC_QUICKPAY || "mock", NEXT_PUBLIC_BOOKING: process.env.NEXT_PUBLIC_BOOKING || "mock", NEXT_PUBLIC_BRIDGE: process.env.NEXT_PUBLIC_BRIDGE || "off", NEXT_PUBLIC_PWA: process.env.NEXT_PUBLIC_PWA || "off", NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "" },
  // No CSP: it would have to list every wallet and RPC address.
  headers: async () => [{ source: "/:path*", headers: [
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  ] }, { source: "/sw.js", headers: [
    // A cached worker would outlive the deploy that changed it or switched it off.
    { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
    { key: "Content-Type", value: "application/javascript; charset=utf-8" },
  ] }],
  agentRules: false, experimental: { agentUpgrade: false }, transpilePackages: ["@ethcm/api", "@ethcm/contracts", "@ethcm/qr"], images: {
  // WebP only: Next encodes AVIF at 5/8 of the quality asked, which is visibly softer on these pictures.
  formats: ["image/webp"],
  qualities: [90],
  minimumCacheTTL: 31536000,
  // The widest picture is 1920px.
  deviceSizes: [640, 828, 1080, 1200, 1536, 1920],
  imageSizes: [128, 256, 384, 512],
} };
export default config;
