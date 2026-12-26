import type { NextConfig } from "next";

// Our agent rules live in the repo root and in frontend/CLAUDE.md.
const config: NextConfig = { agentRules: false };
export default config;
