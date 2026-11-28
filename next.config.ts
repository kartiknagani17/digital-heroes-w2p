import type { NextConfig } from "next";

/**
 * Next.js configuration.
 *
 * - `serverExternalPackages`: resvg ships a native binary per platform, so it must
 *   be required at runtime instead of bundled.
 * - `outputFileTracingIncludes`: the print-file engine reads the TTF fonts from
 *   /public/fonts on the server. Static files in /public are normally served by the
 *   CDN only, so we explicitly trace them into the serverless functions that render
 *   print files, proofs, invoices and the gallery.
 */
const nextConfig: NextConfig = {
  serverExternalPackages: ["@resvg/resvg-js"],
  outputFileTracingIncludes: {
    "/**": ["./public/fonts/**/*"],
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }],
  },
  experimental: {
    serverActions: { bodySizeLimit: "12mb" },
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
