import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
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
