import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const extraImageHosts = (process.env.NEXT_PUBLIC_IMAGE_HOSTS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  allowedDevOrigins: isDev
    ? [
        "localhost",
        "127.0.0.1",
        "*.localhost",
        "192.168.*.*",
        "10.*.*.*",
        "172.16.*.*",
        "172.17.*.*",
        "172.18.*.*",
        "172.19.*.*",
        "172.2*.*.*",
        "172.30.*.*",
        "172.31.*.*",
        "160.179.*.*",
      ]
    : ["localhost", "127.0.0.1"],
  images: {
    remotePatterns: [
      { protocol: "https" as const, hostname: "*.supabase.co" },
      { protocol: "https" as const, hostname: "*.supabase.in" },
      { protocol: "http" as const, hostname: "localhost" },
      { protocol: "http" as const, hostname: "127.0.0.1" },
      ...extraImageHosts.map((hostname) => ({ protocol: "https" as const, hostname })),
    ],
  },
};

export default nextConfig;
