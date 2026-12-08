import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // The playoff mock reads its fixtures at runtime in development only; keep them out of the server bundle.
  outputFileTracingExcludes: { "**": ["./mocks/**/*"] },
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "assets.nhle.com", pathname: "/logos/**" }],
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
