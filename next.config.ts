import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hide the dev-mode badge so screenshots and the recorded demo show only the app.
  devIndicators: false,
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
