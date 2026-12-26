/**
 * Logger options for the API: what a request log line contains, and what is never written.
 *
 * Fastify's default request serializer logs the full URL, and some public routes take personal
 * data in the query string — `GET /v1/track?number=…&contact=<email or phone>` (kept as GET for
 * existing clients), `GET /v1/newsletter/unsubscribe?token=…` (the token encodes the address).
 * Render keeps those logs and anyone with dashboard access can read them. So the request line is
 * rebuilt from parts that are safe by construction — the path without its query, the route
 * template — instead of trying to scrub a URL after the fact.
 *
 * `redact` is the second layer, for objects a handler logs itself (`req.log.info({ body })`) and
 * for driver errors that carry the failing row's values. Pino wildcards match one level deep, so
 * both the top-level key and `*.key` are listed.
 *
 * apps/mcp/src/server.ts carries a copy of this — that service deliberately has no workspace
 * dependencies. Keep the two in step.
 */
import type { FastifyServerOptions } from 'fastify';

const SENSITIVE_KEYS = ['otp', 'token', 'phone', 'email', 'password', 'contact', 'accessToken', 'refreshToken', 'api_key']; // yoga (client module, see YOGA.md): api_key

export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-cart-token"]',
  'req.headers["x-mcp-service-key"]',
  'req.headers["x-mcp-assertion"]',
  'req.headers["x-mcp-customer"]',
  'res.headers["set-cookie"]',
  ...SENSITIVE_KEYS,
  ...SENSITIVE_KEYS.map((k) => `*.${k}`),
  // Postgres / Drizzle errors: `detail` quotes the conflicting values, `params`/`parameters` are the
  // query's bound values (addresses, phone numbers). The message and code stay readable.
  'err.detail',
  'err.params',
  'err.parameters',
  'err.cause.detail',
  'err.cause.params',
  'err.cause.parameters',
];

/**
 * Drizzle's query error puts every bound value (names, phones, addresses) in its message, after
 * `params:`. Cut that part out, up to the first stack line, and keep the SQL.
 */
export function stripQueryParams(text: string): string {
  return text.replace(/\nparams: [\s\S]*?(?=\n\s+at |$)/g, '\nparams: [redacted]');
}

/** An error for the log: no bound values, and the driver's own code and reason, which Drizzle puts under `cause`. */
export function serializeError(err: unknown): unknown {
  if (!(err instanceof Error)) return err;
  const e = err as Error & Record<string, unknown>;
  const cause = e.cause instanceof Error ? (e.cause as Error & { code?: unknown }) : undefined;
  return {
    ...e,
    type: e.name,
    message: stripQueryParams(e.message),
    stack: stripQueryParams(e.stack ?? ''),
    params: undefined,
    ...(cause ? { cause: { type: cause.name, code: cause.code, message: stripQueryParams(cause.message) } } : {}),
  };
}

/** Path only — everything after `?` is dropped, never logged. */
export function pathOnly(url: string | undefined): string {
  if (!url) return '';
  const q = url.indexOf('?');
  return q === -1 ? url : url.slice(0, q);
}

type LoggerOptions = Exclude<NonNullable<FastifyServerOptions['logger']>, boolean>;

export const loggerOptions: LoggerOptions = {
  level: process.env.LOG_LEVEL || 'info',
  redact: { paths: REDACT_PATHS, censor: '[redacted]' },
  serializers: {
    err: serializeError as (err: unknown) => { type: string; message: string; stack: string },
    req(req) {
      return {
        method: req.method,
        url: pathOnly(req.url),
        // The matched pattern (`/v1/orders/:number`) groups log lines by endpoint; undefined on a 404.
        route: req.routeOptions?.url,
        id: req.id,
        // With trustProxy configured this is the shopper's address, not Render's load balancer.
        remoteAddress: req.ip,
      };
    },
  },
};
