import type { NextConfig } from "next";

const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "/convinimate").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // Produce a minimal standalone server bundle for fast Docker builds & startups
  output: "standalone",
  ...(basePath ? { basePath } : {}),
};

export default nextConfig;
