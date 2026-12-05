/**
 * Reconciles Purchase events in Meta against orders in our own database.
 *
 *   pnpm --filter api exec tsx scripts/reconcile-meta-purchases.ts
 *   pnpm --filter api exec tsx scripts/reconcile-meta-purchases.ts --days=14
 *   pnpm --filter api exec tsx scripts/reconcile-meta-purchases.ts --meta-server=4 --meta-web=2
 *
 * The database is the truth. Every order that reached `confirmOrderPaid` (or a no-advance COD
 * placement) has `placed_at` set and should have produced exactly one server-side Purchase and
 * at most one browser Purchase, so:
 *
 *   server count  == orders      anything above means a double send, below means a lost one
 *   browser count <= orders      fewer is normal (ad blockers, ITP); more means a double fire
 *
 * Meta's per-source counts are raw receipts, taken before deduplication, so both copies of one
 * order show up. That is why the two sources are checked separately rather than summed.
 *
 * Meta side: reads the pixel's /stats endpoint with META_STATS_TOKEN (falling back to
 * META_CAPI_TOKEN). The CAPI token is a write-only conversions token on most setups and fails
 * with "(#100) Missing Permission" when asked to read; a system-user token with `ads_read` fixes
 * that. Until then, pass the counts yourself with --meta-server / --meta-web (Events Manager,
 * or the Meta Ads connector's dataset stats filtered to Purchase and WEB_ONLY / SERVER_ONLY).
 *
 * Only whole hours are compared. Meta buckets stats by hour and lags by a few minutes, so the
 * window ends at the start of the current hour; an order placed a minute ago is never reported
 * as missing.
 *
 * Read-only against the database and Meta. Exits 1 on a mismatch, so it can run from cron or CI.
 */
import { config } from 'dotenv';
import { and, gte, lt, notInArray } from 'drizzle-orm';

config({ path: new URL('../../../.env', import.meta.url).pathname });
const { db, schema } = await import('@store/db');

const GRAPH_VERSION = 'v21.0';
const HOUR_MS = 3_600_000;

const args = process.argv.slice(2);
const flag = (name: string): string | undefined =>
  args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

// Meta only retains 28 days of event stats.
const days = Math.min(Math.max(Number(flag('days') ?? 7) || 7, 1), 28);
const end = new Date(Math.floor(Date.now() / HOUR_MS) * HOUR_MS);
const start = new Date(end.getTime() - days * 24 * HOUR_MS);

if (!db) {
  console.error('DATABASE_URL is not set in the root .env');
  process.exit(1);
}

/** Purchase receipts Meta holds for one source over the window, or null if it can't be read. */
async function metaCount(source: 'SERVER_ONLY' | 'WEB_ONLY'): Promise<number | null> {
  const manual = flag(source === 'SERVER_ONLY' ? 'meta-server' : 'meta-web');
  if (manual !== undefined) return Number(manual);

  const pixelId = process.env.META_PIXEL_ID;
  const token = process.env.META_STATS_TOKEN || process.env.META_CAPI_TOKEN;
  if (!pixelId || !token) return null;

  const url =
    `https://graph.facebook.com/${GRAPH_VERSION}/${pixelId}/stats` +
    `?aggregation=event&event=Purchase&event_source=${source}` +
    `&start_time=${Math.floor(start.getTime() / 1000)}&end_time=${Math.floor(end.getTime() / 1000)}` +
    `&access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url);
  const body = (await res.json()) as {
    error?: { message: string };
    data?: { data?: { value: string; count: number }[] }[];
  };
  if (body.error) {
    console.error(`Meta ${source}: ${body.error.message}`);
    return null;
  }
  return (body.data ?? [])
    .flatMap((bucket) => bucket.data ?? [])
    .filter((row) => row.value === 'Purchase')
    .reduce((sum, row) => sum + row.count, 0);
}

// Orders we told Meta about. `pending` and `failed` never reached a Purchase; `voided` is an
// order cancelled before it was confirmed. Refunded orders DID send one, so they stay in.
const orders = await db
  .select({
    orderNumber: schema.orders.orderNumber,
    placedAt: schema.orders.placedAt,
    paymentStatus: schema.orders.paymentStatus,
    paymentMethod: schema.orders.paymentMethod,
    totalAmount: schema.orders.totalAmount,
  })
  .from(schema.orders)
  .where(
    and(
      gte(schema.orders.placedAt, start),
      lt(schema.orders.placedAt, end),
      notInArray(schema.orders.paymentStatus, ['pending', 'failed', 'voided']),
    ),
  );

const server = await metaCount('SERVER_ONLY');
const web = await metaCount('WEB_ONLY');

const expected = orders.length;
const revenue = orders.reduce((sum, o) => sum + o.totalAmount, 0) / 100;
const byMethod = (m: string) => orders.filter((o) => o.paymentMethod === m).length;

const verdict = (got: number | null, kind: 'exact' | 'atMost'): string => {
  if (got === null) return 'UNKNOWN (could not read Meta)';
  if (got === expected) return 'OK';
  if (got > expected) return `TOO MANY: ${got - expected} extra, a double send or double fire`;
  return kind === 'exact'
    ? `MISSING: ${expected - got} order(s) never reached Meta`
    : `OK (${expected - got} browser copies lost, which is normal)`;
};

console.log(`Window     ${start.toISOString()} -> ${end.toISOString()} (${days}d, whole hours)`);
console.log(
  `Orders     ${expected}  (prepaid ${byMethod('prepaid')}, cod ${byMethod('cod')})  value ₹${revenue.toFixed(2)}`,
);
console.log(`Server     ${server ?? '?'}  ${verdict(server, 'exact')}`);
console.log(`Browser    ${web ?? '?'}  ${verdict(web, 'atMost')}`);

const bad =
  (server !== null && server !== expected) || (web !== null && web > expected);
if (server === null && web === null) {
  console.log(
    '\nNo Meta numbers. Set META_STATS_TOKEN (needs ads_read) or pass --meta-server=N --meta-web=N.',
  );
  process.exit(2);
}
if (bad) {
  console.log('\nOrders in the window, for matching against Events Manager:');
  for (const o of orders) {
    console.log(
      `  ${o.orderNumber}  ${o.placedAt?.toISOString()}  ${o.paymentMethod}/${o.paymentStatus}  ₹${(o.totalAmount / 100).toFixed(2)}`,
    );
  }
  process.exit(1);
}
process.exit(0);
