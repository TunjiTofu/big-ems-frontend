import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Its badge covers the sidebar's foot and the phone's bottom bar. Errors still show.
  devIndicators: false,
  cacheComponents: true,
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
