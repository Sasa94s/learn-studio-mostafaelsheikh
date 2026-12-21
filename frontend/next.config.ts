import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The studio is fully static (all data loads in the browser), so `npm run build:static`
  // writes plain files to out/ for Cloudflare Pages (free tier). `npm run build` keeps `next start`.
  output: process.env.STATIC_EXPORT === "1" ? "export" : undefined,
  // Allow importing ../shared (blueprint schema shared with the FastAPI backend).
  experimental: {
    externalDir: true,
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
