/**
 * Sentry en el navegador, descargado solo si hay un DSN configurado
 * (`NEXT_PUBLIC_SENTRY_DSN`). Sin DSN, la librería no viaja a ninguna visita.
 */
type SentrySdk = typeof import("./sentry-sdk");

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
let loading: Promise<SentrySdk | null> | null = null;

export function loadSentry(): Promise<SentrySdk | null> {
  if (!dsn) return Promise.resolve(null);
  loading ??= import("./sentry-sdk")
    .then((sdk) => {
      sdk.init({
        dsn,
        environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
        tracesSampleRate: 0.1,
      });
      return sdk;
    })
    .catch(() => null); // El monitoreo nunca debe romper la tienda
  return loading;
}
