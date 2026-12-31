import type { NextConfig } from "next";
import { execFileSync } from "node:child_process";

function deploymentId(): string | undefined {
  const configured = process.env.NEXT_DEPLOYMENT_ID || process.env.DEPLOYMENT_VERSION;
  if (configured) return configured;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
}

const nextConfig: NextConfig = {
  deploymentId: deploymentId(),
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "dibfrhhoslucjgvoszto.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
};

export default nextConfig;
