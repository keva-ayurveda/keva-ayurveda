import { useEffect } from 'react';
import { createRoutesFromChildren, matchRoutes, useLocation, useNavigationType } from 'react-router-dom';
import * as Sentry from '@sentry/react';

/**
 * Sentry for the admin. Imported first in main.tsx, so the SDK sees every error from the first render.
 * Off without VITE_SENTRY_DSN: a client without a Sentry project runs exactly as before. The release is
 * stamped at build time by the Sentry Vite plugin (vite.config.ts) when SENTRY_AUTH_TOKEN is set.
 *
 * Traces reach the API only when VITE_SENTRY_TRACE_API=true: the API must allow the `sentry-trace` and
 * `baggage` headers in CORS first (apps/api/src/server.ts), or every admin call fails its preflight.
 */
const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();

function apiOrigin(): string | null {
  try {
    const url = import.meta.env.VITE_API_BASE_URL?.trim();
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
}
const api = import.meta.env.VITE_SENTRY_TRACE_API === 'true' ? apiOrigin() : null;

Sentry.init({
  dsn,
  enabled: !!dsn,
  environment: import.meta.env.VITE_SENTRY_ENVIRONMENT ?? import.meta.env.MODE,
  integrations: [
    // Page loads and in-app navigations as transactions, named by route pattern (/orders/:id).
    Sentry.reactRouterV6BrowserTracingIntegration({
      useEffect,
      useLocation,
      useNavigationType,
      createRoutesFromChildren,
      matchRoutes,
    }),
  ],
  // Every navigation locally; one in five in production (a low-traffic internal tool).
  tracesSampleRate: import.meta.env.DEV ? 1.0 : 0.2,
  tracePropagationTargets: [/^\//, ...(api ? [api] : [])],
  // Staff identity is not inferred (no IP / user agent); query strings can carry search terms.
  dataCollection: { userInfo: false, urlQueryParams: false },
});
