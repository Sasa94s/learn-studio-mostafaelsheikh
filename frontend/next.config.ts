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
  // Development only: /docs reads docs/*.md straight from the repository (src/lib/docs/devDocs.ts).
  // Production builds never include the pages; they are published to Firestore instead.
  webpack(config, { dev }) {
    if (dev) config.module.rules.push({ test: /\.md$/, type: "asset/source" });
    return config;
  },
};

export default nextConfig;
