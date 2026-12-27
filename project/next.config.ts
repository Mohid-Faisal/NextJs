import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdf-parse", "pdfjs-dist", "@napi-rs/canvas"],
  poweredByHeader: false,
  compress: true,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    workerThreads: false,
    cpus: 1,
    staticGenerationMaxConcurrency: 1,
    optimizePackageImports: [
      "lucide-react",
      "recharts",
      "date-fns",
      "framer-motion",
      "react-icons",
      "lodash",
      "d3-geo",
      "topojson-client",
    ],
  },

  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.psswwe.com" }],
        destination: "https://psswwe.com/:path*",
        permanent: true,
      },
    ];
  },

  // Security headers applied to every response.
  async headers() {
    // Pragmatic CSP: locks down object/frame/base injection vectors while
    // allowing the third parties the app actually uses (Crisp chat,
    // flagcdn images, jsdelivr TopoJSON, MapLibre demo tiles).
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://client.crisp.chat",
      "style-src 'self' 'unsafe-inline' https://client.crisp.chat",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://client.crisp.chat wss://client.crisp.chat https://cdn.jsdelivr.net https://api.getsafepay.com https://sandbox.api.getsafepay.com",
      "frame-src 'self' https://getsafepay.com https://sandbox.getsafepay.com https://sandbox.api.getsafepay.com https://maps.google.com https://www.google.com",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join("; ");

    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-App-Build", value: "2026-11-08-v1" },
        ],
      },
      {
        source: "/((?!embed(?:/|$)).*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // PHASE 1 (report-only): observe violations before enforcing.
          // Once clean for a week, move this value to the enforcing
          // "Content-Security-Policy" header below.
          { key: "Content-Security-Policy-Report-Only", value: csp },
        ],
      },
      {
        source: "/embed/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors *" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/dashboard/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },

  eslint: {
    // SECURITY/quality: build now fails on ESLint errors (warnings allowed).
    ignoreDuringBuilds: false,
  },
  typescript: {
    // SECURITY/quality: build now fails on TypeScript errors.
    ignoreBuildErrors: false,
  },
};

export default nextConfig;
