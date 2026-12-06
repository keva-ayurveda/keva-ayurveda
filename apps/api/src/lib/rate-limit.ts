/**
 * Rate-limit policy beyond the global 100/min per IP in index.ts.
 *
 * Route files own their own limits where they can (`config.rateLimit` next to the handler, as in
 * routes/orders.ts and routes/newsletter.ts). The two groups here are applied by URL instead, from
 * one `onRoute` hook, because their limits are a policy over many handlers rather than a property
 * of one: every admin mutation, and the two checkout steps that create Razorpay orders.
 *
 * `registerRouteLimits` must be called *before* @fastify/rate-limit is registered: the plugin
 * reads `config.rateLimit` in its own onRoute hook, and onRoute hooks run in registration order.
 * A route that already declares `config.rateLimit` is left alone — the route file wins.
 */
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest, RouteOptions } from 'fastify';
import type { RateLimitOptions, RateLimitPluginOptions } from '@fastify/rate-limit';
import { Redis } from 'ioredis';
import { getUserId } from './auth';

const short = (v: string) => createHash('sha256').update(v).digest('base64url').slice(0, 22);

/**
 * Checkout key: the signed-in shopper, else their cart, else their address. Keying on identity
 * rather than IP matters in India specifically — mobile carriers put thousands of shoppers behind
 * one carrier-grade NAT address, and a per-IP limit of 10 would lock them out of each other's
 * checkouts. The user id is the *verified* one (getUserId checks the token, cached for a minute),
 * so a forged or random bearer cannot pick someone else's bucket; it just falls through. The cart
 * token is hashed so raw tokens never become store keys.
 */
async function checkoutKey(req: FastifyRequest): Promise<string> {
  const userId = await getUserId(req).catch(() => null);
  if (userId) return `user:${userId}`;
  const cart = req.headers['x-cart-token'];
  if (typeof cart === 'string' && cart.length > 0 && cart.length <= 256) return `cart:${short(cart)}`;
  return `ip:${req.ip}`;
}

/** Staff mutations: per verified staff account; an invalid token shares its caller's IP bucket. */
async function staffKey(req: FastifyRequest): Promise<string> {
  const userId = await getUserId(req).catch(() => null);
  return userId ? `staff:${userId}` : `ip:${req.ip}`;
}

const CHECKOUT_LIMIT: RateLimitOptions = { max: 10, timeWindow: '1 minute', keyGenerator: checkoutKey };
const ADMIN_MUTATION_LIMIT: RateLimitOptions = { max: 120, timeWindow: '1 minute', keyGenerator: staffKey };

/**
 * Return-photo upload URLs (routes/orders.ts, set on the route as `config.rateLimit`): per
 * verified customer. Each URL lets one file into private storage, so this is the brake on using
 * the bucket as free hosting — a return takes at most 5 photos; 20 leaves room for retries.
 */
export const RETURN_PHOTO_UPLOAD_LIMIT: RateLimitOptions = {
  max: 20,
  timeWindow: '10 minutes',
  keyGenerator: async (req) => {
    const userId = await getUserId(req).catch(() => null);
    return userId ? `return-photo:${userId}` : `ip:${req.ip}`;
  },
};

/**
 * Prescription upload URL and registration (routes/prescriptions.ts, set on each route as
 * `config.rateLimit`): per verified customer. An order needs one prescription; 10 leaves room for
 * a retaken photo or two without letting the private bucket become free hosting.
 */
export const PRESCRIPTION_UPLOAD_LIMIT: RateLimitOptions = {
  max: 10,
  timeWindow: '10 minutes',
  keyGenerator: async (req) => {
    const userId = await getUserId(req).catch(() => null);
    return userId ? `prescription:${userId}` : `ip:${req.ip}`;
  },
};

/**
 * Cart tokens are minted freely, so a per-cart key alone could be dodged by rotating carts. This
 * per-IP ceiling across both checkout steps closes that, set high enough (3× the per-shopper limit)
 * that a shared carrier address still has room for several real shoppers at once.
 */
const CHECKOUT_IP_CEILING = { max: 30, timeWindow: '1 minute' } as const;

const CHECKOUT_ROUTES = new Set(['POST /v1/checkout', 'POST /v1/checkout/verify']);
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function methodsOf(route: RouteOptions): string[] {
  return (Array.isArray(route.method) ? route.method : [route.method]).map((m) => String(m).toUpperCase());
}

function appendHook(route: RouteOptions, hook: (req: FastifyRequest, reply: FastifyReply) => Promise<void>) {
  const existing = route.onRequest;
  route.onRequest = existing ? [...(Array.isArray(existing) ? existing : [existing]), hook] : [hook];
}

export function registerRouteLimits(app: FastifyInstance): void {
  // Built on first use: createRateLimit is decorated by @fastify/rate-limit, registered after this.
  let ceiling: ReturnType<FastifyInstance['createRateLimit']> | null = null;
  const checkoutIpCeiling = async (req: FastifyRequest, reply: FastifyReply) => {
    ceiling ??= app.createRateLimit({ ...CHECKOUT_IP_CEILING, keyGenerator: (r) => `checkout-ip:${r.ip}` });
    const res = await ceiling(req);
    if (res.isAllowed || !res.isExceeded) return;
    reply.header('retry-after', res.ttlInSeconds);
    reply.code(429).send({ error: 'rate_limited' });
    return reply;
  };

  app.addHook('onRoute', (route) => {
    if (route.config && 'rateLimit' in route.config) return;
    const methods = methodsOf(route);
    const url = route.url;

    let limit: RateLimitOptions | null = null;
    if (methods.some((m) => CHECKOUT_ROUTES.has(`${m} ${url}`))) {
      limit = CHECKOUT_LIMIT;
      appendHook(route, checkoutIpCeiling);
    } else if ((url === '/v1/admin' || url.startsWith('/v1/admin/')) && methods.every((m) => !READ_METHODS.has(m))) {
      limit = ADMIN_MUTATION_LIMIT;
    }
    if (limit) route.config = { ...(route.config ?? {}), rateLimit: limit };
  });
}

/**
 * Where the counters live. In memory by default, which is correct for exactly one API instance;
 * with two or more, each keeps its own counts and every limit is silently multiplied by the
 * instance count. REDIS_URL (Render Key Value's internal URL) shares them.
 *
 * Fails open: if Redis is unreachable, requests are let through (`skipOnError`) rather than every
 * request 500ing — a rate limiter outage must not become a store outage. Short timeouts keep a
 * dead Redis from adding latency to each request while it is down.
 */
export function rateLimitStoreOptions(
  log: { info: (msg: string) => void; warn: (msg: string) => void },
): Pick<RateLimitPluginOptions, 'redis' | 'skipOnError'> {
  const url = process.env.REDIS_URL?.trim();
  if (!url) {
    log.info('rate limits: in-memory store (set REDIS_URL when running more than one API instance)');
    return {};
  }
  // No offline queue: while disconnected a command fails at once (and the request is let through)
  // instead of waiting out reconnect attempts.
  const redis = new Redis(url, { connectTimeout: 500, maxRetriesPerRequest: 1, enableOfflineQueue: false });
  let lastWarn = 0;
  redis.on('error', (err: Error) => {
    // ioredis emits on every reconnect attempt; once a minute is enough to see it in the log.
    if (Date.now() - lastWarn < 60_000) return;
    lastWarn = Date.now();
    log.warn(`rate limits: Redis unavailable, failing open (${err.message})`);
  });
  log.info('rate limits: shared Redis store');
  return { redis, skipOnError: true };
}
