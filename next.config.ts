import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// CSP aplicada (F1-03). Se revisó en producción en modo "Report-Only" (3/12/2026): la única
// violación era la prueba de eval de Zod, desactivada en instrumentation-client.ts.
// Usa 'unsafe-inline' porque la app usa cacheComponents (render estático), incompatible con nonces.
// Si se agrega un servicio externo (pixel, chat, mapa), sumar su dominio acá o el navegador lo bloquea.
// En desarrollo, Next.js necesita eval para recargar el código en caliente.
const devEval = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${devEval} https://www.googletagmanager.com https://connect.facebook.net`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com https://images.unsplash.com https://media.istockphoto.com https://*.google-analytics.com https://*.googletagmanager.com https://www.google.com https://*.doubleclick.net https://www.facebook.com",
  "media-src 'self' blob: https://res.cloudinary.com",
  "font-src 'self' data:",
  "connect-src 'self' https://api.cloudinary.com https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.sentry.io https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://www.google.com https://*.doubleclick.net https://www.facebook.com https://connect.facebook.net",
  "frame-src 'none'",
  // Bloquea embeber la tienda en otros sitios (clickjacking), <base> y <object> inyectados
  // y formularios hacia otros dominios
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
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
