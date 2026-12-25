import * as Sentry from "@sentry/nextjs";

/*
 * Next's instrumentation hook. `register` loads the Sentry config for the runtime that is starting;
 * `onRequestError` reports errors from server components, route handlers and the proxy.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("./sentry.edge.config");
}

export const onRequestError = Sentry.captureRequestError;
