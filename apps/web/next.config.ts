import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  output: process.env.NEXT_STANDALONE === "1" ? "standalone" : undefined,
  async rewrites() {
    const origin = process.env.API_ORIGIN || "http://127.0.0.1:4000";
    return ["health", "projects", "tasks", "auth", "workspaces", "repositories", "entries", "delivery", "infrastructure", "monitoring", "assistance"].map(resource => ({
      source: `/api/${resource}/:path*`,
      destination: `${origin}/${resource}/:path*`,
    }));
  }
};
export default config;
