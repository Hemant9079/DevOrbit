import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  async rewrites() {
    return [{ source: "/api/health", destination: (process.env.API_ORIGIN || "http://127.0.0.1:4000") + "/health" }];
  }
};
export default config;
