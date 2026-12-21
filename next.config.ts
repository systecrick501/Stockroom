import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone is for the Docker image. Grok Build publish still runs `next build` / `next start`.
  output: "standalone",
  // Keep `next build` / `next start` off the live `next dev` folder. A production
  // build writing into `.next` while the dev server is running 404s CSS and JS.
  distDir: process.env.NODE_ENV === "production" ? ".next-prod" : ".next",
  serverExternalPackages: ["@electric-sql/pglite", "bwip-js", "pg"],
  devIndicators: false,
};

export default nextConfig;
