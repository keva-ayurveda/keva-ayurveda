import * as Sentry from "@sentry/nextjs";

/*
 * Sentry on the Node side of the storefront (server components, route handlers, the proxy). Loaded by
 * instrumentation.ts. Off without a DSN. `serveTunnelIntegration` answers the browser SDK's tunnel
 * requests (instrumentation-client.ts) and forwards them to Sentry. The release is set at build time by
 * withSentryConfig (next.config.ts) from the Vercel commit.
 */
const dsn = (process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN)?.trim();
const isDev = process.env.NODE_ENV === "development";

Sentry.init({
  dsn,
  enabled: !!dsn,
  // environment: left to the SDK, which reads SENTRY_ENVIRONMENT, then Vercel's environment (preview vs production), then NODE_ENV.
  tracesSampleRate: isDev ? 1.0 : 0.1,
  integrations: [
    Sentry.serveTunnelIntegration(),
    // Server-side console warnings and errors as logs, next to the error they belong to. Info is not sent.
    Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
  ],
  // Visitors' data stays out: no IP, cookies, bodies or query strings; shapes and identifiers only.
  dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
  // Setup reviewed against the SDK's checklist (node_modules/@sentry/nextjs/SETUP_CHECKLIST.md); stops the build hint.
  _experiments: { agentSetupComplete: true },
});
