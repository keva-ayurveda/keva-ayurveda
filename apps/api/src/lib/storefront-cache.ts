import type { FastifyInstance, FastifyRequest } from 'fastify';

/**
 * Purges the storefront's catalogue cache after an admin write.
 *
 * The storefront no longer renders the catalogue per request — it caches each page and each
 * Supabase read under a tag and serves them from the CDN, which is what removed a ~400ms
 * origin round trip from every product view (see apps/storefront/lib/cache.ts). That is only
 * safe if something deletes the cached copy the instant the underlying row changes. This is
 * that something.
 *
 * Implemented as an `onResponse` hook rather than as calls inside the route handlers, and
 * that is deliberate:
 *
 *  - apps/api/src/routes/admin.ts is ~2,100 lines with product and collection writes spread
 *    across create, update, delete, variant, media, metafield and membership paths. Adding a
 *    purge to each is a long diff, and the failure mode of forgetting one is silent: a stale
 *    price that nobody notices until a customer is charged the wrong amount.
 *  - A hook keyed on method + path catches every one of those paths, including the ones added
 *    after this file was written.
 *  - It runs after the response is sent, so a slow or unreachable storefront cannot add
 *    latency to the admin's save.
 *
 * The purge is best-effort by construction. If it fails, the storefront's own
 * CATALOG_MAX_STALE_SECONDS backstop bounds the damage; failures are logged at warn so a
 * persistently broken secret is visible rather than silent.
 */

/** Must match apps/storefront/lib/cache.ts. */
const CATALOG_TAG = 'catalog';
/** Blog writes purge the blog's own tag, not the catalogue (Keva-owned; see BLOG.md). */
const BLOG_PREFIX = '/v1/admin/blog';
const BLOG_TAG = 'blog';
/** yoga (client module, see YOGA.md): admin course writes purge the `yoga` tag, and so does the Aureva send when it corrects a course's status. Enrolment writes purge nothing. */
const YOGA_PREFIX = '/v1/admin/yoga/courses';
const YOGA_TAG = 'yoga';

const STOREFRONT_URL = process.env.APP_BASE_URL;
const SECRET = process.env.REVALIDATE_SECRET;

/**
 * Writes under these prefixes can change what a catalogue page renders.
 *
 * `/v1/admin/products` and `/v1/admin/collections` cover the obvious ones. Reviews are
 * included because an approved or deleted review moves the rating summary rendered on the
 * product page. Settings are included because the announcement bar and shipping copy are
 * rendered into cached pages.
 *
 * Orders, staff, notifications and discounts are deliberately absent — none of them change a
 * catalogue page, and purging on every order would evict the cache under exactly the traffic
 * it exists to serve.
 */
const PURGING_PREFIXES = [
  '/v1/admin/products',
  '/v1/admin/collections',
  '/v1/admin/reviews',
  '/v1/admin/settings',
  '/v1/admin/content-blocks',
  BLOG_PREFIX,
  YOGA_PREFIX, // yoga (client module, see YOGA.md)
];

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function shouldPurge(req: FastifyRequest, statusCode: number): boolean {
  if (!MUTATING_METHODS.has(req.method)) return false;
  // Only successful writes. A rejected save changed nothing and must not evict anything.
  if (statusCode < 200 || statusCode >= 300) return false;
  // `req.url` carries the query string; compare against the path only.
  const path = req.url.split('?')[0] ?? '';
  return PURGING_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * One coarse tag rather than a computed set of per-handle tags.
 *
 * Deriving the exact handles touched by a write means reading the request body, the route
 * params and — for a delete — the row that no longer exists, in a hook that deliberately does
 * not have the handler's context. Getting that wrong fails silently and leaves a stale price,
 * which is the one outcome this whole mechanism exists to prevent.
 *
 * `catalog` is on every cached catalogue read, so purging it drops all of them. The cost is a
 * cache rebuild on the next request to each page — one Supabase query per page, on a
 * storefront where admin writes are occasional and reads are constant. The correctness is
 * worth more than the rebuild.
 */
async function purge(app: FastifyInstance, tag: string = CATALOG_TAG): Promise<void> {
  if (!STOREFRONT_URL || !SECRET) return;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${STOREFRONT_URL.replace(/\/$/, '')}/api/revalidate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-revalidate-secret': SECRET },
      body: JSON.stringify({ tags: [tag] }),
      signal: controller.signal,
    });
    if (!res.ok) {
      app.log.warn(
        { status: res.status },
        'storefront cache purge rejected — catalogue may serve stale data until it expires',
      );
    }
  } catch (err) {
    app.log.warn({ err }, 'storefront cache purge failed');
  } finally {
    clearTimeout(timeout);
  }
}

export const purgeYogaTag = (warn: (obj: unknown, msg?: string) => void = () => {}) => purge({ log: { warn } } as unknown as FastifyInstance, YOGA_TAG); // yoga (client module, see YOGA.md)

export function registerStorefrontCachePurge(app: FastifyInstance): void {
  if (!STOREFRONT_URL || !SECRET) {
    app.log.warn(
      'APP_BASE_URL or REVALIDATE_SECRET unset — storefront catalogue cache will not be purged on write, ' +
        'and edits will take up to CATALOG_MAX_STALE_SECONDS to appear',
    );
    return;
  }

  app.addHook('onResponse', async (req, reply) => {
    if (!shouldPurge(req, reply.statusCode)) return;
    // Not awaited into the response path — onResponse has already sent it. Errors are
    // handled inside `purge`, so this cannot reject and take out the hook chain.
    const path = req.url.split('?')[0] ?? '';
    const tag = path.startsWith(BLOG_PREFIX)
      ? BLOG_TAG
      : path.startsWith(YOGA_PREFIX) // yoga (client module, see YOGA.md)
        ? YOGA_TAG
        : CATALOG_TAG;
    void purge(app, tag);
  });
}
