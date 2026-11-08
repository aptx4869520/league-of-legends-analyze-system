import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Data Dragon 圖片本機快取（ADR-071）：public/ddragon/cdn 連到 data/cache/media/ddragon，以靜態檔案提供；
  // 有版本的圖示內容不變，長期快取。沒有的檔案落到 src/app/ddragon/cdn/[...path] 路由下載並存本機。
  async headers() {
    return [
      {
        source: "/ddragon/cdn/:version(\\d+\\.\\d+\\.\\d+)/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/ddragon/cdn/img/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
      },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
