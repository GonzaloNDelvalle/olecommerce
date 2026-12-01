import { loadSentry } from "@/lib/sentry-client";

void loadSentry();

export function onRouterTransitionStart(href: string, navigationType: string) {
  void loadSentry().then((sentry) => sentry?.captureRouterTransitionStart(href, navigationType));
}
