import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: {
    ignoreBuildErrors: false,
  },
  // Next.js 16 writes an AGENTS.md (notes for AI coding agents) into this folder on every `next dev`.
  // Off, so the folder stays as shipped.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
