import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// CSP que SÍ se aplica: bloquea embeber la tienda en otros sitios (clickjacking),
// <base> y <object> inyectados y formularios hacia otros dominios. No afecta scripts ni imágenes.
const enforcedCsp = [
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");

// CSP completa en modo "Report-Only": no bloquea nada, solo registra en la consola del navegador
// lo que bloquearía. Revisarla en producción y, cuando esté limpia, pasarla a enforced.
// Usa 'unsafe-inline' porque la app usa cacheComponents (render estático), incompatible con nonces.
const reportOnlyCsp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://connect.facebook.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com https://images.unsplash.com https://media.istockphoto.com https://*.google-analytics.com https://*.googletagmanager.com https://www.facebook.com",
  "media-src 'self' blob: https://res.cloudinary.com",
  "font-src 'self' data:",
  "connect-src 'self' https://api.cloudinary.com https://*.ingest.sentry.io https://*.sentry.io https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://www.facebook.com https://connect.facebook.net",
  "frame-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: enforcedCsp },
  { key: "Content-Security-Policy-Report-Only", value: reportOnlyCsp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
];

const nextConfig: NextConfig = {
  // Las pruebas E2E aisladas compilan en su propia carpeta (con los datos de la rama de pruebas)
  distDir: process.env.E2E_DIST_DIR ?? ".next",
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  cacheComponents: true,
  experimental: {
    // Sin caché de Turbopack en disco: reutilizaba una versión vieja de globals.css
    // (el sitio publicado quedaba con colores y tipografía anteriores).
    turbopackFileSystemCacheForDev: false,
    turbopackFileSystemCacheForBuild: false,
  },
  partialPrefetching: true,
  serverExternalPackages: [
    "ws",
    "@prisma/adapter-neon",
    "@neondatabase/serverless",
    "cloudinary",
  ],
  images: {
    // AVIF primero (conserva mejor las texturas a igual peso); WebP de respaldo
    formats: ["image/avif", "image/webp"],
    // 90 para las fotos de producto y los banners; 75 para el resto
    qualities: [75, 90],
    // Las URLs de Cloudinary llevan versión: se pueden cachear 31 días
    minimumCacheTTL: 2678400,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "media.istockphoto.com",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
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

// Sentry: sube los source maps solo si SENTRY_AUTH_TOKEN está definida (Vercel)
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  widenClientFileUpload: true,
});
