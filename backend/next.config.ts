import type { NextConfig } from "next";

// Read at build time, not per request: FRONTEND_ORIGIN must be set in the build environment.
const frontendOrigin = process.env.FRONTEND_ORIGIN || "http://localhost:3000";

const config: NextConfig = {
  transpilePackages: ["@ethcm/api", "@ethcm/qr"],
  // Otherwise `next dev` writes its own AGENTS.md into backend/, competing with the repo's rules.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: frontendOrigin },
          { key: "Access-Control-Allow-Methods", value: "GET, POST, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "content-type" },
          { key: "Vary", value: "Origin" },
        ],
      },
    ];
  },
};

export default config;
