import type { NextConfig } from "next";

/**
 * Next.js configuration.
 *
 * - `serverExternalPackages`: resvg and @napi-rs/canvas ship a native binary per
 *   platform, and pdf.js loads its worker by relative path, so they are required
 *   at runtime instead of bundled.
 * - `outputFileTracingIncludes`: the print-file engine reads the TTF fonts from
 *   /public/fonts on the server. Static files in /public are normally served by the
 *   CDN only, so we explicitly trace them into the serverless functions that render
 *   print files, proofs, invoices and the gallery. pdf.js (rasterising uploaded
 *   PDF/AI artwork to PNG) also needs its worker, standard fonts, cMaps and wasm.
 */
const nextConfig: NextConfig = {
  serverExternalPackages: ["@resvg/resvg-js", "pdfjs-dist", "@napi-rs/canvas"],
  outputFileTracingIncludes: {
    "/**": [
      "./public/fonts/**/*",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/standard_fonts/**/*",
      "./node_modules/pdfjs-dist/cmaps/**/*",
      "./node_modules/pdfjs-dist/wasm/**/*",
    ],
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }],
  },
  experimental: {
    serverActions: { bodySizeLimit: "12mb" },
  },
  // PRD §13 "HTTPS enforced": Vercel redirects HTTP → HTTPS; HSTS makes browsers
  // remember it (ignored on plain-http localhost). Plus two cheap hardening headers.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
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
