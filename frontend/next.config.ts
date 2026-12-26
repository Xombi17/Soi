import type { NextConfig } from "next";

// Our agent rules live in the repo root and in frontend/CLAUDE.md.
// @ethcm/qr ships TypeScript source, so Next has to compile it.
const config: NextConfig = { agentRules: false, experimental: { agentUpgrade: false }, transpilePackages: ["@ethcm/qr"], images: { qualities: [75, 90] } };
export default config;
