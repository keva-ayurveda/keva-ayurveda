import * as Sentry from "@sentry/nextjs";

/*
 * Sentry in the browser. Off without NEXT_PUBLIC_SENTRY_DSN, so a build with no Sentry project behaves as
 * before. Events travel through this origin (`tunnel`) and the server SDK forwards them
 * (sentry.server.config.ts): ad blockers that drop *.sentry.io requests do not drop ours.
 *
 * Session Replay is not started here. It records the checkout flow only
 * (components/analytics/checkout-replay.tsx), so the replay code ships with those routes and not with
 * the rest of the site. The sample rates below apply once that integration is added.
 *
 * Traces reach the API only when NEXT_PUBLIC_SENTRY_TRACE_API=true: the API must allow the
 * `sentry-trace` and `baggage` headers in CORS first (apps/api/src/server.ts), or every cart and
 * checkout call fails its preflight.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
const isDev = process.env.NODE_ENV === "development";

function apiOrigin(): string | null {
  try {
    const url = process.env.NEXT_PUBLIC_API_URL?.trim();
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
}
const api = process.env.NEXT_PUBLIC_SENTRY_TRACE_API === "true" ? apiOrigin() : null;

Sentry.init({
  dsn,
  enabled: !!dsn,
  // environment: left to the SDK (Vercel's environment, then NODE_ENV).
  tunnel: true,

  // Every page view locally; one in ten in production (raise with traffic).
  tracesSampleRate: isDev ? 1.0 : 0.1,
  tracePropagationTargets: [/^\//, ...(api ? [api] : [])],

  // Checkout flow only (see above): the whole session once the integration is added, always on an error.
  replaysSessionSampleRate: 1.0,
  replaysOnErrorSampleRate: 1.0,

  // A health business: no visitor IP or user agent kept, no query strings (they can carry a tracking contact).
  dataCollection: { userInfo: false, urlQueryParams: false },
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
