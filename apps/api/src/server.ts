import './loadenv';
import { captureApiError } from './lib/posthog';
import { brand } from './lib/brand';
import Fastify, { type FastifyError } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import compress from '@fastify/compress';
import rateLimit from '@fastify/rate-limit';
import { parseServerEnv } from '@store/config/env';
import { supabaseAdmin } from './lib/supabase';
import { catalogRoutes } from './routes/catalog';
import { contentRoutes } from './routes/content';
import { blogRoutes } from './routes/blog';
import { swarnabinduRoutes } from './routes/swarnabindu'; // swarnabindu (Keva-owned; see SWARNABINDU.md)
import { yogaRoutes } from './routes/yoga'; // yoga (client module, see YOGA.md)
import { adminRoutes } from './routes/admin';
import { cartRoutes } from './routes/cart';
import { checkoutRoutes } from './routes/checkout';
import { shippingWebhookRoutes, webhookRoutes, whatsappWebhookRoutes } from './routes/webhooks';
import { authHookRoutes } from './routes/auth-hooks';
import { orderRoutes } from './routes/orders';
import { wishlistRoutes } from './routes/wishlist';
import { reviewRoutes } from './routes/reviews';
import { newsletterRoutes } from './routes/newsletter';
import { appointmentRoutes } from './routes/appointments';
import { franchiseRoutes } from './routes/franchise'; // franchise (client module, see FRANCHISE.md)
import { consultationRoutes } from './routes/consultation'; // consultation (client module, see CONSULTATION.md)
import { chatRoutes } from './routes/chat';
import { eventRoutes } from './routes/events';
import { mcpRoutes } from './routes/mcp';
import { prescriptionRoutes } from './routes/prescriptions';
import { startJobs } from './jobs';
import { hasServiceKey } from './lib/mcp';
import { startTrackingSync } from './lib/tracking';
import { registerStorefrontCachePurge } from './lib/storefront-cache';
import { loggerOptions } from './lib/log-redact';
import { trustProxyFromEnv } from './lib/trust-proxy';
import { registerRouteLimits, rateLimitStoreOptions } from './lib/rate-limit';
import { warnIfUnsubscribeUnconfigured } from './lib/newsletter';

const env = parseServerEnv();
const app = Fastify({
  // Request lines carry the path and route template, never the query string; credentials and
  // contact details are redacted from anything logged. See lib/log-redact.ts.
  logger: loggerOptions,
  // So request.ip is the shopper, not Render's load balancer. See lib/trust-proxy.ts.
  trustProxy: trustProxyFromEnv(),
  // Fastify's default, pinned so it is a decision rather than an accident. The largest legitimate
  // bodies (admin product saves, Razorpay webhooks) are a few KB; product images go from the admin
  // browser straight to Supabase Storage, never through the API. Applies to the parser below too.
  bodyLimit: 1_048_576,
});
warnIfUnsubscribeUnconfigured(app.log);

// Preserve the raw request body so the Razorpay webhook can verify its HMAC (Backend §12).
app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
  const raw = body as string;
  (_req as unknown as { rawBody?: string }).rawBody = raw;
  if (!raw) return done(null, undefined);
  try {
    done(null, JSON.parse(raw));
  } catch {
    // A 400, not a 500: the caller sent something that isn't JSON. Fixed text, so the body is never echoed.
    done(Object.assign(new Error('invalid_json'), { statusCode: 400 }), undefined);
  }
});

/**
 * Browser origins allowed to call the API.
 *
 * APP_BASE_URL and ADMIN_BASE_URL each stay a *single* canonical origin — APP_BASE_URL is
 * also what order emails and WhatsApp buttons deep-link into, so it cannot become a list.
 * A live site has more than one origin that legitimately reaches the API though: the `www.`
 * alias, and the vercel.app hostname the site is still reachable on. Those go in
 * EXTRA_CORS_ORIGINS (comma-separated) and are additive — miss one and the browser blocks
 * every request from it with a CORS error while the API itself looks perfectly healthy.
 */
function corsOrigins(): string[] {
  const canonical = [
    process.env.APP_BASE_URL ?? 'http://localhost:3000',
    process.env.ADMIN_BASE_URL ?? 'http://localhost:5173',
  ];
  const extra = (process.env.EXTRA_CORS_ORIGINS ?? '').split(',');
  const seen = new Set<string>();
  for (const raw of [...canonical, ...extra]) {
    const origin = raw.trim().replace(/\/$/, '');
    if (!origin) continue;
    seen.add(origin);
    // An apex origin implies its www alias. Vercel 308-redirects www to the apex before any
    // XHR runs, so this is belt-and-braces — but a missing www entry is a silent, confusing
    // failure and the entry costs nothing.
    const url = URL.canParse?.(origin) ? new URL(origin) : null;
    if (url && url.protocol === 'https:' && !url.hostname.startsWith('www.')) {
      seen.add(`${url.protocol}//www.${url.hostname}`);
    }
  }
  return Array.from(seen);
}

/**
 * Local development only: let a phone on the same Wi-Fi use the dev site. Opening
 * `http://192.168.x.x:3000` is a different origin from `http://localhost:3000`, so without this
 * the browser blocks every API call from the phone (add to cart included) while the laptop is
 * fine. Private-range hosts only, and never when NODE_ENV is production.
 */
const LAN_ORIGIN = /^http:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):\d{2,5}$/;
const devLanOrigins: RegExp[] = process.env.NODE_ENV === 'production' ? [] : [LAN_ORIGIN];

/**
 * Security headers. The API answers JSON to fetch() calls, plus one small HTML page (the newsletter
 * unsubscribe confirmation, inline-styled, no script), so the CSP is deny-by-default with inline
 * styles as the only allowance — nothing the API serves should ever run script, load a resource or
 * be framed. HSTS is two years including subdomains. CORP `same-site` blocks other sites from
 * embedding responses as no-cors resources; it does not affect CORS fetches, so the storefront and
 * admin (including their vercel.app fallback origins) are governed by the CORS allowlist alone.
 */
await app.register(helmet, {
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      styleSrc: ["'unsafe-inline'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  strictTransportSecurity: { maxAge: 63_072_000, includeSubDomains: true, preload: false },
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'no-referrer' },
  crossOriginResourcePolicy: { policy: 'same-site' },
});

// Response compression. The host does not compress for us, and the admin's list endpoints
// (products, orders, inventory, the notification feed) are JSON that shrinks five- to tenfold.
// Only replies above the plugin's 1 KiB threshold are compressed, and only when the client asks
// (Accept-Encoding), so webhooks, health checks and small answers are untouched.
await app.register(compress, { global: true });

await app.register(cors, {
  origin: [...corsOrigins(), ...devLanOrigins],
  credentials: true,
  // sentry-trace and baggage: the storefront and admin send them so a page's trace continues into the API
  // (their *_SENTRY_TRACE_API switch). Listed here first, or the browser fails every preflight.
  allowedHeaders: ['authorization', 'content-type', 'x-cart-token', 'idempotency-key', 'sentry-trace', 'baggage'],
  // The admin reads the file name of a CSV export (GET /v1/admin/inventory/export).
  exposedHeaders: ['content-disposition'],
});
// The MCP service is exempt: every shopper's assistant reaches the API from its one server IP, so
// a per-IP cap here would throttle all of them together. It enforces its own per-shopper,
// per-admin and per-IP limits before calling (apps/mcp). The exemption is inherited by every
// per-route limit too. Checkout and admin-mutation limits are attached by URL in
// lib/rate-limit.ts, whose onRoute hook has to exist before the plugin's own.
registerRouteLimits(app);
await app.register(rateLimit, {
  max: 100,
  timeWindow: '1 minute',
  allowList: (req) => hasServiceKey(req),
  ...rateLimitStoreOptions(app.log),
});
// Drops the storefront's cached catalogue pages after an admin write. Registered before the
// routes so its onResponse hook is in place for all of them; it is a no-op for everything
// that is not a successful catalogue mutation. See lib/storefront-cache.ts.
registerStorefrontCachePurge(app);

// Never leak internal exception details (DB/driver errors, stack traces, etc.) to clients.
// Routes that already send a controlled `{ error: 'code' }` body bypass this entirely; this
// only catches errors that escape a route handler uncaught.
app.setErrorHandler((err: FastifyError, req, reply) => {
  req.log.error(err);
  const statusCode = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
  if (statusCode >= 500) {
    // Route pattern, not the URL: groups by endpoint and keeps ids and PINs out of the event.
    // Class and code only — messages can quote customer data. See lib/posthog.ts.
    // Drizzle wraps the driver's error: the SQLSTATE and class are on its cause.
    const source = (err.cause instanceof Error ? err.cause : err) as FastifyError;
    captureApiError({
      route: req.routeOptions?.url ?? 'unknown',
      method: req.method,
      status: statusCode,
      code: err.code ?? source.code,
      errorClass: source.name || source.constructor?.name,
    });
    reply.code(500).send({ error: 'internal_error' });
  } else {
    reply.code(statusCode).send({ error: err.message });
  }
});

app.get('/health', async () => ({
  status: 'ok',
  supabase: supabaseAdmin ? 'configured' : 'not-configured',
  database: env.DATABASE_URL ? 'configured' : 'not-configured',
}));

// Catalog (read-only) endpoints.
await app.register(catalogRoutes);
// Content (read-only): CMS pages.
await app.register(contentRoutes);
await app.register(blogRoutes); // Blog: public reads + /v1/admin/blog (Keva-owned; see BLOG.md).
await app.register(swarnabinduRoutes); // Swarnabindu dates: public read + /v1/admin/swarnabindu (Keva-owned; see SWARNABINDU.md).
await app.register(yogaRoutes); // yoga (client module, see YOGA.md): catalogue, enrol, my enrolments.
// Cart (guest + customer).
await app.register(cartRoutes);
// Checkout / payments.
await app.register(checkoutRoutes);
// Provider webhooks (Razorpay).
await app.register(webhookRoutes);
// WhatsApp Cloud API: delivery receipts + inbound customer messages.
await app.register(whatsappWebhookRoutes);
// Carrier tracking pushes (Shiprocket); the tracking poller is the fallback.
await app.register(shippingWebhookRoutes);
// Supabase Auth hooks: delivers login OTPs over MSG91 SMS.
await app.register(authHookRoutes);
// Customer orders, addresses + guest tracking.
await app.register(orderRoutes);
// Customer wishlist.
await app.register(wishlistRoutes);
// Product reviews (public read + customer write).
await app.register(reviewRoutes);
// Newsletter signup (public write).
await app.register(newsletterRoutes);
// Website booking form (public write; read back only through the admin).
await app.register(appointmentRoutes);
await app.register(franchiseRoutes); // franchise (client module, see FRANCHISE.md): the application form.
await app.register(consultationRoutes); // consultation (client module, see CONSULTATION.md): booking page routes.
// Website chat on the WhatsApp menu (Keva-only, see brand/whatsapp/README.md).
await app.register(chatRoutes);
// Server-side copy of the storefront's Meta Pixel funnel events (public write).
await app.register(eventRoutes);
await app.register(mcpRoutes);
// Customer prescriptions for rx_required products (no-op unless the prescription gate is on).
await app.register(prescriptionRoutes);
// Admin (staff-only) endpoints.
await app.register(adminRoutes);

const port = Number(process.env.PORT ?? 4000);
app
  .listen({ port, host: '0.0.0.0' })
  .then(() => {
    app.log.info(`${brand.name} API listening on :${port}`);
    // Poll the carrier for in-flight shipments (no-op when no carrier is configured).
    startTrackingSync({
      info: (msg) => app.log.info(msg),
      error: (err) => app.log.error(err),
    });
    // Reservation expiry, batch expiry, payment reconciliation.
    startJobs(app);
  })
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
