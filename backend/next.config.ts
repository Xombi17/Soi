import type { NextConfig } from "next";

import { isLocalHost } from "./lib/url";

const LOCAL_FRONTEND = "http://localhost:3000";

// A browser sends Origin as scheme://host[:port], lower case and without a default port. An entry in
// another form would silently allow nothing, so it fails the build.
function frontendOrigins(): string[] {
  const origins = (process.env.FRONTEND_ORIGIN ?? "")
    .split(",")
    .map((entry) => entry.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  for (const origin of origins) {
    const url = URL.parse(origin);
    const http = url?.protocol === "http:" || url?.protocol === "https:";
    if (!http || url.origin !== origin || origin.includes("*")) {
      throw new Error(`FRONTEND_ORIGIN: not an http(s) origin: ${JSON.stringify(origin)}`);
    }
    if (url.protocol === "http:" && !isLocalHost(url.hostname)) {
      throw new Error("FRONTEND_ORIGIN: http:// is only allowed for localhost");
    }
  }
  return origins.length ? origins : [LOCAL_FRONTEND];
}

// `has` values are regular expressions. Anchored here as well, so no host can match a part of one.
const exactly = (text: string) => `^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;

const config: NextConfig = {
  transpilePackages: ["@ethcm/api", "@ethcm/contracts", "@ethcm/qr"],
  // Otherwise `next dev` writes its own AGENTS.md into backend/, competing with the repo's rules.
  agentRules: false,
  poweredByHeader: false,
  experimental: { agentUpgrade: false },
  // Read at build time, not per request: FRONTEND_ORIGIN must be set in the build environment.
  async headers() {
    const source = "/api/:path*";
    return [
      {
        source,
        headers: [
          { key: "Access-Control-Allow-Methods", value: "GET, POST, PUT, PATCH, DELETE, OPTIONS" },
          {
            key: "Access-Control-Allow-Headers",
            value: "authorization, content-type, x-evidence-expires-at, x-evidence-signature, x-firebase-appcheck",
          },
          { key: "Vary", value: "Origin" },
          // Nothing here is a page: a browser must not guess a type, load from it or frame it.
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      // A response can name only one origin, so each allowed one has its own rule.
      ...frontendOrigins().map((origin) => ({
        source,
        has: [{ type: "header" as const, key: "origin", value: exactly(origin) }],
        headers: [{ key: "Access-Control-Allow-Origin", value: origin }],
      })),
    ];
  },
};

export default config;
