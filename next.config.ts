import type { NextConfig } from "next";

// Every screen in Trainly is personal (it depends on who is logged in), so the
// app renders on each request. Cache Components stay off for the prototype.
const nextConfig: NextConfig = {
  cacheComponents: false,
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
