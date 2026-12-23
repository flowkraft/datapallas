import type { NextConfig } from "next";
import { pageExtensionsOf } from "./lib/page-extensions";

/** The builders' old chat pages: their chat is the Agora window's, on their tab (/agents?chat=<agent> opens it there). */
export const OLD_CHAT_PAGES = ["hephaestus", "hermes", "apollo"];

const nextConfig: NextConfig = {
  output: "standalone",
  pageExtensions: pageExtensionsOf(process.env.NODE_ENV),
  async redirects() {
    return OLD_CHAT_PAGES.map((agent) => ({ source: `/chat2${agent}`, destination: `/agents?chat=${agent}`, permanent: false }));
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  transpilePackages: ["react-markdown"],
  turbopack: {
    // Only the bare name: the agent SDK looks up the Letta Code CLI, which the hub never runs (src/services/letta-code/cli-not-in-hub.js).
    resolveAlias: { "@letta-ai/letta-code": "./src/services/letta-code/cli-not-in-hub.js" },
  },
  // Next.js 16 writes an AGENTS.md (notes for AI coding agents) into this folder on every `next dev`.
  // Off, so the folder stays as shipped.
  agentRules: false,
  // Only `next dev` reads this. Next.js 16.5 refuses its live-reload connection to any address but localhost unless it
  // is listed here, and the pages then stay on "Loading...". A dev server opened at another address (behind a reverse
  // proxy) gets that address from AGORA_ALLOWED_DEV_ORIGINS, comma-separated, wildcards allowed (*.example.com).
  allowedDevOrigins: process.env.AGORA_ALLOWED_DEV_ORIGINS?.split(",").map((o) => o.trim()).filter(Boolean),
  experimental: {
    // Requests pass the middleware, which cuts their body at 10 MB by default: Kilo Code sends its whole transcript,
    // images as base64, on every turn to the OpenAI-compatible endpoint.
    proxyClientMaxBodySize: "64mb",
    agentUpgrade: false,
  },
};

export default nextConfig;
