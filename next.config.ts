import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Client router cache: dynamic route navigations (the People/Companies
    // lists pages) are reused for 30s, so switching tabs is instant instead of
    // re-fetching every visit. Mutations call router.refresh(), so edits still
    // appear immediately.
    staleTimes: {
      dynamic: 30,
      static: 30,
    },
  },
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
