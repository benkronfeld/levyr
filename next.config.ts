import type { NextConfig } from "next";

import { assertDemoEnv, isDemo } from "./lib/demo/mode";
import { DEMO_URL } from "./lib/landing/demo-url";

// The demo must not build while any production variable is set.
assertDemoEnv();

/** Keeps the public demo out of search results. */
const demoHeaders: NextConfig["headers"] = async () => [
  {
    source: "/:path*",
    headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
  },
];

/** `/demo` on the real app sends visitors to the demo deployment. */
const demoRedirect: NextConfig["redirects"] = async () =>
  DEMO_URL ? [{ source: "/demo", destination: DEMO_URL, permanent: false }] : [];

const nextConfig: NextConfig = {
  // `npm run dev:demo` builds apart, so it can run beside `npm run dev`.
  distDir: process.env.DEMO_DIST_DIR || ".next",
  ...(isDemo() ? { headers: demoHeaders } : { redirects: demoRedirect }),
  experimental: {
    // Client router cache. Pages fetched ahead (lib/use-prefetch-pages.ts) are
    // `static` here: kept two minutes, so moving within a section is instant.
    // Mutations call router.refresh(), so edits still appear immediately.
    staleTimes: {
      dynamic: 30,
      static: 120,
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
