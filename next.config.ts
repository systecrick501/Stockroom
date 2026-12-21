import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone is for the Docker image. Grok Build publish still runs `next build` / `next start`.
  output: "standalone",
  serverExternalPackages: ["@electric-sql/pglite", "bwip-js", "pg"],
  devIndicators: false,
};

export default nextConfig;
