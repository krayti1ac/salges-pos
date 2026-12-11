import type { NextConfig } from "next";
import withPWA from "next-pwa";

const isDev = process.env.NODE_ENV !== "production";
const extraImageHosts = (process.env.NEXT_PUBLIC_IMAGE_HOSTS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  turbopack: {},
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

const pwaConfig = {
  dest: "public",
  register: false,
  skipWaiting: true,
  disable: isDev,
  runtimeCaching: [
    {
      urlPattern: /^https?.*\/api\/.*/i,
      handler: "NetworkFirst",
      options: {
        cacheName: "api-cache",
        expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 },
        networkTimeoutSeconds: 4,
      },
    },
    {
      urlPattern: /^https?.*\/_next\/static\/.*/i,
      handler: "StaleWhileRevalidate",
      options: { cacheName: "next-static" },
    },
    {
      urlPattern: /\.(?:png|jpg|jpeg|svg|webp|ico|woff2?|ttf|otf)$/i,
      handler: "CacheFirst",
      options: {
        cacheName: "images-cache",
        expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 7 },
      },
    },
  ],
};

export default withPWA(pwaConfig)(nextConfig);
