import { config as configureZod } from "zod/v4/core";
import { loadSentry } from "@/lib/sentry-client";

// Zod prueba `Function("")` para compilar validadores más rápidos. La CSP no
// permite eval, así que esa prueba quedaría registrada como violación en cada
// formulario. Sin JIT valida igual, con la ruta normal.
configureZod({ jitless: true });

void loadSentry();

export function onRouterTransitionStart(href: string, navigationType: string) {
  void loadSentry().then((sentry) => sentry?.captureRouterTransitionStart(href, navigationType));
}
