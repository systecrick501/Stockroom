import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "bwip-js"],
  devIndicators: false,
};

export default nextConfig;
