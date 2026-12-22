import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  experimental: {
    optimizePackageImports: ["lucide-react"],
    agentUpgrade: false,
  },
};

export default nextConfig;
