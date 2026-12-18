import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  async rewrites() {
    const origin = process.env.API_ORIGIN || "http://127.0.0.1:4000";
    return ["health", "projects", "tasks", "auth", "workspaces", "repositories", "entries", "delivery", "infrastructure", "monitoring", "assistance"].map(resource => ({
      source: `/api/${resource}/:path*`,
      destination: `${origin}/${resource}/:path*`,
    }));
  }
};
export default config;
