import type { NextConfig } from "next";

// Our agent rules live in the repo root and in frontend/CLAUDE.md.
// @ethcm/qr ships TypeScript source, so Next has to compile it.
const config: NextConfig = { agentRules: false, experimental: { agentUpgrade: false }, transpilePackages: ["@ethcm/qr"], images: {
  // WebP only: Next encodes AVIF at 5/8 of the quality asked, which is visibly softer on these pictures.
  formats: ["image/webp"],
  qualities: [90],
  minimumCacheTTL: 31536000,
  // The widest picture is 1920px.
  deviceSizes: [640, 828, 1080, 1200, 1536, 1920],
  imageSizes: [128, 256, 384, 512],
} };
export default config;
