/**
 * Sentry for the API. index.ts loads this before anything else, so the SDK wraps Fastify, the HTTP
 * server, Postgres and fetch before they are imported (see the note there).
 *
 * Off unless SENTRY_DSN is set: a client without a Sentry project runs exactly as before. The engine
 * knows no client, so the DSN, the environment and the release all come from the environment: NODE_ENV
 * names the environment and Render sets RENDER_GIT_COMMIT on every deploy.
 */
import './loadenv';
import * as Sentry from '@sentry/node';
import { stripQueryParams } from './lib/log-redact';

const dsn = process.env.SENTRY_DSN?.trim();
const production = process.env.NODE_ENV === 'production';

/** Anything that looks like an email address or a phone number, in text that could quote a customer. */
function scrub(text: string): string {
  return stripQueryParams(text)
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/(?<!\w)\+?\d[\d\s().-]{8,}\d(?!\w)/g, '[number]');
}

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
    release: process.env.SENTRY_RELEASE ?? process.env.RENDER_GIT_COMMIT,
    // Every request locally. In production a sample: the latency dashboard's percentiles are computed
    // from it, so keep SENTRY_TRACES_SAMPLE_RATE high while traffic is low and lower it as it grows.
    tracesSampleRate: production ? Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? '0.25') : 1.0,
    // Structured logs (on by default in this SDK): warn and above from Fastify's pino logger, tied to
    // the request's trace. The info line per request stays in Render's logs only.
    integrations: [Sentry.pinoIntegration({ log: { levels: ['warn', 'error', 'fatal'] } })],
    // No trace headers on calls to Razorpay, Shiprocket, Meta or Supabase: nothing there reads them.
    tracePropagationTargets: [],
    // Health checks (Render, the keep-awake workflow) are not traffic worth a trace.
    ignoreSpans: [
      { attributes: { 'http.target': '/health' } },
      { attributes: { 'url.path': '/health' } },
      { name: /^GET \/health$/ },
    ],
    // Customers' data stays out of Sentry, the same rule as the server log (lib/log-redact.ts): shapes
    // and identifiers, never bodies, cookies, query strings (a tracking contact), bound SQL values or
    // local variables.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { deny: ['x-cart-token', 'x-mcp-', 'forwarded', '-ip', 'via'] },
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
    beforeSend(event) {
      // Driver and validation messages quote the offending values ("Key (email)=(…) already exists").
      for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = scrub(ex.value);
      if (event.message) event.message = scrub(event.message);
      return event;
    },
    beforeSendLog(log) {
      if (typeof log.message === 'string') log.message = scrub(log.message);
      for (const [key, value] of Object.entries(log.attributes ?? {})) {
        if (typeof value === 'string' && /err|message|stack/i.test(key)) log.attributes![key] = scrub(value);
      }
      return log;
    },
  });
}
