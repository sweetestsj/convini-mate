import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produce a minimal standalone server bundle for fast Docker builds & startups
  output: "standalone",
};

export default nextConfig;
