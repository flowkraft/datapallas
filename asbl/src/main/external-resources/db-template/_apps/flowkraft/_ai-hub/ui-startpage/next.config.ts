import type { NextConfig } from "next";

/** The builders' old chat pages: their chat is the AI Hub window's, on their tab (/agents?chat=<agent> opens it there). */
export const OLD_CHAT_PAGES = ["hephaestus", "hermes", "apollo"];

const nextConfig: NextConfig = {
  output: "standalone",
  async redirects() {
    return OLD_CHAT_PAGES.map((agent) => ({ source: `/chat2${agent}`, destination: `/agents?chat=${agent}`, permanent: false }));
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  transpilePackages: ["react-markdown"],
  experimental: {
    // Requests pass the middleware, which cuts their body at 10 MB by default: Kilo Code sends its whole transcript,
    // images as base64, on every turn to the OpenAI-compatible endpoint.
    proxyClientMaxBodySize: "64mb",
  },
};

export default nextConfig;
