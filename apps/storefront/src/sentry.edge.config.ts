import * as Sentry from "@sentry/nextjs";

/*
 * Sentry for anything Next runs in the Edge runtime. Nothing in this app opts into it today (proxy.ts runs
 * on Node in Next 16), so this is here for the day a route does. Same rules as sentry.server.config.ts.
 */
const dsn = (process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN)?.trim();

Sentry.init({
  dsn,
  enabled: !!dsn,
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
  integrations: [Sentry.serveTunnelIntegration(), Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] })],
  dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
});
