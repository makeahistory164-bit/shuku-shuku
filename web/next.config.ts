import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // 親フォルダのExpoアプリの package-lock.json をルートと誤認しないようにする
    root: import.meta.dirname,
  },
};

export default nextConfig;
