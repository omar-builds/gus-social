import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hide the dev-mode badge so screenshots and the recorded demo show only the app.
  devIndicators: false,
  // Lets a second login run at http://127.0.0.1:3000 next to localhost:3000 (separate cookies per address),
  // so the manager and corporate can be signed in side by side for the demo.
  allowedDevOrigins: ["127.0.0.1"],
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
