import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every screen depends on the signed-in user, so pages render per request instead of being prerendered.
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
